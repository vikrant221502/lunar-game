/**
 * The single definition of the Moon's surface.
 *
 * `rasterize` evaluates the height field over a regular grid. Terrain meshes, normals, shadow
 * sweeps, physics fallback and spawn search all go through it, so what is drawn and what is
 * walked on cannot disagree. It splats craters into the grid rather than testing every crater
 * per sample, which keeps a chunk in the low milliseconds.
 *
 * Coordinates are true world metres in double precision: +X east (towards the morning Sun),
 * +Y up, +Z south.
 */

const NOISE_SEED = 0x51ed270b;
const CRATER_SEED = 0x2f6e2b1;

/** Undulation octaves: [wavelength m, amplitude m]. */
const UNDULATION = [
  [2300, 17], [1010, 9], [430, 4.6], [190, 2.0], [83, 0.8], [37, 0.33],
  [16.3, 0.13], [7.1, 0.052], [3.1, 0.021], [1.37, 0.008],
];

/** Crater size classes: radius spans [r0, 2 r0), one class per octave. */
const CRATER_CLASSES = [];
for (let k = 0; k < 13; k++) {
  const r0 = 0.35 * 2 ** k;
  CRATER_CLASSES.push({ r0, cell: r0 * 5.4, chance: k < 9 ? 0.62 : 0.4, seed: CRATER_SEED + k * 7919 });
}

const GRAD_X = new Float64Array(16);
const GRAD_Z = new Float64Array(16);
for (let i = 0; i < 16; i++) {
  GRAD_X[i] = Math.cos((i / 16) * Math.PI * 2 + 0.2);
  GRAD_Z[i] = Math.sin((i / 16) * Math.PI * 2 + 0.2);
}

function hash(ix, iz, seed) {
  let h = Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iz, 0x165667b1) ^ seed;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Adds `amp` * gradient noise (roughly [-1, 1]) to `out`. */
function addNoise(out, x0, z0, nx, nz, step, wavelength, amp, seed) {
  const inv = 1 / wavelength;
  const gain = amp * 1.5;
  for (let j = 0, o = 0; j < nz; j++) {
    const z = (z0 + j * step) * inv;
    const iz = Math.floor(z);
    const fz = z - iz;
    const wz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
    let cell = NaN;
    let gx00 = 0, gz00 = 0, gx10 = 0, gz10 = 0, gx01 = 0, gz01 = 0, gx11 = 0, gz11 = 0;
    for (let i = 0; i < nx; i++, o++) {
      const x = (x0 + i * step) * inv;
      const ix = Math.floor(x);
      if (ix !== cell) {
        cell = ix;
        let g = hash(ix, iz, seed) & 15; gx00 = GRAD_X[g]; gz00 = GRAD_Z[g];
        g = hash(ix + 1, iz, seed) & 15; gx10 = GRAD_X[g]; gz10 = GRAD_Z[g];
        g = hash(ix, iz + 1, seed) & 15; gx01 = GRAD_X[g]; gz01 = GRAD_Z[g];
        g = hash(ix + 1, iz + 1, seed) & 15; gx11 = GRAD_X[g]; gz11 = GRAD_Z[g];
      }
      const fx = x - ix;
      const wx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
      const a = gx00 * fx + gz00 * fz;
      const b = gx10 * (fx - 1) + gz10 * fz;
      const c = gx01 * fx + gz01 * (fz - 1);
      const d = gx11 * (fx - 1) + gz11 * (fz - 1);
      const top = a + (b - a) * wx;
      out[o] += gain * (top + (c + (d - c) * wx - top) * wz);
    }
  }
}

/** Splat every crater of one size class that touches the grid. */
function addCraters(cls, height, albedo, openness, x0, z0, nx, nz, step, lodStep) {
  const { r0, cell, chance, seed } = cls;
  if (2 * r0 < 1.5 * lodStep) return;
  const x1 = x0 + (nx - 1) * step;
  const z1 = z0 + (nz - 1) * step;
  const maxReach = 2 * r0 * 4.2;
  const cx0 = Math.floor((x0 - maxReach) / cell), cx1 = Math.floor((x1 + maxReach) / cell);
  const cz0 = Math.floor((z0 - maxReach) / cell), cz1 = Math.floor((z1 + maxReach) / cell);

  for (let cz = cz0; cz <= cz1; cz++) {
    for (let cx = cx0; cx <= cx1; cx++) {
      const h1 = hash(cx, cz, seed);
      if ((h1 & 1023) / 1024 > chance) continue;
      const h2 = hash(cx, cz, seed ^ 0x5bd1e995);
      const h3 = hash(cx, cz, seed ^ 0x3c6ef372);
      const uSize = ((h1 >>> 10) & 1023) / 1023;
      const r = r0 * 2 ** (uSize * uSize);           // skewed small: N(>D) ~ D^-2
      const lodWeight = smoothstep(1.5, 3, r / lodStep);
      if (lodWeight <= 0) continue;

      const u = ((h1 >>> 20) & 1023) / 1023;
      const fresh = u * u * Math.sqrt(u);             // most craters are old and subdued
      const px = (cx + (h2 & 0xffff) / 65535) * cell;
      const pz = (cz + (h2 >>> 16) / 65535) * cell;
      const rayed = fresh > 0.55 && r > 0.8;
      const reach = r * (rayed ? 4.2 : 2.2);
      if (px + reach < x0 || px - reach > x1 || pz + reach < z0 || pz - reach > z1) continue;

      const size = r > 200 ? 0.8 : 1;                 // big craters are proportionally shallower
      const depth = r * (0.05 + 0.31 * fresh) * size * lodWeight;
      const rim = depth * (0.16 + 0.1 * fresh);
      const soft = depth * (1.0 - 0.8 * fresh);       // rounding of the rim crest by erosion
      const floor = -depth * (0.72 + 0.25 * fresh);
      const floorSoft = depth * 0.35;
      const e2 = (((h3 & 255) / 255) - 0.5) * 0.22;   // cheap angular irregularity
      const e2b = (((h3 >>> 8) & 255) / 255 - 0.5) * 0.22;
      const e3 = (((h3 >>> 16) & 255) / 255 - 0.5) * 0.16;
      const rayPhase = ((h3 >>> 24) / 255) * 6.2832;
      const rayCount = 5 + (h3 & 7);

      const i0 = Math.max(0, Math.ceil((px - reach - x0) / step));
      const i1 = Math.min(nx - 1, Math.floor((px + reach - x0) / step));
      const j0 = Math.max(0, Math.ceil((pz - reach - z0) / step));
      const j1 = Math.min(nz - 1, Math.floor((pz + reach - z0) / step));
      const invR = 1 / r;
      for (let j = j0; j <= j1; j++) {
        const dz = (z0 + j * step - pz) * invR;
        for (let i = i0; i <= i1; i++) {
          const dx = (x0 + i * step - px) * invR;
          const d2 = dx * dx + dz * dz;
          if (d2 > 17.64) continue;
          const len = Math.sqrt(d2) + 1e-6;
          const nxr = dx / len, nzr = dz / len;
          const wob = 1 + e2 * (nxr * nxr - nzr * nzr) + e2b * nxr * nzr + e3 * nxr * (nxr * nxr - 3 * nzr * nzr);
          const t = len * wob;
          const o = j * nx + i;
          if (t < 2.2) {
            let bowl = (depth + rim) * t * t - depth;
            const kf = Math.max(0, floorSoft - Math.abs(bowl - floor)) / floorSoft;
            bowl = Math.max(bowl, floor) + kf * kf * floorSoft * 0.25;
            const flank = t < 0.6 ? rim * 4.63 : rim / (t * t * t);
            const ks = Math.max(0, soft - Math.abs(bowl - flank)) / soft;
            const shape = Math.min(bowl, flank) - ks * ks * soft * 0.25;
            height[o] += shape * (1 - smoothstep(1.2, 2.2, t));
            if (openness !== null && t < 1.05) {
              openness[o] *= 1 - Math.min(0.75, (depth * invR) * 1.5) * (1 - t * t * 0.907);
            }
          }
          if (albedo !== null && fresh > 0.3) {
            let bright = 0.2 * (fresh - 0.3) * (1 - smoothstep(0.7, 2.0, t));
            if (rayed && t > 0.7) {
              const a = Math.atan2(dz, dx);
              const s = 0.5 + 0.5 * Math.sin(a * rayCount + rayPhase + 1.7 * Math.sin(a * 3 + rayPhase * 2));
              bright += 0.3 * (fresh - 0.4) * s * s * s * s * (1 - smoothstep(1.0, 4.1, t));
            }
            albedo[o] += bright * lodWeight;
          }
        }
      }
    }
  }
}

/**
 * Fill a grid of nx * nz samples spaced `step` metres from (x0, z0).
 *
 * @param {Float64Array|Float32Array} height   receives metres
 * @param {Float32Array|null} albedo           receives a multiplier around 1
 * @param {Float32Array|null} openness         receives visible sky fraction from crater geometry
 * @param {number} lodStep  finest detail to include; features too small for it are faded out
 * @param {Float64Array} scratch               at least nx * nz * 2
 */
export function rasterize(height, albedo, openness, x0, z0, nx, nz, step, lodStep, scratch) {
  const n = nx * nz;
  height.fill(0, 0, n);
  if (albedo !== null) albedo.fill(1, 0, n);
  if (openness !== null) openness.fill(1, 0, n);

  // Highland massifs rising out of a mare plain, rounded by four billion years of impacts.
  const mask = scratch.subarray(0, n);
  const ridge = scratch.subarray(n, n * 2);
  mask.fill(0);
  ridge.fill(0);
  addNoise(mask, x0, z0, nx, nz, step, 9100, 1.0, NOISE_SEED + 101);
  addNoise(mask, x0, z0, nx, nz, step, 3700, 0.42, NOISE_SEED + 102);
  addNoise(ridge, x0, z0, nx, nz, step, 2900, 1.0, NOISE_SEED + 103);
  addNoise(ridge, x0, z0, nx, nz, step, 1270, 0.5, NOISE_SEED + 104);
  addNoise(ridge, x0, z0, nx, nz, step, 560, 0.2, NOISE_SEED + 105);
  for (let i = 0; i < n; i++) {
    const m = smoothstep(0.12, 0.95, mask[i]);
    // Rounded ridged FBM: sqrt keeps the crest smooth instead of a terrestrial knife edge.
    const crest = 1 - Math.sqrt(ridge[i] * ridge[i] + 0.035);
    height[i] = m * (900 + 420 * crest);
    if (albedo !== null) albedo[i] = 1 + 0.16 * m;
  }

  for (let k = 0; k < UNDULATION.length; k++) {
    const [wavelength, amp] = UNDULATION[k];
    const w = smoothstep(2, 5, wavelength / lodStep);
    if (w > 0) addNoise(height, x0, z0, nx, nz, step, wavelength, amp * w, NOISE_SEED + k);
  }
  if (albedo !== null) {
    addNoise(albedo, x0, z0, nx, nz, step, 610, 0.05, NOISE_SEED + 201);
    addNoise(albedo, x0, z0, nx, nz, step, 47, 0.035, NOISE_SEED + 202);
    if (lodStep < 2) addNoise(albedo, x0, z0, nx, nz, step, 5.3, 0.03, NOISE_SEED + 203);
  }
  for (let k = CRATER_CLASSES.length - 1; k >= 0; k--) {
    addCraters(CRATER_CLASSES[k], height, albedo, openness, x0, z0, nx, nz, step, lodStep);
  }
}
