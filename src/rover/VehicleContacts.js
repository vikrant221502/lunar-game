import { AXLE, TRACK, clamp } from './layout.js';

const WIDTH = TRACK + 0.135;
const LENGTH = AXLE + 0.405;
const ROUND = 0.28;
const STEP = 0.23;
const SIDES = [-1, 1];
const OFFSETS = [0.04, -0.68, 0.72, 1.38, -1.46];

/**
 * Obstacles used by the suspension, hull, chase camera and EVA transfers. Deliberately excludes
 * the vehicle's own collider from the driving set. The boot collider sees the parked rover only.
 */
export class VehicleContacts {
  constructor(terrain, rocks, fixed) {
    this.terrain = terrain;
    this.rocks = rocks;
    this.fixed = fixed;
    this.parked = [];
    for (let i = 0; i < 3; i++) for (const side of SIDES) {
      this.parked.push({ x: 0, z: 0, low: 0, high: 0, r: i === 1 ? 0.53 : 0.56, side, row: i - 1 });
    }
    this.test = { x: 0, z: 0, vx: 0, vz: 0 };
  }

  setParked(body) {
    const c = Math.cos(body.yaw), s = Math.sin(body.yaw);
    for (const o of this.parked) {
      const x = o.side * (o.row ? 0.53 : 0.43), z = o.row * 0.99;
      o.x = body.x + c * x + s * z;
      o.z = body.z - s * x + c * z;
      o.low = body.y - 0.15;
      o.high = body.y + 1.34 + Math.sin(body.roll) * x - Math.sin(body.pitch) * z;
    }
  }

  /** A tyre can crest a small stone but not a boulder. Only test close rocks against its width. */
  wheelBed(x, z, soil) {
    const b = this.rocks;
    let best = soil;
    for (let i = 0; i < b.closeCount; i++) {
      const j = b.close[i], r = b.r[j] + 0.105;
      if (Math.abs(x - b.x[j]) > r || Math.abs(z - b.z[j]) > r) continue;
      const h = b.topAt(j, x, z, 0.088);
      // Fade the start of contact at a rounded tyre's leading edge.
      if (h > best) best = Math.min(soil + STEP, h);
    }
    for (let i = 0; i < this.fixed.length; i++) {
      const o = this.fixed[i];
      if (o.high <= best || o.high > soil + STEP) continue;
      if ((x - o.x) ** 2 + (z - o.z) ** 2 < (o.r + 0.07) ** 2) best = o.high;
    }
    return best;
  }

  resolveVehicle(body) {
    const b = this.rocks, c = Math.cos(body.yaw), s = Math.sin(body.yaw);
    let hit = false;
    for (let i = 0; i < b.closeCount; i++) {
      const j = b.close[i], r = b.r[j];
      if (Math.abs(body.x - b.x[j]) > 2 + r || Math.abs(body.z - b.z[j]) > 2 + r) continue;
      const y = b.y[j] + r * b.squash[j] * 0.82;
      if (y <= body.y + STEP || y <= this.terrain.heightAt(b.x[j], b.z[j]) + STEP) continue;
      hit = this.#separate(body, c, s, b.x[j], b.z[j], 0.87 * r) || hit;
    }
    for (let i = 0; i < this.fixed.length; i++) {
      const o = this.fixed[i];
      if (o.high < body.y + STEP || o.low > body.y + 1.98) continue;
      hit = this.#separate(body, c, s, o.x, o.z, o.r) || hit;
    }
    return hit;
  }

  /** Closest point on a yawed, round-cornered hull. Cancel only inward normal velocity. */
  #separate(body, c, s, x, z, r) {
    const dx = body.x - x, dz = body.z - z;
    if (dx * dx + dz * dz > (2 + r) ** 2) return false;
    const a = dx * c - dz * s, b = dx * s + dz * c;
    let u = a - clamp(a, ROUND - WIDTH, WIDTH - ROUND);
    let v = b - clamp(b, ROUND - LENGTH, LENGTH - ROUND);
    let d = Math.sqrt(u * u + v * v);
    if (d >= r + ROUND) return false;
    if (d < 1e-6) {
      if (WIDTH - Math.abs(a) < LENGTH - Math.abs(b)) {
        u = a < 0 ? -1 : 1; v = 0; d = Math.abs(a) - WIDTH + ROUND;
      } else {
        v = b < 0 ? -1 : 1; u = 0; d = Math.abs(b) - LENGTH + ROUND;
      }
    } else { u /= d; v /= d; }
    const nx = u * c + v * s, nz = -u * s + v * c;
    body.x += nx * (r + ROUND - d);
    body.z += nz * (r + ROUND - d);
    const into = Math.min(0, body.vx * nx + body.vz * nz);
    body.vx -= nx * into;
    body.vz -= nz * into;
    body.yawRate *= 0.8;
    return true;
  }

  /** Find an empty, reasonably level boot landing. Do not place a player in a rock or under a leg. */
  dismount(body, player) {
    const c = Math.cos(body.yaw), s = Math.sin(body.yaw);
    const test = this.test, t = this.terrain;
    this.setParked(body);
    for (let k = 0; k < 2; k++) for (const side of SIDES) for (const dz of OFFSETS) {
      const dx = side * (1.88 + 0.53 * k);
      const x = body.x + c * dx + s * dz, z = body.z - s * dx + c * dz;
      const y = t.heightAt(x, z);
      if (Math.abs(y - body.y) > 1.12) continue;
      const sx = t.heightAt(x + 0.32, z) - t.heightAt(x - 0.32, z);
      const sz = t.heightAt(x, z + 0.32) - t.heightAt(x, z - 0.32);
      if (sx * sx + sz * sz > 0.13) continue;
      test.x = x; test.z = z;
      const solids = player.collider.solids;
      if (solids.resolve(test, y, 0.41) || solids.top(x, z, y) > y + 0.02) continue;
      player.place(x, z, Math.atan2(x - body.x, z - body.z), -0.29);
      return true;
    }
    return false;
  }

  /** Sweep a near-plane sized probe toward the chase camera, including the LEM and antenna. */
  cameraReach(x, y, z, dx, dy, dz, length) {
    const b = this.rocks, t = this.terrain;
    let reach = length;
    for (let i = 0; i < b.closeCount; i++) {
      const j = b.close[i], r = b.r[j] + 0.22;
      const bx = b.x[j] - x, by = b.y[j] - y, bz = b.z[j] - z;
      const along = bx * dx + by * dy + bz * dz;
      if (along < 0 || along - r > reach) continue;
      const disc = r * r - (bx * bx + by * by + bz * bz - along * along);
      if (disc > 0) reach = Math.min(reach, along - Math.sqrt(disc));
    }
    for (let i = 0; i < this.fixed.length; i++) {
      const o = this.fixed[i], bx = o.x - x, bz = o.z - z;
      const along = (bx * dx + bz * dz) / Math.max(0.01, dx * dx + dz * dz);
      const d = clamp(along, 0, reach), r = o.r + 0.22;
      if ((bx - d * dx) ** 2 + (bz - d * dz) ** 2 > r * r) continue;
      const start = Math.max(0, along - r / Math.hypot(dx, dz));
      for (let k = start; k <= reach; k += 0.1) {
        if (y + dy * k < o.low - 0.2 || y + dy * k > o.high + 0.2) continue;
        if ((bx - k * dx) ** 2 + (bz - k * dz) ** 2 < r * r) { reach = k - 0.1; break; }
      }
    }
    for (let d = 0.7; d < reach + 0.32; d += 0.32) {
      const k = Math.min(d, reach);
      if (t.heightAt(x + dx * k, z + dz * k) + 0.28 > y + dy * k) { reach = k - 0.32; break; }
    }
    return Math.max(0, reach);
  }
}
