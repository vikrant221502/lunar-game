import { ExternalTexture } from 'three';
import { HEIGHT_FLOATS, MIP_LEVELS, SHADE_OFFSETS, TILE, VERTS } from './ChunkGenerator.js';

export const FREE = 0;
export const PENDING = 1;
export const READY = 2;

const TABLE_SIZE = 1024;                       // open addressing, at most a quarter full

/**
 * Fixed-capacity store of terrain chunks. A slot is a layer in two GPU texture arrays plus a
 * CPU copy of its heights for physics. Nothing here is allocated after construction.
 */
export class ChunkPool {
  constructor(renderer, capacity, anisotropy) {
    this.renderer = renderer;
    const gl = renderer.getContext();
    this.capacity = Math.min(capacity, gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS));
    this.anisotropy = anisotropy;
    const n = this.capacity;
    this.state = new Uint8Array(n);
    this.level = new Int32Array(n);
    this.ix = new Int32Array(n);
    this.iz = new Int32Array(n);
    this.min = new Float32Array(n);
    this.max = new Float32Array(n);
    this.used = new Float64Array(n);
    this.ticket = new Uint32Array(n);
    this.table = new Int16Array(TABLE_SIZE).fill(-1);
    this.heights = new Float32Array(n * HEIGHT_FLOATS);
    this.heightTexture = new ExternalTexture();
    this.shadeTexture = new ExternalTexture();
    this.createTextures();
  }

  createTextures() {
    const gl = this.renderer.getContext();
    const make = (levels, format, w) => {
      const tex = gl.createTexture();
      this.renderer.state.activeTexture(gl.TEXTURE0);
      this.renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, format, w, w, this.capacity);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return tex;
    };
    this.heightTexture.sourceTexture = make(1, gl.RGBA32F, VERTS);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    this.shadeTexture.sourceTexture = make(MIP_LEVELS, gl.RGBA16F, TILE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    if (aniso) {
      const max = gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
      gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(max, this.anisotropy));
    }
  }

  /** After a lost context every layer is blank: forget the chunks and let them stream in again. */
  restore() {
    this.state.fill(FREE);
    for (let i = 0; i < this.capacity; i++) this.ticket[i]++;
    this.table.fill(-1);
    this.createTextures();
  }

  static #hash(level, ix, iz) {
    const h = Math.imul(ix, 0x9e3779b1) ^ Math.imul(iz, 0x85ebca77) ^ Math.imul(level + 1, 0xc2b2ae3d);
    return (h ^ (h >>> 15)) & (TABLE_SIZE - 1);
  }

  /** @returns {number} slot holding this chunk in any state, or -1 */
  find(level, ix, iz) {
    for (let p = ChunkPool.#hash(level, ix, iz); ; p = (p + 1) & (TABLE_SIZE - 1)) {
      const s = this.table[p];
      if (s < 0) return -1;
      if (this.level[s] === level && this.ix[s] === ix && this.iz[s] === iz) return s;
    }
  }

  /** Claim a free slot, or recycle the one unseen for longest. Returns -1 if all are in use. */
  claim(level, ix, iz, frame) {
    let best = -1;
    let oldest = frame;
    for (let s = 0; s < this.capacity; s++) {
      if (this.state[s] === FREE) { best = s; break; }
      if (this.state[s] === READY && this.used[s] < oldest) { oldest = this.used[s]; best = s; }
    }
    if (best < 0) return -1;
    this.state[best] = PENDING;
    this.level[best] = level;
    this.ix[best] = ix;
    this.iz[best] = iz;
    this.used[best] = frame;
    this.ticket[best]++;
    this.#rebuildTable();
    return best;
  }

  #rebuildTable() {
    this.table.fill(-1);
    for (let s = 0; s < this.capacity; s++) {
      if (this.state[s] === FREE) continue;
      let p = ChunkPool.#hash(this.level[s], this.ix[s], this.iz[s]);
      while (this.table[p] >= 0) p = (p + 1) & (TABLE_SIZE - 1);
      this.table[p] = s;
    }
  }

  /** Copy a generated chunk into its layer. */
  store(slot, min, max, heights, shade) {
    const { state } = this.renderer;
    const gl = this.renderer.getContext();
    this.heights.set(heights, slot * HEIGHT_FLOATS);
    this.min[slot] = min;
    this.max[slot] = max;

    // Through the renderer's cache so its idea of the GL state stays true. FLIP_Y and
    // PREMULTIPLY are illegal for 3D uploads from memory.
    state.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    state.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    state.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    state.activeTexture(gl.TEXTURE0);
    state.bindTexture(gl.TEXTURE_2D_ARRAY, this.heightTexture.sourceTexture);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, slot, VERTS, VERTS, 1, gl.RGBA, gl.FLOAT, heights);
    state.bindTexture(gl.TEXTURE_2D_ARRAY, this.shadeTexture.sourceTexture);
    for (let m = 0; m < MIP_LEVELS; m++) {
      const n = TILE >> m;
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, m, 0, 0, slot, n, n, 1, gl.RGBA, gl.HALF_FLOAT, shade, SHADE_OFFSETS[m]);
    }
    this.state[slot] = READY;
  }
}
