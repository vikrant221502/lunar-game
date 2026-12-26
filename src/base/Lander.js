import {
  BoxGeometry, BufferAttribute, BufferGeometry, ConeGeometry, CylinderGeometry, ExtrudeGeometry, LatheGeometry, Shape,
  SphereGeometry, TorusGeometry, Vector2,
} from 'three';
import {
  AMBER_FILM, BLACK_FILM, DARK_PAINT, GLASS, GOLD_FILM, INCONEL, NOZZLE, PAINT, SILVER_FILM, SKIN, STEEL, under,
} from './materials.js';

const DECK = 3.18;                             // top of the descent stage, metres above the pads
const BELLY = 1.52;
const APOTHEM = 2.05;
const CORNER = 1.28;                           // half width of the four long faces

/** Repeatable crumple: the same lander every visit. */
function randomiser(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A sheet of film stretched between four corners, pillowed and creased. */
function blanket([a, b, c, d], cols, rows, bulge, crease, random) {
  const p = [], index = [];
  const n = [
    (b[1] - a[1]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[1] - a[1]),
    (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]),
    (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]),
  ];
  const l = Math.hypot(...n);
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const u = i / cols, v = j / rows;
    const rim = i === 0 || j === 0 || i === cols || j === rows;
    const out = rim ? 0 : bulge * Math.sqrt(16 * u * (1 - u) * v * (1 - v)) + (random() - 0.5) * crease;
    for (let k = 0; k < 3; k++) {
      const low = a[k] + (b[k] - a[k]) * u, high = d[k] + (c[k] - d[k]) * u;
      p.push(low + (high - low) * v + (n[k] / l) * out);
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const o = j * (cols + 1) + i, q = o + cols + 1;
    if (random() < 0.5) index.push(o, o + 1, q, q, o + 1, q + 1);
    else index.push(o, o + 1, q + 1, o, q + 1, q);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Outline of the descent stage, clockwise from above starting left of the front face. */
const OUTLINE = [
  [-CORNER, -APOTHEM], [CORNER, -APOTHEM], [APOTHEM, -CORNER], [APOTHEM, CORNER],
  [CORNER, APOTHEM], [-CORNER, APOTHEM], [-APOTHEM, CORNER], [-APOTHEM, -CORNER],
];

function descentStage(b, random) {
  const films = [GOLD_FILM, AMBER_FILM, BLACK_FILM, GOLD_FILM, SILVER_FILM, GOLD_FILM, BLACK_FILM, AMBER_FILM];
  for (let i = 0; i < 8; i++) {
    const [ax, az] = OUTLINE[i], [bx, bz] = OUTLINE[(i + 1) % 8];
    const wide = i % 2 === 0;
    // Each face is two or three separately taped blankets, with a dark seam between.
    const split = wide ? [0, 0.36, 0.72, 1] : [0, 0.5, 1];
    for (let k = 0; k + 1 < split.length; k++) {
      const y0 = BELLY + (DECK - BELLY) * split[k] + 0.012, y1 = BELLY + (DECK - BELLY) * split[k + 1] - 0.012;
      const film = films[(i + k * 3) % 8];
      b.add(blanket([[bx, y0, bz], [ax, y0, az], [ax, y1, az], [bx, y1, bz]], wide ? 14 : 7, 5, 0.035, 0.035, random), under(film, k === 0 ? 0.75 : 1));
    }
    for (const y of [BELLY, DECK]) b.rod([ax, y, az], [bx, y, bz], 0.03, y === DECK ? SKIN : INCONEL, { sides: 6 });
    b.rod([ax, BELLY, az], [ax, DECK, az], 0.022, INCONEL, { sides: 6 });
  }
  const plate = new Shape(OUTLINE.map(([x, z]) => new Vector2(x, z)));
  const deck = new ExtrudeGeometry(plate, { depth: 0.05, bevelEnabled: false, steps: 1 });
  deck.rotateX(Math.PI / 2);
  b.add(deck.clone(), SILVER_FILM, { at: [0, DECK, 0] });
  b.add(deck, under(AMBER_FILM, 0.35), { at: [0, BELLY + 0.05, 0] });

  // Engine: gimbal shroud, bell with a rolled lip, and a dark throat.
  const bell = [[0.24, 1.6], [0.27, 1.45], [0.36, 1.26], [0.47, 1.04], [0.57, 0.82], [0.655, 0.6], [0.67, 0.585], [0.655, 0.575], [0.56, 0.80], [0.455, 1.03], [0.34, 1.26], [0.22, 1.5], [0, 1.52]];
  b.add(new LatheGeometry(bell.map(([r, y]) => new Vector2(r, y)), 40), under(NOZZLE, 0.5));
  b.add(new CylinderGeometry(0.5, 0.42, 0.2, 24, 1, true), under(SILVER_FILM, 0.4), { at: [0, BELLY - 0.04, 0] });
  for (let i = 0; i < 4; i++) b.add(new TorusGeometry(0.30 + i * 0.09, 0.008, 5, 36), under(NOZZLE, 0.5), { at: [0, 1.385 - i * 0.18, 0], turn: [Math.PI / 2, 0, 0] });
}

/** One leg. Its stroke lets the pad rest on the ground where that leg stands. */
function leg(b, padY, front, random) {
  const pad = [0, padY + 0.16, -4.05], knee = [0, 1.62, -3.32], top = [0, 3.02, -2.28];
  b.rod(top, knee, 0.115, GOLD_FILM, { sides: 14 });
  b.rod(knee, [0, padY + 0.24, -4.0], 0.072, STEEL, { sides: 14 });
  b.add(new TorusGeometry(0.118, 0.018, 6, 18), INCONEL, { at: knee, turn: [Math.PI / 2 - 0.44, 0, 0] });
  for (const s of [-1, 1]) {
    b.rod([s * 1.16, 1.66, -2.05], [s * 0.05, 1.28, -3.46], 0.05, AMBER_FILM, { sides: 10 });
    b.rod([s * 1.16, 3.0, -2.05], [s * 0.06, 2.34, -2.78], 0.038, INCONEL);
    b.rod([s * 1.16, 1.66, -2.05], [s * 0.72, 2.55, -2.14], 0.03, INCONEL, { sides: 8 });
  }
  const dish = [[0, 0], [0.30, 0.0], [0.42, 0.035], [0.47, 0.10], [0.475, 0.125], [0.455, 0.12], [0.40, 0.062], [0.16, 0.05], [0.11, 0.15], [0, 0.17]];
  b.add(new LatheGeometry(dish.map(([r, y]) => new Vector2(r, y)), 32), { ...GOLD_FILM, crumple: 0.7 }, { at: [pad[0], padY - 0.045, pad[2]] });
  b.add(new SphereGeometry(0.095, 14, 10), STEEL, { at: [0, padY + 0.2, -4.02] });
  if (!front) {
    // Contact probe, bent flat by the landing.
    const kink = random() * 0.6 - 0.3;
    b.path([[0.25, padY + 0.02, -4.3], [0.6, padY + 0.05, -4.62], [1.5, padY + 0.035, -5.1 + kink]], 0.011, STEEL, 6);
  }
}

function ladderAndPorch(b) {
  const foot = [0, 0.98, -3.70], head = [0, 3.02, -2.46];
  for (const s of [-1, 1]) {
    b.rod([s * 0.23, foot[1], foot[2]], [s * 0.23, head[1], head[2]], 0.017, SKIN);
    b.path([[s * 0.42, 3.26, -1.62], [s * 0.42, 3.72, -1.72], [s * 0.42, 3.72, -2.42], [s * 0.36, 3.24, -2.58]], 0.016, SKIN, 8);
  }
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    b.rod([-0.23, foot[1] + (head[1] - foot[1]) * t, foot[2] + (head[2] - foot[2]) * t], [0.23, foot[1] + (head[1] - foot[1]) * t, foot[2] + (head[2] - foot[2]) * t], 0.015, SKIN, { sides: 8 });
  }
  b.add(new BoxGeometry(0.82, 0.035, 1.0), SKIN, { at: [0, 3.235, -2.08] });
  for (let i = 0; i < 9; i++) b.add(new BoxGeometry(0.8, 0.018, 0.022), STEEL, { at: [0, 3.262, -1.66 - i * 0.105] });
}

/** A body of straight-edged panels: a polygon in the z-y plane drawn out along x. */
function panelBox(b, outline, width, material, x = 0) {
  const g = new ExtrudeGeometry(new Shape(outline.map(([z, y]) => new Vector2(z, y))), {
    depth: width - 0.06, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1, steps: 1,
  });
  g.translate(0, 0, -(width - 0.06) / 2);
  g.rotateY(-Math.PI / 2);                     // outline x becomes z, depth runs along x
  b.add(g, material, { at: [x, 0, 0] });
}

function ascentStage(b, random) {
  // Cabin: a stubby drum with a chiselled face, both plainly bolted together.
  b.add(new CylinderGeometry(1.16, 1.16, 1.02, 30, 1), SKIN, { at: [0, 4.42, -0.72], turn: [Math.PI / 2, 0, 0] });
  for (const z of [-1.22, -0.72, -0.24]) b.add(new TorusGeometry(1.163, 0.014, 5, 40), INCONEL, { at: [0, 4.42, z] });
  panelBox(b, [[-1.66, 3.42], [-1.20, 3.34], [-1.20, 5.36], [-1.40, 5.28], [-1.74, 4.52]], 1.05, SKIN);
  for (const s of [-1, 1]) {
    // Canted cheeks holding the triangular windows.
    b.group({ at: [s * 0.80, 4.42, -1.32], turn: [0, -s * 0.52, 0] }, () => {
      panelBox(b, [[-0.26, -0.78], [0.16, -0.94], [0.16, 0.86], [0.0, 0.80], [-0.30, 0.12]], 0.70, BLACK_FILM);
      const pane = new Shape([new Vector2(-0.25, 0.54), new Vector2(0.25, 0.54), new Vector2(s * 0.22, 0.06)]);
      b.group({ at: [0, 0.03, -0.165], turn: [0.40, 0, 0] }, () => {
        const g = new ExtrudeGeometry(pane, { depth: 0.012, bevelEnabled: false });
        b.add(g, GLASS, { at: [0, 0, -0.075] });
        const rim = [[-0.25, 0.54], [0.25, 0.54], [s * 0.22, 0.06], [-0.25, 0.54]].map(([x, y]) => [x, y, -0.075]);
        b.path(rim, 0.017, SKIN, 6);
      });
    });
  }
  // Front hatch, handle and hinge.
  b.add(new BoxGeometry(0.80, 0.80, 0.03), { ...SKIN, color: [0.40, 0.39, 0.37] }, { at: [0, 3.86, -1.752], turn: [-0.075, 0, 0] });
  b.path([[-0.40, 3.46, -1.735], [0.40, 3.46, -1.735], [0.40, 4.26, -1.80], [-0.40, 4.26, -1.80], [-0.40, 3.46, -1.735]], 0.016, INCONEL, 6);
  b.rod([0.22, 3.86, -1.80], [0.34, 3.86, -1.80], 0.016, STEEL);

  // Midsection, tanks and aft equipment bay, under film stretched over frames.
  const box = (x0, x1, y0, y1, z0, z1, films) => {
    const c = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
    c.forEach(([ax, az], i) => {
      const [bx, bz] = c[(i + 1) % 4];
      b.add(blanket([[bx, y0, bz], [ax, y0, az], [ax, y1, az], [bx, y1, bz]], 9, 8, 0.03, 0.03, random), films[i % films.length]);
      b.rod([ax, y0, az], [ax, y1, az], 0.02, INCONEL, { sides: 6 });
    });
    b.add(blanket([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], 9, 8, 0.03, 0.03, random), films[0]);
    b.add(blanket([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], 4, 4, 0.01, 0.02, random), under(AMBER_FILM, 0.35));
  };
  box(-1.12, 1.12, 3.30, 5.62, -0.22, 1.05, [SILVER_FILM, BLACK_FILM, SILVER_FILM, BLACK_FILM]);
  box(-0.95, 0.95, 3.42, 5.10, 1.10, 1.72, [BLACK_FILM, SILVER_FILM, AMBER_FILM, SILVER_FILM]);
  for (const s of [-1, 1]) {
    b.add(new SphereGeometry(0.62, 26, 18), s < 0 ? SILVER_FILM : BLACK_FILM, { at: [s * 1.26, 4.02, 0.42] });
    b.add(new SphereGeometry(0.40, 22, 14), AMBER_FILM, { at: [s * 1.18, 4.98, 0.50] });
  }
  b.add(new CylinderGeometry(0.42, 0.46, 0.30, 30), SKIN, { at: [0, 5.76, 0.02] });
  b.add(new CylinderGeometry(0.36, 0.36, 0.035, 30), INCONEL, { at: [0, 5.925, 0.02] });
  b.add(new TorusGeometry(0.42, 0.022, 6, 36), STEEL, { at: [0, 5.91, 0.02], turn: [Math.PI / 2, 0, 0] });

  // Attitude thrusters: four quads on outriggers.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const at = [sx * 1.68, 4.62, sz > 0 ? 1.36 : -0.92];
    b.rod([sx * 1.02, 4.72, at[2] * 0.72], at, 0.045, INCONEL, { sides: 8 });
    b.rod([sx * 1.02, 4.30, at[2] * 0.72], at, 0.03, INCONEL, { sides: 8 });
    b.add(new BoxGeometry(0.17, 0.20, 0.17), PAINT, { at });
    const nozzle = (dx, dy, dz) => b.rod([at[0] + dx * 0.07, at[1] + dy * 0.09, at[2] + dz * 0.07], [at[0] + dx * 0.27, at[1] + dy * 0.30, at[2] + dz * 0.27], 0.022, NOZZLE, { end: 0.074, sides: 14, caps: false });
    nozzle(0, 1, 0); nozzle(0, -1, 0); nozzle(sx, 0, 0); nozzle(0, 0, sz);
  }
}

function antennas(b) {
  // Rendezvous radar above the face.
  b.rod([0, 5.34, -1.18], [0, 5.72, -1.34], 0.05, SKIN);
  b.group({ at: [0, 5.86, -1.40], turn: [-0.5, 0, 0] }, () => {
    b.add(new SphereGeometry(0.42, 26, 10, 0, Math.PI * 2, 0, 0.95), PAINT, { at: [0, 0, 0.30], turn: [-Math.PI / 2, 0, 0], scale: [0.95, 1, 0.8] });
    b.rod([0, 0, -0.06], [0, 0, -0.34], 0.014, SKIN);
    b.add(new ConeGeometry(0.05, 0.08, 12), SKIN, { at: [0, 0, -0.34], turn: [Math.PI / 2, 0, 0] });
  });
  // Steerable S-band dish on its boom, and whip antennas.
  b.rod([1.02, 5.5, 0.1], [1.72, 5.92, 0.1], 0.03, SKIN);
  b.group({ at: [1.80, 6.02, 0.1], turn: [0.35, -0.6, 0] }, () => {
    b.add(new SphereGeometry(0.55, 28, 8, 0, Math.PI * 2, 0, 0.64), PAINT, { at: [0, 0, 0.50], turn: [-Math.PI / 2, 0, 0] });
    b.rod([0, 0, -0.04], [0, 0, -0.30], 0.012, SKIN);
    b.add(new CylinderGeometry(0.05, 0.05, 0.03, 12), SKIN, { at: [0, 0, -0.30], turn: [Math.PI / 2, 0, 0] });
  });
  for (const s of [-1, 1]) {
    b.rod([s * 0.62, 5.62, 0.9], [s * 0.80, 6.45, 1.12], 0.013, STEEL, { end: 0.008, sides: 6 });
    b.rod([s * 0.80, 6.45, 1.12], [s * 0.80, 6.62, 1.12], 0.045, PAINT, { sides: 10 });
  }
}

/**
 * The landed spacecraft, front along -Z, pads near y = 0.
 * @param {import('./GeometryBuilder.js').GeometryBuilder} b
 * @param {number[]} padHeights ground height under the front, left, aft and right pads
 */
export function buildLander(b, padHeights) {
  const random = randomiser(11);
  descentStage(b, random);
  for (let i = 0; i < 4; i++) b.group({ turn: [0, (i * Math.PI) / 2, 0] }, () => leg(b, padHeights[i], i === 0, random));
  ladderAndPorch(b);
  ascentStage(b, random);
  antennas(b);
  // Beacon housing on the docking tunnel.
  b.rod([0.30, 5.90, 0.30], [0.30, 6.16, 0.30], 0.02, SKIN);
  b.add(new CylinderGeometry(0.05, 0.06, 0.05, 14), DARK_PAINT, { at: [0.30, 6.17, 0.30] });
  b.add(new SphereGeometry(0.045, 14, 10), { color: [0.30, 0.02, 0.012], rough: 0.15 }, { at: [0.30, 6.215, 0.30] });
}

export const BEACON = [0.30, 6.22, 0.30];
export const LEG_REACH = 4.05;
export const BODY_RADIUS = 2.3;
