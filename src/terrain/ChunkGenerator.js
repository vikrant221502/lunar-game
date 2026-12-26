import { rasterize } from './LunarHeight.js';

/** Quads along a chunk edge. Texels are twice as dense as vertices. */
export const SEGMENTS = 64;
export const VERTS = SEGMENTS + 1;
/** Shading tile: 128 cells plus a 4 texel apron so mips and filtering never see an edge. */
export const APRON = 4;
export const TILE = SEGMENTS * 2 + APRON * 2;
export const MIP_LEVELS = 4;
/** Ground size of the finest chunk (0.25 m vertices, 0.125 m texels). */
export const LEAF_SIZE = 16;

export const HEIGHT_FLOATS = VERTS * VERTS * 4;
export const SHADE_OFFSETS = [];
let shadeTotal = 0;
for (let m = 0; m < MIP_LEVELS; m++) {
  SHADE_OFFSETS.push(shadeTotal);
  shadeTotal += (TILE >> m) ** 2 * 4;
}
export const SHADE_HALVES = shadeTotal;

const GRID = TILE + 1;                       // corner samples of the shading cells
const PARENT = SEGMENTS / 2 + 1;
/** How far sunward (in chunk sizes) occluders are searched, as strips of falling resolution. */
const STRIPS = [
  { from: 0, length: 1, cells: 64 },
  { from: 1, length: 2, cells: 32 },
  { from: 3, length: 4, cells: 16 },
  { from: 7, length: 8, cells: 8 },
  { from: 15, length: 16, cells: 8 },
  { from: 31, length: 32, cells: 8 },
];
const MAX_SHADOW_REACH = 6000;

const f32 = new Float32Array(1);
const u32 = new Uint32Array(f32.buffer);
function toHalf(v) {
  f32[0] = v;
  const x = u32[0];
  const sign = (x >>> 16) & 0x8000;
  const e = ((x >>> 23) & 255) - 112;
  if (e <= 0) return sign;                   // flush denormals: far below anything visible here
  if (e >= 31) return sign | 0x7bff;
  return (sign | (e << 10) | ((x >>> 13) & 0x3ff)) + ((x >>> 12) & 1);
}

/**
 * Builds everything the GPU needs for one chunk into caller-owned buffers. Runs in a worker;
 * the same class runs on the main thread when workers are unavailable.
 */
export class ChunkGenerator {
  /** @param {number} sunTan tangent of the Sun's elevation; the Sun sits due +X. */
  constructor(sunTan) {
    this.sunTan = sunTan;
    this.height = new Float64Array(GRID * GRID);
    this.albedo = new Float32Array(GRID * GRID);
    this.open = new Float32Array(GRID * GRID);
    this.shadow = new Float64Array(GRID * GRID);
    this.parent = new Float64Array(PARENT * PARENT);
    this.strip = new Float64Array(75 * 65);
    this.scratch = new Float64Array(GRID * GRID * 2);
    this.front = new Float64Array(80);
    this.nextFront = new Float64Array(80);
    this.level = new Float32Array(TILE * TILE * 4);
    this.bounds = new Float32Array(2);
  }

  /**
   * @param {Float32Array} heights  RGBA per vertex: height, parent-LOD height, sky openness, 0
   * @param {Uint16Array} shade     RGBA16F mip chain: dh/dx, dh/dz, sun clearance, albedo
   * @returns {Float32Array} [min, max] height
   */
  generate(level, ix, iz, heights, shade) {
    const size = LEAF_SIZE * 2 ** level;
    const x0 = ix * size;
    const z0 = iz * size;
    const texel = size / (SEGMENTS * 2);
    const H = this.height;
    rasterize(H, this.albedo, this.open, x0 - APRON * texel, z0 - APRON * texel, GRID, GRID, texel, texel, this.scratch);
    rasterize(this.parent, null, null, x0, z0, PARENT, PARENT, texel * 4, texel * 2, this.scratch);
    this.#writeVertices(heights);
    this.#sweepShadow(x0, z0, size, texel);
    this.#writeShade(shade, texel);
    return this.bounds;
  }

  #writeVertices(out) {
    const { height: H, open, parent: P } = this;
    let lo = Infinity, hi = -Infinity;
    for (let j = 0, o = 0; j < VERTS; j++) {
      const pj = j >> 1, oj = j & 1;
      for (let i = 0; i < VERTS; i++, o += 4) {
        const src = (j * 2 + APRON) * GRID + i * 2 + APRON;
        const p = pj * PARENT + (i >> 1);
        // Odd vertices land on the parent's edges, or on its a-d diagonal.
        const hp = 0.5 * (P[p] + P[p + oj * PARENT + (i & 1)]);
        const h = H[src];
        out[o] = h;
        out[o + 1] = hp;
        out[o + 2] = open[src];
        out[o + 3] = 0;
        lo = Math.min(lo, h, hp);
        hi = Math.max(hi, h, hp);
      }
    }
    this.bounds[0] = lo;
    this.bounds[1] = hi;
  }

  /**
   * Because the Sun is due +X, the height of the shadow volume can be swept row by row:
   *   S(x) = max(h(x + d), S(x + d)) - d * tan(elevation)
   * starting from far sunward strips and marching into the chunk.
   */
  #sweepShadow(x0, z0, size, texel) {
    const { strip, scratch, sunTan } = this;
    const zStart = z0 - APRON * texel;
    const zSpan = size + APRON * 2 * texel;
    let front = this.front, next = this.nextFront;
    let frontRows = 2;
    let frontStep = zSpan;
    front.fill(-1e9);
    const xEdge = x0 + size + APRON * texel;

    for (let s = STRIPS.length - 1; s >= 0; s--) {
      const { from, length, cells } = STRIPS[s];
      if (from * size > MAX_SHADOW_REACH) continue;
      const step = (length * size) / cells;
      const rowsWanted = Math.max(2, Math.ceil(zSpan / step) + 1);
      const sx = xEdge + from * size;
      rasterize(strip, null, null, sx, zStart, cells + 1, rowsWanted, step, step, scratch);
      for (let j = 0; j < rowsWanted; j++) {
        const f = Math.min(frontRows - 1.0001, Math.max(0, (j * step) / frontStep));
        const k = Math.floor(f);
        let S = front[k] + (front[k + 1] - front[k]) * (f - k);
        for (let i = cells; i > 0; i--) {
          S = Math.max(S, strip[j * (cells + 1) + i]) - step * sunTan;
        }
        next[j] = S;
      }
      const swap = front; front = next; next = swap;
      frontRows = rowsWanted;
      frontStep = step;
    }

    const H = this.height, out = this.shadow;
    const drop = texel * sunTan;
    for (let j = 0; j < GRID; j++) {
      const f = Math.min(frontRows - 1.0001, (j * texel) / frontStep);
      const k = Math.floor(f);
      let S = front[k] + (front[k + 1] - front[k]) * (f - k);
      const row = j * GRID;
      out[row + GRID - 1] = H[row + GRID - 1] - S;
      for (let i = GRID - 2; i >= 0; i--) {
        S = Math.max(S, H[row + i + 1]) - drop;
        out[row + i] = H[row + i] - S;
      }
    }
  }

  #writeShade(out, texel) {
    const { height: H, shadow: S, albedo: A, level } = this;
    const inv = 0.5 / texel;
    const clamp = texel * 8;
    for (let j = 0, o = 0; j < TILE; j++) {
      for (let i = 0; i < TILE; i++, o += 4) {
        const a = j * GRID + i, b = a + 1, c = a + GRID, d = c + 1;
        level[o] = (H[b] + H[d] - H[a] - H[c]) * inv;
        level[o + 1] = (H[c] + H[d] - H[a] - H[b]) * inv;
        const clear = 0.25 * (S[a] + S[b] + S[c] + S[d]);
        level[o + 2] = Math.min(clamp, Math.max(-clamp, clear)) / texel;
        level[o + 3] = 0.25 * (A[a] + A[b] + A[c] + A[d]);
      }
    }
    for (let m = 0, n = TILE; m < MIP_LEVELS; m++, n >>= 1) {
      const base = SHADE_OFFSETS[m];
      for (let k = 0; k < n * n * 4; k++) out[base + k] = toHalf(level[k]);
      const half = n >> 1;
      for (let j = 0, o = 0; j < half; j++) {
        for (let i = 0; i < half; i++) {
          const p = (j * 2 * n + i * 2) * 4;
          for (let ch = 0; ch < 4; ch++, o++) {
            // In-place is safe: the write index never passes the read index.
            level[o] = 0.25 * (level[p + ch] + level[p + ch + 4] + level[p + ch + n * 4] + level[p + ch + n * 4 + 4]);
          }
        }
      }
    }
  }
}
