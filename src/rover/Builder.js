import {
  BoxGeometry, BufferAttribute, CylinderGeometry, PlaneGeometry, SphereGeometry, TorusGeometry,
} from 'three';
import { GeometryBuilder } from '../base/GeometryBuilder.js';

export const PART = {
  FRAME: 0, TYRE: 1, GUARD: 5, LINK: 9, SUIT: 13, HELMET: 14, HANDLE: 15, SPEED: 16, HDG: 17, COUNT: 18,
};
export const PI = Math.PI, HALF = PI * 0.5;
export const AL = { color: [0.53, 0.525, 0.50], rough: 0.42, metal: 0.89 };
export const CLOTH = { color: [0.69, 0.674, 0.613], rough: 0.82, crumple: 0.028 };
export const STRAP = { color: [0.185, 0.17, 0.143], rough: 0.83 };
export const SOOT = { color: [0.021, 0.022, 0.022], rough: 0.62, metal: 0.16 };
export const RUBBER = { color: [0.039, 0.035, 0.032], rough: 0.87 };
export const ORANGE = { color: [0.49, 0.097, 0.021], rough: 0.43, metal: 0.19 };
export const RED = { color: [0.52, 0.018, 0.008], rough: 0.59 };
const INK = { color: [1, 1, 1], rough: 0.64 };

/** A rigid part number and one optional UV patch per vertex, not a mesh per component. */
export class Builder extends GeometryBuilder {
  constructor() {
    super();
    this.part = 0;
    this.rig = [];
  }

  add(g, material, options = {}) {
    const first = this.position.length / 3;
    const { patch, weave = 0 } = options;
    const uv = g.attributes.uv;
    super.add(g, material, options);
    const count = this.position.length / 3 - first;
    for (let i = 0; i < count; i++) {
      if (patch) {
        const u = (patch[0] + patch[2] * uv.getX(i)) / 1024;
        const v = 1 - (patch[1] + patch[3] * (1 - uv.getY(i))) / 1024;
        this.rig.push(this.part, 1, u, v);
      } else if (weave) this.rig.push(this.part, weave, uv.getX(i), uv.getY(i));
      else this.rig.push(this.part, 0, 0, 0);
    }
    return this;
  }

  box(at, scale, mat, turn) { return this.add(new BoxGeometry(1, 1, 1), mat, { at, scale, turn }); }
  oval(at, scale, mat, turn, segments = 16) {
    return this.add(new SphereGeometry(1, segments, Math.max(7, Math.ceil(segments * 0.6))), mat, { at, scale, turn });
  }
  hoop(at, radius, wire, mat, turn, segments = 28) {
    return this.add(new TorusGeometry(radius, wire, 6, segments), mat, { at, turn });
  }
  tube(at, radius, height, mat, turn, sides = 16, end = radius) {
    return this.add(new CylinderGeometry(end, radius, height, sides), mat, { at, turn });
  }
  label(patch, at, w, h, turn) {
    return this.add(new PlaneGeometry(w, h), INK, { at, turn, patch });
  }
  build() {
    const g = super.build();
    g.setAttribute('aRig', new BufferAttribute(new Float32Array(this.rig), 4));
    return g;
  }
}
