import { CapsuleGeometry } from 'three';
import { PAINT, SKIN, STEEL } from '../base/materials.js';
import { AL, CLOTH, HALF, ORANGE, PART, RED, RUBBER, SOOT, STRAP } from './Builder.js';
import { HEAD, SEAT_X } from './layout.js';
import { FLAG, PACK } from './markings.js';

const VISOR = { color: [0.91, 0.523, 0.135], rough: 0.124, metal: 1 };
const LINER = { color: [0.51, 0.48, 0.4], crumple: 0.071, rough: 0.78 };
const WHITE = { color: [0.75, 0.75, 0.724], rough: 0.66, crumple: 0.062 };
const GLOVE = { color: [0.325, 0.292, 0.24], rough: 0.78, crumple: 0.04 };
const BLUE = { color: [0.04, 0.126, 0.33], rough: 0.38, metal: 0.62 };
const S = [-1, 1];

/** Seated suited EVA pilot. Only the helmet is suppressed for the inside camera; it still casts. */
export function addPilot(b) {
  b.part = PART.SUIT;
  b.group({ at: [SEAT_X, 0, 0] }, () => {
    // Overboots, fabric bellows, thigh pouches and the commander's red bands.
    for (const side of S) {
      const x = side * 0.145;
      b.rod([x * 0.77, 0.818, 0.212], [x, 0.89, -0.222], 0.137, CLOTH, { end: 0.103, sides: 16 });
      b.rod([x, 0.865, -0.214], [x, 0.59, -0.467], 0.105, CLOTH, { end: 0.083, sides: 16 });
      for (let i = 0; i < 4; i++) {
        const z = -0.211 - i * 0.055;
        b.oval([x, 0.864 - i * 0.05, z], [0.116 - i * 0.004, 0.138, 0.061], i === 2 ? RED : WHITE, [-0.78, 0, 0]);
        b.oval([x, 0.861, -0.138 + i * 0.054], [0.119, 0.124, 0.079], i === 3 ? LINER : CLOTH, [0.14, 0, 0]);
      }
      b.box([x, 0.988, -0.044], [0.145, 0.053, 0.134], LINER, [0.14, 0, 0]);
      b.oval([x, 0.548, -0.508], [0.099, 0.095, 0.164], GLOVE, [0.02, 0, 0]);
      b.box([x, 0.469, -0.512], [0.17, 0.048, 0.298], RUBBER);
      b.tube([x, 0.606, -0.455], 0.108, 0.026, STRAP, [0.69, 0, 0]);
    }
    // Pressurised torso and shoulder yoke.
    b.add(new CapsuleGeometry(0.238, 0.22, 5, 22), WHITE, { at: [0, 1.143, 0.191], turn: [0.06, 0, 0], scale: [1.08, 1, 0.805] });
    b.oval([0, 0.96, 0.177], [0.285, 0.157, 0.205], LINER);
    b.oval([0, 1.348, 0.219], [0.31, 0.13, 0.201], CLOTH);
    b.tube([0, 1.443, 0.205], 0.196, 0.055, SKIN, undefined, 24);
    b.tube([0, 1.461, 0.205], 0.201, 0.022, SOOT, undefined, 24);
    b.box([0, 1.225, -0.014], [0.278, 0.196, 0.098], PAINT);
    b.box([0, 1.263, -0.069], [0.202, 0.057, 0.019], SOOT);
    for (let i = 0; i < 4; i++) b.tube([-0.09 + i * 0.062, 1.181, -0.076], 0.023, 0.027, i === 0 ? RED : STEEL, [HALF, 0, 0]);
    for (const s of S) {
      // Shoulder, elbow, wrist disconnect and curled glove. Right hand holds the T controller.
      const ex = s * 0.295, ey = 1.045, ez = s < 0 ? 0.015 : 0.054;
      const hx = s < 0 ? -0.321 : -SEAT_X, hy = s < 0 ? 0.974 : 1.025, hz = s < 0 ? -0.157 : -0.145;
      b.oval([s * 0.27, 1.31, 0.172], [0.115, 0.151, 0.135], WHITE);
      b.rod([s * 0.281, 1.319, 0.17], [ex, ey, ez], 0.108, CLOTH, { end: 0.093, sides: 14 });
      for (let j = 0; j < 4; j++) b.oval([ex, ey + j * 0.058, ez + j * 0.033], [0.097, 0.087, 0.109], j === 3 ? RED : WHITE, [0.51, 0, 0]);
      b.rod([ex, ey, ez], [hx, hy, hz + 0.03], 0.093, CLOTH, { end: 0.067, sides: 14 });
      b.tube([hx, hy, hz + 0.07], 0.082, 0.032, s < 0 ? BLUE : RED, [HALF, 0, 0]);
      b.oval([hx, hy, hz], [0.08, 0.068, 0.082], LINER);
      for (let j = 0; j < 4; j++) b.oval([hx + j * 0.03 - 0.046, hy - 0.015, hz - 0.047], [0.021, 0.045, 0.039], GLOVE, [-0.2, 0, 0], 9);
      b.oval([hx - s * 0.055, hy + 0.015, hz - 0.027], [0.026, 0.028, 0.065], GLOVE, [-0.25, s * 0.51, 0]);
      b.path([[s * 0.155, 1.046, 0.011], [s * 0.231, 0.98, -0.018], [s * 0.29, 0.973, 0.094], [s * 0.288, 0.95, 0.321], [s * 0.18, 1.112, 0.511]], 0.026, LINER, 10);
      b.tube([s * 0.165, 1.07, 0.018], 0.045, 0.056, s < 0 ? RED : BLUE, [HALF, 0, 0]);
    }
    b.label(FLAG, [-0.388, 1.325, 0.158], 0.114, 0.068, [0, -HALF, 0]);
    // PLSS, oxygen purge pack, radio whip and two routed umbilicals.
    b.box([0, 1.321, 0.49], [0.462, 0.576, 0.236], LINER, [0.064, 0, 0]);
    b.box([0, 1.67, 0.498], [0.46, 0.114, 0.221], CLOTH);
    b.box([0, 1.594, 0.513], [0.466, 0.025, 0.24], STRAP);
    b.box([0, 1.403, 0.625], [0.386, 0.281, 0.043], CLOTH);
    b.label(PACK, [0, 1.355, 0.648], 0.24, 0.071);
    b.label(FLAG, [0, 1.47, 0.648], 0.17, 0.089);
    for (const s of S) {
      b.box([s * 0.197, 1.355, 0.625], [0.033, 0.428, 0.042], STRAP);
      b.rod([s * 0.232, 1.25, 0.51], [s * 0.216, 1.511, 0.514], 0.027, WHITE);
      for (let j = 0; j < 3; j++) b.box([s * 0.222, 1.124 + j * 0.221, 0.634], [0.047, 0.049, 0.024], AL);
    }
    b.rod([-0.192, 1.725, 0.52], [-0.209, 2.096, 0.529], 0.004, STEEL, { end: 0.002 });
    b.tube([-0.192, 1.734, 0.52], 0.012, 0.047, SOOT);
    b.rod([0.22, 1.57, 0.534], [0.22, 1.617, 0.535], 0.021, ORANGE);
  });
  b.part = PART.HELMET;
  b.group({ at: HEAD }, () => {
    b.oval([0, 0.005, 0.012], [0.204, 0.226, 0.219], WHITE, undefined, 30);
    b.oval([0, 0.002, -0.063], [0.207, 0.192, 0.193], SOOT, undefined, 32);
    b.oval([0, -0.008, -0.079], [0.195, 0.168, 0.189], VISOR, undefined, 36);
    b.oval([0, 0.137, -0.079], [0.178, 0.058, 0.155], PAINT, [-0.09, 0, 0]);
    for (const s of S) {
      b.oval([s * 0.189, 0.006, -0.025], [0.032, 0.112, 0.105], CLOTH);
      b.tube([s * 0.222, 0.031, -0.039], 0.046, 0.021, SKIN, [0, 0, HALF]);
      b.tube([s * 0.233, 0.031, -0.039], 0.019, 0.027, SOOT, [0, 0, HALF]);
    }
  });
  b.part = PART.FRAME;
}
