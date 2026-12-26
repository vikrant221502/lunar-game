const TARGET_MS = 1000 / 60;

/**
 * Scales the rendered area inside a fixed-size target, so a change costs nothing: no buffers are
 * reallocated and no shading is simplified. If shrinking does not make frames faster the limit is
 * elsewhere (a 30 Hz low-power cap, a busy CPU), so resolution is given back and held.
 */
export class DynamicResolution {
  constructor(minScale) {
    this.minScale = minScale;
    this.scale = 1;
    this.reset();
  }

  reset() {
    this.average = TARGET_MS;
    this.settle = 1.5;
    this.good = 0;
    this.raiseAfter = 3;
    this.beforeDrop = 0;
    this.drops = 0;
    this.hold = 0;
  }

  /** @param {number} ms wall time since the previous frame */
  update(ms) {
    if (ms > 250) return;                      // a stall or a resumed tab, not a rendering cost
    const dt = ms / 1000;
    this.average += (ms - this.average) * Math.min(1, dt * 4);
    this.settle -= dt;
    this.hold -= dt;
    if (this.settle > 0) return;

    if (this.average > TARGET_MS * 1.18 && this.hold <= 0) {
      this.good = 0;
      if (this.drops === 0) this.beforeDrop = this.average;
      if (this.drops >= 3 && this.average > this.beforeDrop * 0.93) {
        this.scale = 1;
        this.drops = 0;
        this.hold = 20;
        this.settle = 1;
        return;
      }
      if (this.scale > this.minScale) {
        this.scale = Math.max(this.minScale, this.scale - 0.06);
        this.drops++;
        this.settle = 0.5;
        this.raiseAfter = Math.min(24, this.raiseAfter * 1.5);
      }
    } else if (this.average < TARGET_MS * 1.06) {
      this.drops = 0;
      this.good += dt;
      if (this.good > this.raiseAfter && this.scale < 1) {
        this.scale = Math.min(1, this.scale + 0.04);
        this.good = 0;
        this.settle = 0.5;
      }
    }
  }
}
