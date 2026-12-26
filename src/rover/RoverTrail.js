import { clamp } from './layout.js';

// Seven 65 mm herringbone periods fit in the solid + tapered section of one 52 cm stamp.
const STAMP = 7 * 0.065;
const DUST = 0.153;
const makePatch = () => ({ x: NaN, z: NaN, dust: 0 });

/** Distance (not frame count) drives both the contact prints and the ejected regolith. */
export class RoverTrail {
  constructor(terrain, prints, dust) {
    this.terrain = terrain;
    this.prints = prints;
    this.dust = dust;
    this.patch = Array.from({ length: 4 }, makePatch);
  }

  sample(body, dt) {
    const t = this.terrain;
    for (let i = 0; i < 4; i++) {
      const w = body.wheels[i], p = this.patch[i];
      if (!w.contact || !w.soil) {
        p.x = NaN; p.dust = 0;              // never connect the two ends of a jump
        continue;
      }
      if (!Number.isFinite(p.x)) { p.x = w.x; p.z = w.z; }
      const dx = w.x - p.x, dz = w.z - p.z, d2 = dx * dx + dz * dz;
      if (d2 >= STAMP * STAMP) {
        const inv = 1 / Math.sqrt(d2), ux = dx * inv, uz = dz * inv;
        const x = p.x + 0.5 * STAMP * ux, z = p.z + 0.5 * STAMP * uz, e = 0.155;
        const yaw = Math.atan2(-ux, -uz) + (w.freeSpeed < 0 ? Math.PI : 0);
        const sx = (t.heightAt(x + e, z) - t.heightAt(x - e, z)) / (2 * e);
        const sz = (t.heightAt(x, z + e) - t.heightAt(x, z - e)) / (2 * e);
        const weight = (i < 2 ? 0.64 : 0.79) * clamp(0.65 + 0.21 * w.load, 0.66, 1.18);
        this.prints.add(x, t.heightAt(x, z), z, yaw, sx, sz, 2, weight);
        p.x += ux * STAMP; p.z += uz * STAMP;
      }
      // Crawling leaves impressions, not a backlog of dust to release on the next acceleration.
      if (body.speed <= 0.26) { p.dust = 0; continue; }
      p.dust += Math.abs(w.freeSpeed) * dt;
      if (p.dust >= DUST) {
        p.dust -= DUST;
        const yaw = body.yaw + w.turn + (w.sx > 0 ? 0.14 : -0.14);
        const dir = w.freeSpeed < 0 ? -1 : 1, x = Math.sin(yaw) * dir, z = Math.cos(yaw) * dir;
        const v = Math.min(6, Math.abs(w.freeSpeed));
        this.dust.burst(w.x + x * 0.13, w.ground + 0.025, w.z + z * 0.13,
          3 + Math.round(0.85 * v), x, z, 0.34 + 0.47 * v, 0.31 + 0.205 * v, 0.88);
      }
    }
  }
}
