import {
  BufferAttribute, DynamicDrawUsage, Frustum, InstancedBufferAttribute, InstancedBufferGeometry,
  Box3, Matrix4, Mesh,
} from 'three';
import {
  ChunkGenerator, HEIGHT_FLOATS, LEAF_SIZE, SEGMENTS, SHADE_HALVES, VERTS,
} from './ChunkGenerator.js';
import { ChunkPool, READY } from './ChunkPool.js';
import { rasterize } from './LunarHeight.js';
import { MOON_RADIUS } from '../shaders/common/curvature.js';

const ROOT_LEVEL = 9;                          // 8192 m roots, 3 x 3 around the player
const ROOT_SIZE = LEAF_SIZE * 2 ** ROOT_LEVEL;
const UPLOADS_PER_FRAME = 2;
const MAX_REQUESTS = 128;
const SUBSTEP_CELL = LEAF_SIZE / SEGMENTS;

/** One grid patch shared by every chunk; `aGrid` = column, row, skirt flag. */
function buildPatch() {
  const n = VERTS;
  const verts = new Uint8Array((n * n + 4 * n) * 4);
  const index = new Uint16Array((SEGMENTS * SEGMENTS + 4 * SEGMENTS) * 6);
  let v = 0;
  const put = (x, z, skirt) => { verts[v * 4] = x; verts[v * 4 + 1] = z; verts[v * 4 + 2] = skirt; return v++; };
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) put(x, z, 0);
  let k = 0;
  const tri = (a, b, c) => { index[k++] = a; index[k++] = b; index[k++] = c; };
  for (let z = 0; z < SEGMENTS; z++) {
    for (let x = 0; x < SEGMENTS; x++) {
      const a = z * n + x, b = a + 1, c = a + n, d = c + 1;
      tri(a, c, d);
      tri(a, d, b);
    }
  }
  // Skirts hide the hairline a neighbour of a different LOD could open while chunks stream.
  const edge = (at, flip) => {
    const first = v;
    for (let i = 0; i < n; i++) { const [x, z] = at(i); put(x, z, 1); }
    for (let i = 0; i < SEGMENTS; i++) {
      const [x0, z0] = at(i), [x1, z1] = at(i + 1);
      const a = z0 * n + x0, b = z1 * n + x1, c = first + i, d = c + 1;
      if (flip) { tri(a, b, d); tri(a, d, c); } else { tri(a, d, b); tri(a, c, d); }
    }
  };
  edge((i) => [i, 0], true);
  edge((i) => [i, SEGMENTS], false);
  edge((i) => [0, i], false);
  edge((i) => [SEGMENTS, i], true);
  return { verts: new BufferAttribute(verts, 4), index: new BufferAttribute(index, 1) };
}

class ChunkBatch {
  constructor(patch, capacity, material) {
    this.data = new Float32Array(capacity * 4);
    this.attribute = new InstancedBufferAttribute(this.data, 4);
    this.attribute.setUsage(DynamicDrawUsage);
    this.geometry = new InstancedBufferGeometry();
    this.geometry.setAttribute('aGrid', patch.verts);
    this.geometry.setAttribute('aChunk', this.attribute);
    this.geometry.setIndex(patch.index);
    this.geometry.instanceCount = 0;
    this.mesh = new Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;           // culled per chunk below
    this.mesh.matrixAutoUpdate = false;
  }
}

/**
 * Streams a quadtree of chunks around the camera and draws all of them in one instanced call:
 * heights come from a texture array in the vertex shader, so a chunk is only a (x, z, size, layer).
 */
export class TerrainManager {
  /**
   * @param {object} o
   * @param {(() => Worker)|null} o.createWorker
   */
  constructor({ renderer, material, shadowMaterial, sunTan, quality, createWorker }) {
    this.sunTan = sunTan;
    /** A node splits when the camera is nearer than split * size; the shader morph agrees. */
    this.split = quality.split;
    this.pool = new ChunkPool(renderer, quality.chunkCapacity, quality.anisotropy);
    const patch = buildPatch();
    this.view = new ChunkBatch(patch, this.pool.capacity, material);
    this.shadow = new ChunkBatch(patch, this.pool.capacity, shadowMaterial);
    this.mesh = this.view.mesh;
    this.shadowMesh = this.shadow.mesh;

    this.frame = 0;
    this.visible = new Int16Array(this.pool.capacity);
    this.visibleDistance = new Float32Array(this.pool.capacity);
    this.selected = new Int16Array(this.pool.capacity);
    this.selectedCount = 0;
    this.reqLevel = new Int32Array(MAX_REQUESTS);
    this.reqX = new Int32Array(MAX_REQUESTS);
    this.reqZ = new Int32Array(MAX_REQUESTS);
    this.reqScore = new Float64Array(MAX_REQUESTS);
    this.reqCount = 0;
    this.missing = 0;
    this.starved = false;
    this.cam = { x: 0, y: 0, z: 0 };
    this.frustum = new Frustum();
    this.matrix = new Matrix4();
    this.box = new Box3();
    this.stats = { drawn: 0, selected: 0, casters: 0, generated: 0 };

    this.done = [];
    this.idleBuffers = [];
    this.workers = [];
    this.inFlight = 0;
    this.fallback = null;
    this.#startWorkers(createWorker, quality.workers);
    this.pointOut = new Float64Array(4);
    this.pointScratch = new Float64Array(8);
    this.pointAlbedo = new Float32Array(4);
  }

  #startWorkers(createWorker, count) {
    const addBuffers = () => this.idleBuffers.push({
      heights: new Float32Array(HEIGHT_FLOATS), shade: new Uint16Array(SHADE_HALVES),
    });
    const fallBack = () => {
      if (this.fallback) return;
      this.workers.forEach((w) => w.handle.terminate());
      this.workers.length = 0;
      this.fallback = new ChunkGenerator(this.sunTan);
      this.pool.restore();                     // whatever a dead worker was holding is asked for again
      this.done.length = 0;
      this.idleBuffers.length = 0;
      this.inFlight = 0;
      addBuffers();
      addBuffers();
    };
    try {
      if (!createWorker) throw new Error('no worker factory');
      for (let i = 0; i < count; i++) {
        const worker = { handle: createWorker(), load: 0 };
        worker.handle.onmessage = ({ data }) => {
          if (data.type !== 'chunk') return;
          worker.load--;
          this.inFlight--;
          this.done.push(data);
        };
        worker.handle.onerror = (event) => { event.preventDefault?.(); fallBack(); };
        worker.handle.postMessage({ type: 'init', sunTan: this.sunTan });
        this.workers.push(worker);
        addBuffers(); addBuffers(); addBuffers();
      }
    } catch {
      fallBack();                              // blocked by policy: generate on this thread instead
    }
  }

  /** Bare height evaluation at the finest LOD, for spawn placement and as a physics fallback. */
  evaluate(x, z) {
    const cell = SUBSTEP_CELL;
    const x0 = Math.floor(x / cell) * cell, z0 = Math.floor(z / cell) * cell;
    const p = this.pointOut;
    rasterize(p, null, null, x0, z0, 2, 2, cell, cell / 2, this.pointScratch);
    return triangleHeight(p[0], p[1], p[2], p[3], (x - x0) / cell, (z - z0) / cell);
  }

  /** Soil brightness around 1. Fresh craters and their rays stand out above it. */
  albedoAt(x, z) {
    rasterize(this.pointOut, this.pointAlbedo, null, x, z, 1, 1, SUBSTEP_CELL, SUBSTEP_CELL / 2, this.pointScratch);
    return this.pointAlbedo[0];
  }

  /** Height of the finest rendered triangle under (x, z): exactly the surface on screen. */
  heightAt(x, z) {
    const cx = Math.floor(x / LEAF_SIZE), cz = Math.floor(z / LEAF_SIZE);
    const slot = this.pool.find(0, cx, cz);
    if (slot < 0 || this.pool.state[slot] !== READY) return this.evaluate(x, z);
    const u = (x - cx * LEAF_SIZE) / SUBSTEP_CELL, v = (z - cz * LEAF_SIZE) / SUBSTEP_CELL;
    const i = Math.min(SEGMENTS - 1, Math.floor(u)), j = Math.min(SEGMENTS - 1, Math.floor(v));
    const o = slot * HEIGHT_FLOATS + (j * VERTS + i) * 4;
    const h = this.pool.heights;
    return triangleHeight(h[o], h[o + 4], h[o + VERTS * 4], h[o + VERTS * 4 + 4], u - i, v - j);
  }

  /** Select, stream and cull for this frame. `x, y, z` is the camera in true world metres. */
  update(x, y, z, originX, originZ, viewProjection) {
    this.frame++;
    this.cam.x = x; this.cam.y = y; this.cam.z = z;
    this.selectedCount = 0;
    this.reqCount = 0;
    this.missing = 0;
    this.#collect();                           // `starved` still describes the previous frame here

    const rx = Math.floor(x / ROOT_SIZE), rz = Math.floor(z / ROOT_SIZE);
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        this.#visit(ROOT_LEVEL, rx + i, rz + j);
      }
    }
    this.#prefetchRoots(x / ROOT_SIZE - rx, z / ROOT_SIZE - rz, rx, rz);
    this.#dispatch();
    this.#cull(originX, originZ, viewProjection);
  }

  /** Near a root's edge, hold the next row out as well, so distant massifs never pop in. */
  #prefetchRoots(fx, fz, rx, rz) {
    const ahead = 0.15;
    const sx = fx > 1 - ahead ? 2 : fx < ahead ? -2 : 0;
    const sz = fz > 1 - ahead ? 2 : fz < ahead ? -2 : 0;
    if (sx !== 0) for (let j = -1; j <= 1; j++) this.#ready(ROOT_LEVEL, rx + sx, rz + j);
    if (sz !== 0) for (let i = -1; i <= 1; i++) this.#ready(ROOT_LEVEL, rx + i, rz + sz);
  }

  /** Nothing left to stream, or no slot left to stream it into. */
  get settled() { return (this.missing === 0 || this.starved) && this.done.length === 0 && this.inFlight === 0; }

  #distance(level, ix, iz, slot) {
    const size = LEAF_SIZE * 2 ** level;
    const dx = Math.max(ix * size - this.cam.x, 0, this.cam.x - (ix + 1) * size);
    const dz = Math.max(iz * size - this.cam.z, 0, this.cam.z - (iz + 1) * size);
    const dy = slot < 0 ? 0 : Math.max(this.pool.min[slot] - this.cam.y, 0, this.cam.y - this.pool.max[slot]);
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  /** Is the chunk drawable? Marks it as in use, and queues it if it does not exist yet. */
  #ready(level, ix, iz) {
    const slot = this.pool.find(level, ix, iz);
    if (slot >= 0) {
      this.pool.used[slot] = this.frame;
      if (this.pool.state[slot] === READY) return true;
      this.missing++;
      return false;
    }
    this.missing++;
    if (this.reqCount < MAX_REQUESTS) {
      const r = this.reqCount++;
      this.reqLevel[r] = level;
      this.reqX[r] = ix;
      this.reqZ[r] = iz;
      // Coarse first so there is always something to stand in, then nearest first.
      // Scored by parent, so four siblings arrive together: half-filled sets could exhaust the pool.
      const d = level === ROOT_LEVEL ? this.#distance(level, ix, iz, -1) : this.#distance(level + 1, ix >> 1, iz >> 1, -1);
      this.reqScore[r] = d / (LEAF_SIZE * 2 ** level) - level * 0.5;
    }
    return false;
  }

  /**
   * Draw this node or its children. Whichever set is wanted but missing is requested while the
   * other stands in, so split nodes need not stay resident: they are simply the first recycled.
   */
  #visit(level, ix, iz) {
    const slot = this.pool.find(level, ix, iz);
    const size = LEAF_SIZE * 2 ** level;
    if (level > 0) {
      const split = this.#distance(level, ix, iz, slot) < size * this.split;
      if (split || !this.#ready(level, ix, iz)) {
        const l = level - 1, x = ix * 2, z = iz * 2;
        if (split ? this.#wantChildren(l, x, z) : this.#haveChildren(l, x, z)) {
          this.#visit(l, x, z);
          this.#visit(l, x + 1, z);
          this.#visit(l, x, z + 1);
          this.#visit(l, x + 1, z + 1);
          return;
        }
      }
    }
    if (this.#ready(level, ix, iz)) this.selected[this.selectedCount++] = slot;
  }

  #wantChildren(l, x, z) {
    const a = this.#ready(l, x, z), b = this.#ready(l, x + 1, z);
    const c = this.#ready(l, x, z + 1), d = this.#ready(l, x + 1, z + 1);
    return a && b && c && d;
  }

  /** Children count as standing in if they, or everything below them, are drawable. */
  #haveChildren(l, x, z) {
    if (this.starved) return false;            // stand-ins must not hold every slot after a big jump
    return this.#drawable(l, x, z) && this.#drawable(l, x + 1, z)
      && this.#drawable(l, x, z + 1) && this.#drawable(l, x + 1, z + 1);
  }

  #drawable(level, ix, iz) {
    const slot = this.pool.find(level, ix, iz);
    return slot >= 0 && this.pool.state[slot] === READY;
  }

  #collect() {
    for (let n = 0; n < UPLOADS_PER_FRAME && this.done.length > 0; n++) {
      const r = this.done.shift();
      if (this.pool.ticket[r.slot] === r.ticket) this.pool.store(r.slot, r.min, r.max, r.heights, r.shade);
      this.idleBuffers.push(r);
      this.stats.generated++;
    }
  }

  #dispatch() {
    this.starved = false;
    while (this.idleBuffers.length > 0) {
      let best = -1;
      for (let r = 0; r < this.reqCount; r++) {
        if (this.reqScore[r] < Infinity && (best < 0 || this.reqScore[r] < this.reqScore[best])) best = r;
      }
      if (best < 0) return;
      this.reqScore[best] = Infinity;
      const level = this.reqLevel[best], ix = this.reqX[best], iz = this.reqZ[best];
      const slot = this.pool.claim(level, ix, iz, this.frame);
      if (slot < 0) { this.starved = true; return; }
      const { heights, shade } = this.idleBuffers.pop();
      const ticket = this.pool.ticket[slot];
      if (this.fallback) {
        const b = this.fallback.generate(level, ix, iz, heights, shade);
        this.done.push({ slot, ticket, min: b[0], max: b[1], heights, shade });
        return;                                // at most one chunk per frame on this thread
      }
      let worker = this.workers[0];
      for (const w of this.workers) if (w.load < worker.load) worker = w;
      worker.load++;
      this.inFlight++;
      worker.handle.postMessage({ type: 'chunk', slot, ticket, level, ix, iz, heights, shade }, [heights.buffer, shade.buffer]);
    }
  }

  #cull(originX, originZ, viewProjection) {
    this.frustum.setFromProjectionMatrix(viewProjection);
    const { pool, box, visible, visibleDistance } = this;
    let n = 0;
    for (let k = 0; k < this.selectedCount; k++) {
      const s = this.selected[k];
      const size = LEAF_SIZE * 2 ** pool.level[s];
      const x = pool.ix[s] * size - originX, z = pool.iz[s] * size - originZ;
      const d = this.#distance(pool.level[s], pool.ix[s], pool.iz[s], s);
      const far = d + size * 1.5;
      box.min.set(x, pool.min[s] - (far * far) / (2 * MOON_RADIUS), z);
      box.max.set(x + size, pool.max[s], z + size);
      if (!this.frustum.intersectsBox(box)) continue;
      // Insertion sort, front to back, so hidden ground is rejected before it is shaded.
      let p = n++;
      while (p > 0 && visibleDistance[p - 1] > d) {
        visible[p] = visible[p - 1];
        visibleDistance[p] = visibleDistance[p - 1];
        p--;
      }
      visible[p] = s;
      visibleDistance[p] = d;
    }
    for (let k = 0; k < n; k++) this.#writeInstance(this.view, k, visible[k], originX, originZ);
    this.#finishBatch(this.view, n);
    this.stats.drawn = n;
    this.stats.selected = this.selectedCount;
  }

  /** Fill the shadow batch with the chunks that can cast into the Sun's shadow map. */
  updateShadowCasters(shadow, originX, originZ) {
    // Those that reach the near map come first, so each map draws a prefix of one instance list.
    this.nearCasters = this.#castersFor(shadow, shadow.near, null, 0, originX, originZ);
    this.farCasters = this.#castersFor(shadow, shadow.far, shadow.near, this.nearCasters, originX, originZ);
    this.#finishBatch(this.shadow, this.farCasters);
    this.stats.casters = this.farCasters;
  }

  #castersFor(shadow, cascade, exclude, n, originX, originZ) {
    const { pool } = this;
    for (let k = 0; k < this.selectedCount; k++) {
      const s = this.selected[k];
      const size = LEAF_SIZE * 2 ** pool.level[s];
      const x = pool.ix[s] * size, z = pool.iz[s] * size;
      if (!shadow.touches(cascade, x, z, size, pool.min[s], pool.max[s])) continue;
      if (exclude && shadow.touches(exclude, x, z, size, pool.min[s], pool.max[s])) continue;
      this.#writeInstance(this.shadow, n++, s, originX, originZ);
    }
    return n;
  }

  limitCasters(near) { this.shadow.geometry.instanceCount = near ? this.nearCasters : this.farCasters; }

  #writeInstance(batch, k, slot, originX, originZ) {
    const size = LEAF_SIZE * 2 ** this.pool.level[slot];
    const o = k * 4;
    batch.data[o] = this.pool.ix[slot] * size - originX;
    batch.data[o + 1] = this.pool.iz[slot] * size - originZ;
    batch.data[o + 2] = size;
    batch.data[o + 3] = slot;
  }

  #finishBatch(batch, count) {
    batch.geometry.instanceCount = count;
    batch.mesh.visible = count > 0;
    batch.attribute.needsUpdate = true;
  }

  handleContextRestored() {
    this.pool.restore();
  }

  dispose() {
    this.workers.forEach((w) => w.handle.terminate());
    this.view.geometry.dispose();
    this.shadow.geometry.dispose();
  }
}

/** Same split as the index buffer: triangles (a, c, d) and (a, d, b). */
function triangleHeight(a, b, c, d, u, v) {
  return v > u ? a + (c - a) * v + (d - c) * u : a + (b - a) * u + (d - b) * v;
}
