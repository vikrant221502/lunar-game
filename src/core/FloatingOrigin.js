/** Every detail-map repeat and lattice divides this, so moving the origin is invisible. */
const STEP = 4096;
const LIMIT = 3072;

/** Keeps GPU coordinates small. The simulation itself runs in double-precision world metres. */
export class FloatingOrigin {
  constructor() {
    this.x = 0;
    this.z = 0;
  }

  update(worldX, worldZ) {
    if (Math.abs(worldX - this.x) > LIMIT) this.x = Math.round(worldX / STEP) * STEP;
    if (Math.abs(worldZ - this.z) > LIMIT) this.z = Math.round(worldZ / STEP) * STEP;
  }
}
