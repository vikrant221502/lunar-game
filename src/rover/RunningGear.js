import { CylinderGeometry, InstancedBufferGeometry, LatheGeometry, Sphere, Vector2, Vector3 } from 'three';
import { DARK_PAINT, PAINT, SKIN, STEEL } from '../base/materials.js';
import { AL, Builder, HALF, ORANGE, PART, PI, RUBBER, SOOT } from './Builder.js';
import { AXLE, CLEATS, RADIUS, TRACK, WHEELS } from './layout.js';
import { FLAG } from './markings.js';

const SIDE = [0, HALF, 0], ACROSS = [0, 0, HALF];
const FILAMENT = { color: [0.19, 0.172, 0.156], rough: 0.58, metal: 0.84 };
const BOOT = { color: [0.138, 0.12, 0.102], rough: 0.8, metal: 0.23 };
const BAND = { color: [0.26, 0.23, 0.20], rough: 0.57, metal: 0.73 };
const ENAMEL = { color: [0.48, 0.131, 0.036], rough: 0.41, metal: 0.37 };

function wheel(b) {
  b.part = PART.TYRE;
  // Swept curved cross-section; the open wire pattern is cut in the material at close range.
  const arc = [[0.213, -0.084], [0.244, -0.106], [0.32, -0.122], [0.361, -0.117], [0.392, -0.093],
    [0.4, -0.059], [0.4, 0], [0.4, 0.059], [0.392, 0.093], [0.361, 0.117], [0.32, 0.122], [0.244, 0.106], [0.213, 0.084]];
  const cage = new LatheGeometry(arc.map(([r, x]) => new Vector2(r, x)), 56);
  b.add(cage, FILAMENT, { turn: ACROSS, weave: 2 });
  b.tube([0, 0, 0], 0.22, 0.147, BOOT, ACROSS, 36);
  for (const k of [-1, 1]) {
    b.hoop([k * 0.084, 0, 0], 0.223, 0.013, STEEL, SIDE, 36);
    b.hoop([k * 0.111, 0, 0], 0.271, 0.007, RUBBER, SIDE, 34);
    b.hoop([k * 0.118, 0, 0], 0.349, 0.004, BAND, SIDE, 40);
    b.tube([k * 0.079, 0, 0], 0.18, 0.038, AL, ACROSS, 28, 0.201);
    b.hoop([k * 0.099, 0, 0], 0.132, 0.007, SKIN, SIDE, 24);
    b.tube([k * 0.105, 0, 0], 0.106, 0.056, DARK_PAINT, ACROSS, 20);
    b.tube([k * 0.138, 0, 0], 0.075, 0.018, STEEL, ACROSS, 18);
    b.tube([k * 0.15, 0, 0], 0.036, 0.02, SOOT, ACROSS, 8);
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * PI * 2;
      b.tube([k * 0.104, Math.sin(a) * 0.159, Math.cos(a) * 0.159], 0.012, 0.017, i === 0 ? ORANGE : SOOT, ACROSS, 6);
    }
  }
  // Actual titanium chevrons stand proud of the wire and interrupt the shadow silhouette.
  for (let i = 0; i < CLEATS; i++) {
    b.group({ turn: [2 * PI * i / CLEATS, 0, 0] }, () => {
      for (const k of [-1, 1]) {
        b.box([k * 0.052, RADIUS - 0.009, -0.001], [0.13, 0.013, 0.024], BAND, [0, -0.56 * k, -k * 0.084]);
      }
    });
  }
}

function guard(b) {
  b.part = PART.GUARD;
  // Copper-coloured woven fibreglass fender, rolled edges, folded stays and ID patch.
  const shell = (length, r, material, x) => {
    const g = new CylinderGeometry(r, r, length, 24, 1, true, -1.02, 2.02);
    g.rotateZ(HALF); g.rotateX(-HALF);
    b.add(g, material, { at: [x, 0, 0] });
  };
  shell(0.336, 0.468, ENAMEL, 0);
  for (const k of [-1, 1]) {
    shell(0.014, 0.472, AL, k * 0.166);
    shell(0.004, 0.451, ORANGE, k * 0.166);
    b.path([[k * 0.158, 0.04, 0], [k * 0.167, 0.24, 0.03], [k * 0.167, 0.44, 0.135]], 0.009, STEEL);
    b.rod([k * 0.167, 0.24, 0.03], [k * 0.167, 0.436, -0.14], 0.008, STEEL);
    b.box([k * 0.159, 0.075, 0], [0.024, 0.107, 0.035], DARK_PAINT);
    b.box([0, 0.254, k * 0.392], [0.349, 0.011, 0.019], SOOT, [k * 1.0, 0, 0]);
  }
  const t = 0.625;
  b.label(FLAG, [0, 0.471 * Math.cos(t), 0.471 * Math.sin(t)], 0.153, 0.082, [t - HALF, 0, 0]);
}

/** One instanced draw for all four suspensions' spinning and steering portions. */
export function buildGear() {
  const b = new Builder();
  wheel(b); guard(b);
  const g = new InstancedBufferGeometry().copy(b.build());
  g.instanceCount = 4;
  g.boundingSphere = new Sphere(new Vector3(0, 0.48, 0), 2.27);
  return g;
}

export const PIVOT = 0.37;
export function addLinks(b) {
  // Built along the axle. A per-corner matrix keeps both ends attached as the hub travels.
  for (let i = 0; i < WHEELS.length; i++) {
    b.part = PART.LINK + i;
    const side = Math.sign(WHEELS[i][0]), end = side * (TRACK - PIVOT - 0.122);
    for (const sign of [-1, 1]) {
      for (const h of [-0.068, 0.039]) {
        b.rod([0, h, sign * 0.205], [end, h, sign * 0.03], h < 0 ? 0.022 : 0.014, h < 0 ? AL : STEEL, { sides: 8 });
      }
    }
    b.rod([end, -0.084, 0], [end, 0.089, 0], 0.038, SOOT);
    b.rod([0, 0.17, 0], [end, -0.063, 0], 0.018, STEEL);
    const angle = Math.atan2(0.233, Math.abs(end));
    const coil = [];
    for (let j = 0; j <= 48; j++) {
      const t = 0.10 + 0.78 * j / 48, a = j * 2 * PI / 8, r = 0.04;
      coil.push([end * t + side * Math.sin(a) * r * Math.sin(angle), 0.17 - 0.233 * t + Math.sin(a) * r * Math.cos(angle), Math.cos(a) * r]);
    }
    b.path(coil, 0.006, PAINT, 4);
    b.rod([0, 0.17, 0], [end * 0.36, 0.085, 0], 0.029, ORANGE);
  }
  b.part = PART.FRAME;
  for (const s of [-1, 1]) b.box([0, 0.405, s * AXLE], [0.808, 0.15, 0.439], AL);
}
