import { Vector3 } from 'three';

/** The suit's own lamp follows the helmet, never the observer behind the LRV. */
export class Headlamp {
  constructor() {
    this.on = false;
    this.lens = new Vector3();
    this.aim = new Vector3();
  }

  update(camera, lamps, seated) {
    if (!this.on || seated) { lamps.off(4); return; }
    const p = this.lens.set(-0.116, 0.128, -0.163).applyMatrix4(camera.matrixWorld);
    const v = this.aim.set(0.018, -0.188, -1).transformDirection(camera.matrixWorld);
    lamps.spot(4, p.x, p.y, p.z, v.x, v.y, v.z, 0.922, 18, 33, 34, 36.5);
  }
}
