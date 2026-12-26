import { LatheGeometry, PlaneGeometry, Sphere, Vector2, Vector3 } from 'three';
import { AMBER_FILM, CABLE, DARK_PAINT, GLASS, GOLD_FILM, PAINT, SILVER_FILM, SKIN, STEEL, under } from '../base/materials.js';
import { AL, Builder, CLOTH, HALF, ORANGE, PART, PI, RED, RUBBER, SOOT, STRAP } from './Builder.js';
import { addPilot } from './EvaSuit.js';
import { addLinks } from './RunningGear.js';
import { DASH, LAMP_TILT, LAMP_X, LAMP_Y, LAMP_Z, METERS, SEAT_X, TILT, YOKE } from './layout.js';
import { DANGER, DIAL_GAP, FLAG, ID, LABEL, MESH, PLATE, PLATE_WIDTH } from './markings.js';

const SIDES = [-1, 1], ACROSS = [0, 0, HALF], FWD = [HALF, 0, 0], UP = [-HALF, 0, 0];
const LENS = { color: [0.71, 0.87, 1], rough: 0.117, metal: 0.6, glow: 1 };
const DIODE = { color: [1, 0.151, 0.028], rough: 0.25, glow: 0.19 };
const NEEDLE = { color: [1, 0.229, 0.034], rough: 0.48, glow: 0.062 };
const TAUT = { ...CLOTH, crumple: 0.098, color: [0.478, 0.437, 0.353] };

function ladderFrame(b) {
  b.box([0, 0.383, 0], [1.316, 0.082, 1.566], under(AL, 0.54));
  for (const s of SIDES) {
    // The side rails neck down just behind the folding platform hinges.
    for (const y of [0.338, 0.44]) b.path([[0.411*s, y, -1.425], [0.459*s, y, -0.735], [0.667*s, y, -0.496], [0.667*s, y, 0.526], [0.453*s, y, 0.729], [0.43*s, y, 1.432]], 0.029, AL, 8);
    for (const sign of SIDES) {
      b.tube([s * 0.468, 0.417, sign * 0.726], 0.073, 0.113, DARK_PAINT, ACROSS, 12);
      b.tube([s * 0.524, 0.417, sign * 0.726], 0.042, 0.045, STEEL, ACROSS, 6);
      b.box([s * 0.675, 0.387, sign * 0.492], [0.048, 0.164, 0.05], PAINT);
      b.rod([s * 0.69, 0.38, 0], [s * 0.689, 0.452, 0.49 * sign], 0.017, STEEL);
    }
    for (let j = 0; j < 7; j++) b.box([s * (0.13 + j * 0.074), 0.432, -0.29], [0.032, 0.022, 0.768], AL);
    b.box([s * 0.695, 0.406, 0.011], [0.013, 0.091, 0.533], PAINT);
    b.label(ID, [s * 0.703, 0.406, 0.011], 0.408, 0.082, [0, s * HALF, 0]);
    b.path([[s * 0.511, 0.416, -0.594], [s * 0.699, 0.33, -0.49], [s * 0.703, 0.313, 0.398], [s * 0.531, 0.374, 0.659]], 0.014, SOOT);
    b.box([0, 0.371, s * 1.421], [1.103, 0.117, 0.072], SKIN);
    b.box([0, 0.354, s * 1.459], [0.849, 0.046, 0.013], SOOT);
    b.box([0, 0.465, s * 1.069], [0.98, 0.063, 0.816], AL);
    b.rod([-0.644, 0.437, 0.49 * s], [0.644, 0.437, 0.49 * s], 0.021, STEEL);
  }
  // Cabling trough and detachable battery packs under insulating blankets.
  b.box([0, 0.492, -0.223], [0.142, 0.116, 1.198], DARK_PAINT);
  for (const s of SIDES) {
    b.box([0.232*s, 0.631, -1.121], [0.447, 0.263, 0.672], GOLD_FILM);
    b.box([0.227*s, 0.764, -1.121], [0.452, 0.057, 0.668], SILVER_FILM);
    b.box([s*0.227, 0.799, -1.121], [0.424, 0.021, 0.584], TAUT);
    b.label(DANGER, [s*0.247, 0.811, -0.91], 0.182, 0.043, UP);
    for (const j of SIDES) b.box([s*0.225 + j*0.186, 0.656, -1.12], [0.027, 0.311, 0.688], STRAP);
    b.path([[s*0.373, 0.64, -0.79], [s*0.478, 0.694, -0.792], [s*0.49, 0.788, -1.223], [s*0.451, 0.701, -1.417]], 0.013, CABLE);
    b.box([s*0.481, 0.635, -1.125], [0.039, 0.061, 0.637], AL);
  }
  b.box([0, 0.653, -1.474], [0.749, 0.211, 0.02], PAINT);
  b.label(FLAG, [0.283, 0.65, -1.486], 0.163, 0.086, [0, PI, 0]);
  b.label(ID, [-0.079, 0.648, -1.486], 0.546, 0.118, [0, PI, 0]);
  b.rod([-0.629, 0.508, -1.47], [0.629, 0.508, -1.47], 0.04, AL);
  for (const x of [-0.583, -0.291, 0.291, 0.583]) b.tube([x, 0.51, -1.469], 0.047, 0.066, SOOT, ACROSS);
}

function seats(b) {
  for (const k of SIDES) b.group({ at: [k * Math.abs(SEAT_X), 0, 0] }, () => {
    const sling = new PlaneGeometry(0.519, 0.485, 12, 8), pos = sling.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      pos.setZ(i, -0.063 * (1 - (x / 0.26) ** 2) + 0.045 * y + 0.003 * Math.sin(x * 97) * Math.cos(y * 36));
    }
    sling.computeVertexNormals();
    b.add(sling, CLOTH, { at: [0, 0.733, 0.114], turn: UP });
    b.box([0, 0.511, 0.168], [0.383, 0.142, 0.356], under(TAUT, 0.57));
    b.box([0, 0.555, 0.168], [0.398, 0.033, 0.365], STRAP);
    for (const s of SIDES) {
      const x = 0.254 * s;
      b.path([[x, 0.433, -0.116], [x, 0.683, 0.319], [x, 0.73, 0.391], [x, 1.32, 0.5], [x * 0.83, 1.388, 0.507], [0, 1.389, 0.508]], 0.021, AL, 9);
      b.path([[x, 0.484, 0.383], [x, 0.734, -0.154], [x, 0.734, 0.337]], 0.02, STEEL, 8);
      b.rod([x, 0.725, 0.33], [x, 1.352, 0.453], 0.029, CLOTH);
      b.tube([x, 0.579, 0.131], 0.044, 0.056, SKIN, ACROSS, 8);
      b.box([x * 0.73, 1.05, 0.414], [0.041, 0.634, 0.044], STRAP, [0.189, 0, 0]);
      b.box([x * 0.74, 0.853, 0.338], [0.045, 0.239, 0.019], SOOT, [0.43, 0, 0]);
      b.box([x * 0.73, 0.772, 0.297], [0.06, 0.057, 0.034], SKIN);
    }
    b.label(MESH, [0, 1.043, 0.414], 0.476, 0.611, [0.189, 0, 0]);
    for (let j = 0; j < 4; j++) b.box([0, 0.84 + j * 0.162, 0.367 + j * 0.031], [0.516, 0.106, 0.059], CLOTH, [0.178, 0, 0]);
    b.rod([-0.261, 0.716, -0.123], [0.261, 0.716, -0.123], 0.028, CLOTH);
    b.path([[0.32 * k, 0.43, 0.426], [0.351 * k, 0.927, 0.373], [0.344 * k, 0.985, 0.279], [0.337 * k, 0.976, -0.163], [0.314 * k, 0.931, -0.243], [0.319 * k, 0.672, -0.144]], 0.014, AL, 8);
    b.rod([0.343 * k, 0.983, -0.153], [0.344 * k, 0.983, 0.08], 0.025, ORANGE);
  });
}

function controls(b) {
  b.box([-0.046, 0.741, -0.52], [0.107, 0.485, 0.091], AL, [-0.19, 0, 0]);
  b.path([[0, 0.521, -0.59], [0.03, 0.776, -0.628], [0.018, 1.01, -0.601], [-0.159, 1.102, -0.603]], 0.026, SOOT);
  b.rod([-0.241, 0.897, -0.695], [-0.303, 1.124, -0.571], 0.022, SKIN);
  b.group({ at: DASH, turn: [TILT, 0, 0] }, () => {
    b.box([0, 0, -0.051], [0.591, 0.311, 0.121], AL);
    b.box([0, 0, 0.012], [0.572, 0.289, 0.023], SOOT);
    b.label(PLATE, [0, 0, 0.0242], PLATE_WIDTH, PLATE_WIDTH * 0.5);
    b.box([0, 0.142, -0.012], [0.591, 0.014, 0.142], DARK_PAINT);
    for (let k = 0; k < 2; k++) {
      const x = METERS[0] + DIAL_GAP * k, y = METERS[1];
      b.hoop([x, y, 0.028], 0.083, 0.005, STEEL, undefined, 36);
      b.hoop([x, y, 0.026], 0.087, 0.0032, SOOT);
      b.tube([x, y, 0.031], 0.009, 0.011, AL, FWD, 16);
    }
    for (let i = 0; i < 6; i++) {
      const x = -0.222 + 0.0891 * i;
      b.tube([x, -0.121, 0.028], 0.012, 0.009, AL, FWD, 6);
      b.rod([x, -0.121, 0.033], [x, -0.111, 0.061], 0.0041, i === 2 ? RED : STEEL);
      b.box([x + 0.018, -0.12, 0.028], [0.004, 0.023, 0.016], SKIN);
      if (i < 3) b.tube([0.169 + 0.031 * i, -0.072, 0.031], 0.0064, 0.01, i === 1 ? DIODE : RED, FWD, 8);
    }
  });
  for (let k = 0; k < 2; k++) {
    b.part = k ? PART.HDG : PART.SPEED;
    b.box([0, 0.028, 0.001], [0.0033, 0.076, 0.0025], NEEDLE);
    b.box([0, -0.013, 0], [0.0065, 0.021, 0.0024], PAINT);
  }
  b.part = PART.FRAME;
  b.box([0, 0.702, -0.231], [0.145, 0.331, 0.223], SOOT);
  b.box([0, 0.812, -0.217], [0.15, 0.127, 0.194], SKIN);
  b.label(LABEL, [0, 0.815, -0.119], 0.118, 0.023);
  b.tube(YOKE, 0.048, 0.106, RUBBER);
  b.part = PART.HANDLE;
  b.rod([0, 0, 0], [0, 0.104, 0], 0.019, STEEL);
  b.tube([0, 0.112, 0], 0.023, 0.174, SOOT, ACROSS);
  for (const s of SIDES) b.tube([s * 0.088, 0.113, 0], 0.026, 0.022, s < 0 ? ORANGE : PAINT, ACROSS);
  b.part = PART.FRAME;
}

function stowage(b) {
  // Modular equipment pallet, two battery boxes, tied-down sample bags and a rake.
  b.box([0, 0.744, 0.861], [1.136, 0.487, 0.346], GOLD_FILM);
  b.box([0, 0.971, 0.867], [1.146, 0.051, 0.357], SILVER_FILM);
  b.box([0, 0.867, 1.039], [1.142, 0.049, 0.055], AL);
  for (const s of SIDES) {
    b.box([s*0.269, 0.675, 1.23], [0.503, 0.36, 0.38], s > 0 ? SILVER_FILM : AMBER_FILM);
    b.box([s*0.271, 0.851, 1.227], [0.509, 0.041, 0.393], AL);
    for (const j of SIDES) {
      b.box([0.273*s + 0.167*j, 0.689, 1.231], [0.033, 0.372, 0.41], STRAP);
      b.box([0.273*s + 0.167*j, 0.685, 1.441], [0.05, 0.068, 0.018], STEEL);
    }
    for (let j = 0; j < 2; j++) {
      const x = s * (0.155 + j*0.273);
      b.oval([x, 0.986, 0.884], [0.17, 0.175, 0.158], j ? TAUT : CLOTH, [j*0.41, -0.33, x]);
      b.tube([x + 0.02, 1.119, 0.881], 0.055, 0.053, STRAP);
      b.tube([x + 0.027, 1.159, 0.872], 0.065, 0.04, CLOTH, [0.34, 0.05, -0.27], 10, 0.089);
    }
    b.path([[s*0.528, 0.352, 1.41], [s*0.561, 0.932, 1.448], [s*0.556, 1.02, 1.363], [s*0.559, 1.036, 0.632], [s*0.507, 0.417, 0.62]], 0.017, AL, 8);
    b.rod([s*0.527, 0.511, 1.453], [s*0.547, 0.889, 0.692], 0.016, STEEL);
    b.rod([s*0.563, 0.585, 0.684], [s*0.569, 1.166, 0.718], 0.029, CLOTH);
    b.rod([s*0.559, 0.853, 0.698], [s*0.559, 1.749, 0.757], 0.013, STEEL);
    b.rod([s*0.559, 1.231, 0.716], [s*0.559, 1.439, 0.734], 0.021, ORANGE);
    b.box([s * 0.553, 1.689, 0.758], [0.061, 0.152, 0.058], PAINT, [0.01, 0.21, s * 0.09]);
    b.path([[s*0.531, 0.735, 0.688], [s*0.637, 0.486, 0.755], [s*0.606, 0.494, 1.208], [s*0.412, 0.441, 1.488], [s*0.239, 0.548, 1.426]], 0.012, ORANGE);
    b.tube([s*0.488, 0.392, 1.467], 0.038, 0.043, SOOT, FWD);
    b.tube([s*0.488, 0.392, 1.491], 0.029, 0.013, DIODE, FWD);
  }
  b.label(FLAG, [0.272, 0.641, 1.425], 0.215, 0.114);
  b.rod([-0.558, 0.922, 1.451], [0.558, 0.922, 1.451], 0.02, AL);
  b.box([-0.239, 0.652, 1.45], [0.322, 0.112, 0.025], PAINT);
  b.label(LABEL, [-0.239, 0.653, 1.464], 0.3, 0.07);
  b.box([0, 0.427, 1.506], [0.648, 0.109, 0.018], PAINT);
  b.label(ID, [0, 0.428, 1.517], 0.613, 0.099);
  b.rod([-0.402, 0.857, 1.023], [-0.477, 2.222, 1.252], 0.013, SOOT, { end: 0.004 });
  b.rod([-0.477, 2.221, 1.252], [-0.51, 2.79, 1.331], 0.004, PAINT, { end: 0.002 });
}

function payload(b) {
  // High-gain mesh dish on the passenger side with central feed and twelve stiff ribs.
  b.path([[0.482, 0.427, -0.955], [0.531, 0.91, -1.081], [0.531, 1.952, -1.081]], 0.026, STEEL, 10);
  b.rod([0.533, 1.17, -1.078], [0.465, 0.554, -0.666], 0.015, AL);
  b.rod([0.532, 1.23, -1.072], [0.444, 0.744, -1.461], 0.014, AL);
  for (let i = 0; i < 4; i++) b.tube([0.531, 0.862 + i * 0.277, -1.081], 0.038, 0.06, i === 3 ? GOLD_FILM : SOOT);
  b.box([0.525, 1.344, -1.069], [0.121, 0.196, 0.129], GOLD_FILM);
  b.tube([0.533, 1.922, -1.083], 0.078, 0.136, SKIN, ACROSS);
  b.group({ at: [0.531, 2.032, -1.081], turn: [0, -0.56, 0] }, () => {
    b.group({ turn: [0.91, 0, 0] }, () => {
      const profile = [];
      for (let i = 0; i <= 9; i++) {
        const r = 0.037 + 0.414 * i / 9;
        profile.push(new Vector2(r, 0.70 * r * r));
      }
      const g = new LatheGeometry(profile, 36);
      g.rotateX(-HALF);
      b.add(g, { ...GOLD_FILM, color: [0.65, 0.401, 0.169], rough: 0.465, crumple: 0.027, metal: 0.69 }, { weave: 3 });
      b.hoop([0, 0, -0.143], 0.451, 0.0068, AL, undefined, 36);
      for (let i = 0; i < 12; i++) {
        const a = 2 * i * PI / 12, p = [];
        for (let k = 0; k <= 4; k++) {
          const r = 0.03 + 0.418 * k / 4;
          p.push([r * Math.cos(a), r * Math.sin(a), -0.70 * r * r + 0.003]);
        }
        b.path(p, 0.006, AL, 5);
      }
      b.tube([0, 0, -0.175], 0.012, 0.477, STEEL, FWD);
      b.tube([0, 0, -0.383], 0.034, 0.093, CLOTH, FWD);
      b.tube([0, 0, 0.019], 0.067, 0.081, GOLD_FILM, FWD);
    });
  });
  // West-side TV camera, pan/tilt drive, battery lead and range pole.
  b.rod([-0.486, 0.638, -1.27], [-0.682, 1.142, -1.27], 0.021, AL);
  b.rod([-0.682, 1.136, -1.27], [-0.682, 1.308, -1.27], 0.021, AL);
  b.tube([-0.682, 1.303, -1.27], 0.078, 0.08, SOOT);
  b.group({ at: [-0.672, 1.423, -1.267], turn: [0, 0.24, 0] }, () => {
    b.box([0, 0, 0], [0.174, 0.141, 0.315], PAINT);
    b.box([0, -0.032, 0.104], [0.191, 0.138, 0.037], SKIN);
    b.tube([0, 0, -0.186], 0.065, 0.098, SOOT, FWD, 18);
    b.tube([0, 0, -0.223], 0.052, 0.041, GLASS, FWD, 18);
    for (let j = 0; j < 4; j++) b.box([0, 0.076, -0.107 + j * 0.05], [0.158, 0.012, 0.009], AL);
    b.label(FLAG, [0, 0, 0.159], 0.115, 0.061);
  });
  b.path([[-0.649, 1.38, -1.114], [-0.65, 1.29, -1.01], [-0.673, 1.152, -1.106], [-0.682, 1.146, -1.244], [-0.515, 0.77, -1.221]], 0.011, RUBBER);
  b.rod([0.35, 0.755, -1.274], [0.35, 1.884, -1.274], 0.007, STEEL, { end: 0.004 });
  b.tube([0.35, 1.868, -1.274], 0.037, 0.165, PAINT, undefined, 10, 0.008);
  // Dual reflector buckets. The lens shares its actual position / pitch with the two spots.
  for (const s of SIDES) {
    b.rod([s * LAMP_X, 0.502, -1.403], [s * LAMP_X, LAMP_Y, -1.438], 0.024, SOOT);
    b.group({ at: [s * LAMP_X, LAMP_Y, LAMP_Z], turn: [LAMP_TILT, 0, 0] }, () => {
      b.tube([0, 0, 0.091], 0.115, 0.168, AL, FWD, 22, 0.069);
      b.tube([0, 0, 0.019], 0.122, 0.056, SOOT, FWD, 28);
      b.hoop([0, 0, -0.012], 0.108, 0.011, STEEL);
      b.oval([0, 0, -0.009], [0.098, 0.098, 0.018], LENS, undefined, 24);
      for (let i = -2; i <= 2; i++) b.box([i * 0.032, 0, -0.024], [0.002, i % 2 ? 0.136 : 0.111, 0.004], AL);
    });
  }
}

export function buildChassis() {
  const b = new Builder();
  ladderFrame(b); seats(b); controls(b); stowage(b); payload(b); addLinks(b);
  // The seated suit is a contiguous suffix. Omit it entirely from all three draws while on EVA.
  const vacantCount = b.index.length;
  addPilot(b);
  const g = b.build();
  g.userData.vacantCount = vacantCount;
  g.boundingSphere = new Sphere(new Vector3(0, 1.16, 0), 2.5);
  return g;
}
