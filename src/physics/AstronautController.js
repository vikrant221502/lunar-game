export const LUNAR_GRAVITY = 1.62;
const STEP = 1 / 120;
const MAX_STEPS = 12;
const EYE_HEIGHT = 1.72;
const WALK_SPEED = 1.35;
const LOPE_SPEED = 3.3;
const FRICTION = 0.78;                         // boot on regolith; slopes past ~38 degrees slide
const HOP_SPEED = 1.5;                         // about 0.7 m up and 1.9 s in flight
const LOPE_LIFT = 0.52;
const LOPE_CONTACT = 0.17;
const STICK = 0.05;                            // boots follow the ground this far when walking
const PITCH_LIMIT = 1.5;

/**
 * A suited astronaut in one sixth gravity. All horizontal acceleration comes from boot friction,
 * which is bounded by the load on the boots, so starting, stopping and turning are slow, there is
 * no steering in flight, and loping is quicker because each bound loads the boots harder.
 */
export class AstronautController {
  constructor(collider) {
    this.collider = collider;
    this.x = 0; this.y = 0; this.z = 0;
    this.vx = 0; this.vy = 0; this.vz = 0;
    this.px = 0; this.py = 0; this.pz = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.grounded = true;
    this.contact = 0;
    this.hopQueued = 0;
    this.accumulator = 0;
    this.lag = 0;                              // smooths small ground steps out of the view
    this.crouch = 0;
    this.crouchVelocity = 0;
    this.phase = 0;
    this.strideSwing = 0;
    this.tuck = 0;
    this.sway = 0;
    this.lastImpact = 0;
    this.eye = { x: 0, y: 0, z: 0, roll: 0 };
  }

  place(x, z, yaw, pitch) {
    this.x = this.px = x;
    this.z = this.pz = z;
    this.crouch = this.crouchVelocity = this.lag = this.hopQueued = this.tuck = this.sway = 0;
    this.contact = this.lastImpact = this.strideSwing = 0;
    this.collider.feet = -Infinity;
    this.y = this.py = this.collider.height(x, z);
    this.vx = this.vy = this.vz = 0;
    this.yaw = yaw;
    this.pitch = pitch;
    this.grounded = true;
    this.accumulator = 0;
    this.#updateEye(1);
  }

  get speed() { return Math.hypot(this.vx, this.vz); }

  look(dYaw, dPitch) {
    this.yaw += dYaw;
    this.pitch = Math.min(PITCH_LIMIT, Math.max(-PITCH_LIMIT, this.pitch + dPitch));
  }

  /** @param {{moveX:number, moveY:number, sprint:boolean, hop:boolean}} input */
  update(dt, input) {
    if (input.hop) this.hopQueued = 0.25;      // forgiving: a tap just before landing still counts
    this.accumulator = Math.min(this.accumulator + dt, STEP * MAX_STEPS);
    while (this.accumulator >= STEP) {
      this.accumulator -= STEP;
      this.px = this.x; this.py = this.y; this.pz = this.z;
      this.#step(input);
    }
    this.#updateEye(this.accumulator / STEP);
  }

  #step(input) {
    const h = STEP;
    this.collider.feet = this.y;
    this.hopQueued -= h;
    const magnitude = Math.min(1, Math.hypot(input.moveX, input.moveY));
    const lope = input.sprint && magnitude > 0.1;

    if (this.grounded) {
      this.contact += h;
      const c = this.collider;
      c.probe(this.x, this.z);
      const steep = 1 / Math.sqrt(1 + c.slopeX * c.slopeX + c.slopeZ * c.slopeZ);
      const bounding = lope && this.speed > 0.9;
      const load = bounding ? LUNAR_GRAVITY + (2 * LOPE_LIFT) / LOPE_CONTACT : LUNAR_GRAVITY;
      // Both terms are horizontal components, so boots let go exactly where tan(slope) = FRICTION.
      const grip = FRICTION * load * steep * steep;

      // Speed is lost climbing and, a little, gained descending.
      const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
      const wishX = cos * input.moveX - sin * input.moveY;
      const wishZ = -sin * input.moveX - cos * input.moveY;
      const climb = wishX * c.slopeX + wishZ * c.slopeZ;
      const top = (lope ? LOPE_SPEED : WALK_SPEED) * Math.min(1.12, Math.max(0.35, 1 - climb * 1.1));

      const downX = -LUNAR_GRAVITY * c.slopeX * steep * steep;
      const downZ = -LUNAR_GRAVITY * c.slopeZ * steep * steep;
      let ax = (wishX * top - this.vx) / 0.22 - downX;
      let az = (wishZ * top - this.vz) / 0.22 - downZ;
      const demand = Math.hypot(ax, az);
      if (demand > grip) { ax *= grip / demand; az *= grip / demand; }
      this.vx += (ax + downX) * h;
      this.vz += (az + downZ) * h;
      if (magnitude < 0.02 && this.speed < 0.02 && demand <= grip) this.vx = this.vz = 0;

      const rise = this.vx * c.slopeX + this.vz * c.slopeZ;
      if (this.hopQueued > 0) {
        this.#leave(HOP_SPEED + Math.max(0, rise) * 0.6);
        this.crouchVelocity += 0.35;
      } else if (bounding && this.contact > LOPE_CONTACT && this.speed > 1.2) {
        this.#leave(LOPE_LIFT + Math.max(0, rise));
      }
    }

    if (!this.grounded) this.vy -= LUNAR_GRAVITY * h;
    this.x += this.vx * h;
    this.z += this.vz * h;
    this.collider.resolve(this);
    const ground = this.collider.height(this.x, this.z);

    if (this.grounded) {
      const drop = this.y - ground;
      // Walk over a crest faster than gravity can follow and the boots leave the ground.
      const fall = this.vy * h - LUNAR_GRAVITY * h * h;
      if (drop > STICK && drop > -fall * 4) {
        this.#leave(Math.max(-0.4, this.vy));
      } else {
        this.lag = Math.min(0.12, Math.max(-0.12, this.lag + this.y - ground));
        this.vy = (ground - this.y) / h;
        this.y = ground;
      }
    } else {
      this.y += this.vy * h;
      if (this.y <= ground) this.#land(ground);
    }
    this.#animate(h, lope);
  }

  #leave(vy) {
    this.vy = vy;
    this.grounded = false;
    this.contact = 0;
    this.hopQueued = 0;
  }

  #land(ground) {
    const c = this.collider;
    c.probe(this.x, this.z);
    const rise = this.vx * c.slopeX + this.vz * c.slopeZ;
    const impact = Math.max(0, rise - this.vy);
    this.lastImpact = impact;
    this.y = ground;
    this.vy = rise;
    this.grounded = true;
    this.contact = 0;
    this.crouchVelocity -= Math.min(1.6, impact * 0.75);
    // Boots scuff on hard landings: friction for the impulse that stopped the fall.
    const loss = Math.max(0, impact - 0.7) * 0.25;
    const speed = this.speed;
    if (speed > 0.01) {
      const keep = Math.max(0, speed - loss) / speed;
      this.vx *= keep;
      this.vz *= keep;
    }
  }

  #animate(h, lope) {
    this.lag *= Math.exp(-h * 16);
    this.crouchVelocity += (-85 * this.crouch - 13 * this.crouchVelocity) * h;
    this.crouch = Math.max(-0.35, this.crouch + this.crouchVelocity * h);
    const speed = this.speed;
    if (this.grounded || lope) this.phase += (speed * h) / (lope ? 1.9 : 0.72) * Math.PI;
    if (this.phase > Math.PI * 200) this.phase -= Math.PI * 200;
    const amount = Math.min(1, speed / 1.2);
    const blend = 1 - Math.exp(-h * 9);
    this.strideSwing += (Math.sin(this.phase) * 0.42 * amount - this.strideSwing) * blend;
    this.tuck += ((this.grounded ? 0 : 0.16) - this.tuck) * blend;
    this.sway += (Math.sin(this.phase) * 0.006 * amount - this.sway) * blend;
  }

  #updateEye(t) {
    const e = this.eye;
    e.x = this.px + (this.x - this.px) * t;
    e.z = this.pz + (this.z - this.pz) * t;
    const walking = this.grounded ? Math.min(1, this.speed / 1.2) : 0;
    e.y = this.py + (this.y - this.py) * t + EYE_HEIGHT + this.lag + this.crouch
      - 0.016 * walking * (0.5 - 0.5 * Math.cos(this.phase * 2));
    e.roll = this.sway;
  }
}
