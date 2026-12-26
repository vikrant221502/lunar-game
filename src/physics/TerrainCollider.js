const PROBE = 0.35;                            // half a stance width

/** Ground contact against the same triangles that are on screen, plus whatever stands on them. */
export class TerrainCollider {
  constructor(terrain) {
    this.terrain = terrain;
    /** Rocks and structures; null walks on bare ground. */
    this.solids = null;
    this.feet = -Infinity;
    this.slopeX = 0;
    this.slopeZ = 0;
  }

  height(x, z) {
    const ground = this.terrain.heightAt(x, z);
    return this.solids === null ? ground : Math.max(ground, this.solids.top(x, z, this.feet));
  }

  /** Keep a body out of solid things. */
  resolve(body) { return this.solids !== null && this.solids.resolve(body, body.y); }

  /** Fits a plane under the boots; writes slopeX / slopeZ (rise over run). */
  probe(x, z) {
    this.slopeX = (this.height(x + PROBE, z) - this.height(x - PROBE, z)) / (2 * PROBE);
    this.slopeZ = (this.height(x, z + PROBE) - this.height(x, z - PROBE)) / (2 * PROBE);
  }
}
