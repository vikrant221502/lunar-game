import { LUNAR_GRAVITY as G } from '../physics/AstronautController.js';
import { AXLE, RADIUS, REVERSE_SPEED, TOP_SPEED, TRACK, WHEELS, clamp } from './layout.js';

const DT = 1 / 120;
const TRAVEL = 0.14;                           // unloaded droop
const BUMP = 0.16;                             // mechanical stop, positive stroke
const RATE = 46;                               // main spring k / quarter mass (s^-2)
const DAMPING = 8.1;                           // damper c / quarter mass (s^-1)
const TAU = 2 * Math.PI;
const approach = (x, target, rate) => x + clamp(target - x, -rate * DT, rate * DT);

function wheel([sx, sz]) {
  return {
    sx, sz, x: 0, z: 0, y: 0, ground: NaN, rise: 0, contact: false, soil: true,
    load: 0, spin: 0, turn: 0, stroke: 0, freeSpeed: 0,
  };
}

/**
 * Four sprung corners coupled through a rigid frame. The reference point is the centre of the
 * axle plane minus one tyre radius. World positions are doubles, never render-space coordinates.
 * Springs supply vertical force and moments, tyres can only steer or brake under load. Angular
 * momenta and horizontal velocity are carried over a crest, not fitted to the next terrain plane.
 */
export class RoverPhysics {
  constructor(terrain, solids) {
    this.terrain = terrain;
    this.solids = solids;
    this.wheels = WHEELS.map(wheel);
    this.x = this.y = this.z = this.yaw = 0;
    this.vx = this.vy = this.vz = this.yawRate = 0;
    this.pitch = this.roll = this.pitchRate = this.rollRate = 0;
    this.speed = this.forwardSpeed = this.steer = this.throttle = 0;
    this.grip = this.distance = this.slopeF = this.slopeR = 0;
    this.contacts = 0;
    this.collided = false;
    this.braking = true;
    this.accumulator = 0;
  }

  place(x, z, yaw) {
    this.x = x; this.z = z; this.yaw = yaw;
    this.vx = this.vy = this.vz = this.yawRate = 0;
    this.speed = this.forwardSpeed = this.steer = this.throttle = 0;
    this.pitch = this.roll = this.pitchRate = this.rollRate = 0;
    this.accumulator = this.distance = 0;
    this.braking = true;
    this.collided = false;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    let mean = 0, front = 0, right = 0;
    for (const w of this.wheels) {
      const y = this.terrain.heightAt(x + c * w.sx + s * w.sz, z - s * w.sx + c * w.sz);
      mean += y * 0.25; front -= y * w.sz; right += y * w.sx;
      w.spin = w.turn = w.rise = w.freeSpeed = 0;
      w.ground = NaN;
    }
    this.y = mean;
    this.pitch = Math.atan(front / (4 * AXLE * AXLE));
    this.roll = Math.atan(right / (4 * TRACK * TRACK));
    // Settle at rest, including the cross-axle load on uneven ground, before the first frame.
    this.#settle();
  }

  #settle() {
    // Allow the springs to relax before making a parked body static. No residual impulse on re-entry.
    for (let i = 0; i < 240; i++) {
      this.#suspension(0, 0);
      if (i > 40 && Math.abs(this.vy) + Math.abs(this.pitchRate) + Math.abs(this.rollRate) < 0.0001
          && Math.abs(this.grip - G) < 0.001) break;
    }
    this.vy = this.pitchRate = this.rollRate = 0;
    for (const w of this.wheels) w.freeSpeed = w.rise = 0;
  }

  park() {
    this.vx = this.vz = this.yawRate = this.speed = this.forwardSpeed = this.throttle = 0;
    this.braking = true;
    this.accumulator = 0;
    this.#settle();
  }

  /** Positive steer is a right turn. Samples contacts at physics rate, not once per displayed frame. */
  update(dt, throttle, steer, brake, trail) {
    this.accumulator = Math.min(this.accumulator + dt, 12 * DT);
    this.collided = false;
    this.braking = brake || throttle * this.forwardSpeed < -0.08;
    while (this.accumulator + 1e-10 >= DT) {
      this.accumulator -= DT;
      this.#drive(throttle, steer, brake);
      if (trail) trail.sample(this, DT);
    }
  }

  #drive(throttle, steer, brake) {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const along = -s * this.vx - c * this.vz, across = c * this.vx - s * this.vz;
    this.throttle = brake ? 0 : approach(this.throttle, throttle, throttle === 0 ? 6 : 3.8);
    this.steer = approach(this.steer, steer, 3.7);
    const load = clamp(this.grip / G, 0, 1.32);
    // Counter-steered rear axle. Limit curvature at speed so a full thumb deflection doesn't
    // spin the vehicle on low-g dust. Inside wheels subsequently take a tighter steering angle.
    const curvature = -this.steer * 0.388 / (1 + 0.227 * along * along);
    const targetYaw = curvature * along;
    const slopeScale = G / (1 + this.slopeF ** 2 + this.slopeR ** 2);
    const gf = -this.slopeF * slopeScale, gr = -this.slopeR * slopeScale;
    const grip = 0.98 * Math.max(0, this.grip);
    const reversing = this.throttle * along < -0.035;
    const stop = brake || reversing || (Math.abs(this.throttle) < 0.018 && Math.abs(along) < 0.085);
    const target = this.throttle * (this.throttle > 0 ? TOP_SPEED : REVERSE_SPEED);
    // Regenerative coast, static hill hold, service brake, then motor speed governor.
    let forward;
    if (stop) forward = -along / DT - gf;
    else if (Math.abs(this.throttle) < 0.018) forward = -Math.sign(along) * (0.33 + Math.abs(along) * 0.073);
    else forward = clamp((target - along) * 2.45, -1.05, 1.18);
    let right = -across * 9.5 - along * targetYaw - gr;
    // One friction circle, so braking hard on a turn increases the slip angle.
    const scale = Math.min(1, grip / Math.max(0.0001, Math.hypot(forward, right)));
    forward *= scale; right *= scale;
    const bearing = clamp(this.contacts / 2, 0, 1);
    const af = forward + gf * bearing, ar = right + gr * bearing;
    this.vx += (-s * af + c * ar) * DT;
    this.vz += (-c * af - s * ar) * DT;
    if (stop && Math.hypot(this.vx, this.vz) < 0.018 && scale >= 0.98 && load > 0.15) this.vx = this.vz = 0;
    this.yawRate += (targetYaw - this.yawRate) * Math.min(1, 8.4 * load * DT);
    this.yaw = (this.yaw + this.yawRate * DT) % TAU;
    const x0 = this.x, z0 = this.z;
    this.x += this.vx * DT; this.z += this.vz * DT;
    if (this.solids.resolveVehicle(this)) this.collided = true;
    this.speed = Math.hypot(this.vx, this.vz);
    this.forwardSpeed = -Math.sin(this.yaw) * this.vx - Math.cos(this.yaw) * this.vz;
    this.distance += Math.hypot(this.x - x0, this.z - z0);
    this.#suspension(forward, right);
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      w.turn = Math.atan2(-w.sz * curvature, 1 + w.sx * curvature);
      if (w.contact) {
        const angle = this.yaw + w.turn;
        w.freeSpeed = -Math.sin(angle) * this.vx - Math.cos(angle) * this.vz
          + this.yawRate * (w.sx * Math.cos(w.turn) - w.sz * Math.sin(w.turn));
      }
      if (brake && !w.contact) w.freeSpeed = approach(w.freeSpeed, 0, 6);
      w.spin = (w.spin - w.freeSpeed * DT / RADIUS) % TAU;
    }
  }

  #suspension(thrust, lateral) {
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch), cr = Math.cos(this.roll), sr = Math.sin(this.roll);
    let lift = 0, tip = 0, bank = 0, high = -Infinity, contacts = 0, slopeR = 0, slopeF = 0;
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      const x = w.sx * cr, z = w.sx * sr * sp + w.sz * cp;
      w.x = this.x + x * c + z * s;
      w.z = this.z - x * s + z * c;
      const soil = this.terrain.heightAt(w.x, w.z);
      const ground = this.solids.wheelBed(w.x, w.z, soil);
      w.soil = ground - soil < 0.013;
      const dh = Number.isFinite(w.ground) ? ground - w.ground : 0;
      w.rise += (clamp(dh / DT, -3, 3) - w.rise) * 0.27;
      w.ground = ground;
      slopeR += w.sx * ground; slopeF -= w.sz * ground;
      const offset = w.sx * cp * sr - w.sz * sp;
      const delta = ground - this.y - offset;
      high = Math.max(high, ground - offset - BUMP);
      const velocity = this.vy + w.sx * this.rollRate - w.sz * this.pitchRate;
      // The tender portion reaches zero force at full droop. No attractive force in flight.
      const spring = delta > 0 ? G + RATE * delta : G * (1 + delta / TRAVEL);
      const stop = Math.max(0, delta - 0.10) * 132;
      w.load = delta < -TRAVEL ? 0 : clamp(spring + stop + DAMPING * (w.rise - velocity), 0, 19);
      lift += w.load; tip -= w.sz * w.load; bank += w.sx * w.load;
    }
    this.slopeR = clamp(slopeR / (4 * TRACK * TRACK), -1, 1);
    this.slopeF = clamp(slopeF / (4 * AXLE * AXLE), -1, 1);
    this.grip = lift * 0.25;
    // Moments about the sprung centre of mass, including longitudinal / lateral weight transfer.
    const acc = this.grip - G;
    this.y += this.vy * DT + 0.5 * acc * DT * DT;
    this.vy += acc * DT;
    const belly = this.terrain.heightAt(this.x, this.z) - 0.255;
    high = Math.max(high, belly);
    if (this.y < high) { this.y = high; this.vy = Math.max(0, this.vy); }
    this.pitchRate += (tip * 0.25 + thrust * 0.31) * DT / 1.06;
    this.rollRate += (bank * 0.25 + lateral * 0.31) * DT / 0.73;
    // On diagonally opposed contacts the two point springs have a free rocking axis. Finite
    // tyre patches resist that twist, particularly at rest. No such torque acts in free flight.
    const support = Math.min(1, this.grip / G);
    const scrub = 1 - support * (0.18 + 2.1 * Math.max(0, 1 - this.speed * 2)) * DT;
    this.pitchRate *= scrub;
    this.rollRate *= scrub;
    this.pitch = clamp(this.pitch + this.pitchRate * DT, -0.83, 0.83);
    this.roll = clamp(this.roll + this.rollRate * DT, -0.81, 0.81);
    if (Math.abs(this.pitch) >= 0.83) this.pitchRate = 0;
    if (Math.abs(this.roll) >= 0.81) this.rollRate = 0;
    const p = Math.sin(this.pitch), q = Math.cos(this.pitch);
    const bankSin = Math.sin(this.roll), bankCos = Math.cos(this.roll);
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i], anchor = this.y + w.sx * q * bankSin - w.sz * p;
      // Match the updated chassis transform exactly for dust and contact patches.
      const x = w.sx * bankCos, z = w.sx * bankSin * p + w.sz * q;
      w.x = this.x + x * c + z * s;
      w.z = this.z - x * s + z * c;
      w.stroke = clamp(w.ground - anchor, -TRAVEL, BUMP);
      w.y = anchor + w.stroke + RADIUS;
      w.contact = w.ground >= anchor - TRAVEL && w.load > 0.025;
      if (w.contact) contacts++;
    }
    this.contacts = contacts;
  }
}
