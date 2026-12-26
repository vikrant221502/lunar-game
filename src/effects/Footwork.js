const STANCE = 0.14;                           // half the distance between boots

/** Turns the astronaut's gait into bootprints and thrown soil. */
export class Footwork {
  constructor(player, terrain, prints, dust) {
    this.player = player;
    this.terrain = terrain;
    this.prints = prints;
    this.dust = dust;
    this.stride = 0;
    this.wasGrounded = true;
    this.lastX = NaN;
    this.lastZ = NaN;
  }

  update() {
    const p = this.player;
    const stride = Math.floor(p.phase / Math.PI + 0.5);
    const { speed } = p;
    if (p.grounded && !this.wasGrounded) {
      // Both boots strike: soil sprays outwards with the speed of the fall.
      const impact = Math.min(2.5, p.lastImpact);
      const loping = speed > 1.6;
      const side = stride & 1;
      this.#plant(side, 1);
      if (!loping) this.#plant(1 - side, 1);
      const n = Math.min(46, Math.round(6 + impact * 20));
      const inv = speed > 0.05 ? 1 / speed : 0;
      this.dust.burst(p.x, p.y, p.z, n, p.vx * inv || 1, p.vz * inv, 0.35 + impact * 0.45 + speed * 0.3, 0.3 + impact * 0.5, loping ? 1.7 : 6.28);
    } else if (!p.grounded && this.wasGrounded) {
      if (speed > 0.2) this.dust.burst(p.x, p.y, p.z, 10, -p.vx / speed, -p.vz / speed, 0.7, 0.75, 1.4);
    } else if (p.grounded && stride !== this.stride && speed > 0.15) {
      this.#plant(stride & 1, 0.95);
      // The toe flicks a little soil forward at every step.
      this.dust.burst(p.x, p.y, p.z, 5 + Math.round(speed * 4), p.vx / speed, p.vz / speed, 0.35 + speed * 0.75, 0.42 + speed * 0.12, 1.1);
    }
    this.stride = stride;
    this.wasGrounded = p.grounded;
  }

  #plant(side, strength) {
    const p = this.player, s = side === 0 ? -STANCE : STANCE;
    const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
    const x = p.x + cos * s - sin * 0.06, z = p.z - sin * s - cos * 0.06;
    if (Math.hypot(x - this.lastX, z - this.lastZ) < 0.1) return;
    const t = this.terrain, y = t.heightAt(x, z);
    if (p.y - y > 0.06) return;                // standing on rock
    this.lastX = x;
    this.lastZ = z;
    const e = 0.14;
    this.prints.add(x, y, z, p.yaw - s * 0.7, (t.heightAt(x + e, z) - t.heightAt(x - e, z)) / (2 * e),
      (t.heightAt(x, z + e) - t.heightAt(x, z - e)) / (2 * e), side, strength);
  }
}
