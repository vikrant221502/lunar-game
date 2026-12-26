const STEP_UP = 0.28;                          // a boot can be lifted this far in passing
const BODY = 0.27;
const TALL = 1.85;

/** Rocks and structures. Low tops can be stood on; anything taller pushes the body out sideways. */
export class Solids {
  constructor(boulders, fixed) {
    this.boulders = boulders;
    this.fixed = fixed;                        // upright cylinders: x, z, r, low, high
  }

  /** Highest surface the feet could be resting on, or -Infinity. */
  top(x, z, feet) {
    let best = -Infinity;
    const reach = feet + STEP_UP, { boulders } = this;
    for (let i = 0; i < boulders.closeCount; i++) {
      const h = boulders.topAt(boulders.close[i], x, z, 0);
      if (h <= reach && h > best) best = h;
    }
    for (let i = 0; i < this.fixed.length; i++) {
      const s = this.fixed[i];
      if (s.high > reach || s.high <= best) continue;
      const dx = x - s.x, dz = z - s.z;
      if (dx * dx + dz * dz < s.r * s.r) best = s.high;
    }
    return best;
  }

  /** Move a body (x, z, vx, vz) out of whatever it has walked into. @returns true if it touched */
  resolve(body, feet, radius = BODY) {
    let hit = false;
    const reach = feet + STEP_UP, { boulders } = this;
    for (let i = 0; i < boulders.closeCount; i++) {
      const s = boulders.close[i];
      if (boulders.topAt(s, body.x, body.z, radius) <= reach) continue;
      // Stand off where the flank drops to stepping height.
      const rise = (reach - boulders.y[s]) / (boulders.r[s] * boulders.squash[s] * 0.8);
      const edge = boulders.r[s] * 0.84 * Math.sqrt(Math.max(0, 1 - Math.max(0, rise) ** 2)) + radius;
      hit = this.#push(body, boulders.x[s], boulders.z[s], edge) || hit;
    }
    for (let i = 0; i < this.fixed.length; i++) {
      const s = this.fixed[i];
      if (s.high <= reach || s.low >= feet + TALL) continue;
      hit = this.#push(body, s.x, s.z, s.r + radius) || hit;
    }
    return hit;
  }

  #push(body, x, z, edge) {
    let dx = body.x - x, dz = body.z - z;
    let d = Math.sqrt(dx * dx + dz * dz);
    if (d >= edge) return false;
    if (d < 1e-5) { dx = 1; dz = 0; d = 1; }
    dx /= d; dz /= d;
    body.x = x + dx * edge;
    body.z = z + dz * edge;
    const into = body.vx * dx + body.vz * dz;
    if (into < 0) { body.vx -= into * dx; body.vz -= into * dz; }
    return true;
  }
}
