import {
  BufferAttribute, DynamicDrawUsage, GLSL3, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry,
  RawShaderMaterial, Sphere, Vector3, CustomBlending, DstColorFactor, SrcColorFactor,
} from 'three';
import { BOULDER_FRAG, BOULDER_VERT } from '../shaders/boulder.js';
import { ROCK_SHADOW_FRAG, ROCK_SHADOW_VERT } from '../shaders/decal.js';
import { DEPTH_ONLY_FRAG } from '../shaders/regolith.js';
import { SHAPES, boulderShapes } from './boulderShapes.js';

/** Size classes: smallest and largest radius, lattice cell, cells kept each way, chance per cell. */
const CLASSES = [
  { r0: 0.10, r1: 0.32, cell: 4.5, reach: 8, chance: 0.34, seed: 0x1b873593 },
  { r0: 0.32, r1: 0.90, cell: 13, reach: 10, chance: 0.26, seed: 0x7ed558cc },
  { r0: 0.90, r1: 2.60, cell: 48, reach: 9, chance: 0.20, seed: 0x35fd46a1 },
];
const MAX_NEAR = 96;                           // instances per batch
const MAX_FAR = 420;
const MAX_CASTERS = 160;
const NEAR_SIZE = 0.045;                       // radius over distance that earns the fine mesh
const CASTER_RANGE = 34;
const BUDGET = 3;                              // rocks placed per frame once playing
const SINK = 0.42;                             // of the rock's height below its centre

function hash(ix, iz, seed) {
  let h = Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iz, 0x165667b1) ^ seed;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Rows of two vec4 instance attributes over shared geometry. */
class Batch {
  constructor(index, vertices, capacity, names, material) {
    const g = new InstancedBufferGeometry();
    if (index) {
      g.setIndex(new BufferAttribute(index, 1));
      const ids = new Float32Array(vertices);
      for (let i = 0; i < vertices; i++) ids[i] = i;
      g.setAttribute('aVertex', new BufferAttribute(ids, 1));
    }
    this.capacity = capacity;
    this.a = new Float32Array(capacity * 4);
    this.b = new Float32Array(capacity * 4);
    this.attributes = [this.a, this.b].map((data, i) => {
      const attribute = new InstancedBufferAttribute(data, 4).setUsage(DynamicDrawUsage);
      g.setAttribute(names[i], attribute);
      return attribute;
    });
    this.geometry = g;
    this.mesh = new Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.count = 0;
  }

  push(a, b, c, d, e, f, g, h) {
    if (this.count === this.capacity) return;
    const o = this.count++ * 4;
    this.a[o] = a; this.a[o + 1] = b; this.a[o + 2] = c; this.a[o + 3] = d;
    this.b[o] = e; this.b[o + 1] = f; this.b[o + 2] = g; this.b[o + 3] = h;
  }

  finish() {
    this.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    for (const attribute of this.attributes) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, this.count * 4);
      attribute.needsUpdate = true;
    }
  }
}

/**
 * Blocks thrown out by impacts, in a window that follows the player. Every rock is a pure
 * function of its lattice cell, so the field is the same whenever it is revisited.
 */
export class Boulders {
  /**
   * @param {{terrain: object, sunTan: number, uniforms: object, shadowUniforms: object, defines: object, clearings: {x:number, z:number, r:number}[]}} options
   */
  constructor({ terrain, sunTan, uniforms, decalUniforms, defines, clearings }) {
    this.terrain = terrain;
    this.sunTan = sunTan;
    this.clearings = clearings;
    this.enabled = true;
    const fine = boulderShapes(7), coarse = boulderShapes(3);
    this.textures = [fine.texture, coarse.texture];
    const names = ['aPlace', 'aPose'];
    const material = (shapes) => new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader: BOULDER_VERT, fragmentShader: BOULDER_FRAG, defines,
      uniforms: { ...uniforms, uShapes: { value: shapes.texture } },
    });
    const caster = (shapes) => new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader: BOULDER_VERT, fragmentShader: DEPTH_ONLY_FRAG, defines: { SHADOW_CASTER: 1 },
      uniforms: { uShapes: { value: shapes.texture } }, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 6,
    });
    this.near = new Batch(fine.index, fine.count, MAX_NEAR, names, material(fine));
    this.far = new Batch(coarse.index, coarse.count, MAX_FAR, names, material(coarse));
    this.nearCasters = new Batch(fine.index, fine.count, MAX_CASTERS, names, caster(fine));
    this.farCasters = new Batch(coarse.index, coarse.count, MAX_CASTERS, names, caster(coarse));
    this.shadows = new Batch(null, 0, MAX_FAR, ['aPlace', 'aCast'], new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader: ROCK_SHADOW_VERT, fragmentShader: ROCK_SHADOW_FRAG, defines, uniforms: decalUniforms,
      transparent: true, blending: CustomBlending, blendSrc: DstColorFactor, blendDst: SrcColorFactor, depthWrite: false,
    }));
    const quad = new PlaneGeometry(2, 2);
    this.shadows.geometry.setAttribute('position', quad.attributes.position);
    this.shadows.geometry.setIndex(quad.index);
    this.shadows.mesh.renderOrder = 2;
    this.near.mesh.renderOrder = -2;           // before the ground: they hide some of it
    this.far.mesh.renderOrder = -1;

    let total = 0;
    this.classes = CLASSES.map((c) => {
      const side = 2 * c.reach + 1;
      const entry = { ...c, side, first: total, cx: NaN, cz: NaN, pending: true };
      total += side * side;
      return entry;
    });
    this.cellX = new Int32Array(total).fill(0x7fffffff);
    this.cellZ = new Int32Array(total);
    this.alive = new Uint8Array(total);
    this.x = new Float64Array(total);
    this.z = new Float64Array(total);
    this.y = new Float64Array(total);
    this.r = new Float32Array(total);
    this.yaw = new Float32Array(total);
    this.squash = new Float32Array(total);
    this.shape = new Uint8Array(total);
    this.shade = new Float32Array(total);      // shadow surface above the rock's centre, metres
    this.slopeA = new Float32Array(total);
    this.slopeB = new Float32Array(total);
    this.total = total;
    /** Slots within reach of the astronaut, refreshed every frame. */
    this.close = new Uint16Array(MAX_CASTERS);
    this.closeCount = 0;
    this.sphere = new Sphere(new Vector3(), 1);
  }

  get settled() { return this.classes.every((c) => !c.pending); }

  /** Place missing rocks around (x, z), nearest classes first. */
  stream(x, z, budget = BUDGET) {
    for (const c of this.classes) {
      const cx = Math.floor(x / c.cell), cz = Math.floor(z / c.cell);
      if (cx === c.cx && cz === c.cz && !c.pending) continue;
      c.cx = cx;
      c.cz = cz;
      c.pending = false;
      for (let j = -c.reach; j <= c.reach; j++) for (let i = -c.reach; i <= c.reach; i++) {
        const ix = cx + i, iz = cz + j;
        const s = c.first + (((iz % c.side) + c.side) % c.side) * c.side + (((ix % c.side) + c.side) % c.side);
        if (this.cellX[s] === ix && this.cellZ[s] === iz) continue;
        if (budget <= 0) { c.pending = true; this.alive[s] = 0; this.cellX[s] = 0x7fffffff; continue; }
        if (this.#place(c, s, ix, iz)) budget--;
      }
    }
  }

  /** @returns whether the terrain had to be sampled */
  #place(c, s, ix, iz) {
    this.cellX[s] = ix;
    this.cellZ[s] = iz;
    this.alive[s] = 0;
    const a = hash(ix, iz, c.seed), pick = (a & 1023) / 1024;
    if (pick > c.chance * 2.6) return false;
    const b = hash(ix, iz, c.seed ^ 0x5bd1e995), d = hash(ix, iz, c.seed ^ 0x3c6ef372);
    const x = (ix + (b & 0xffff) / 65535) * c.cell, z = (iz + (b >>> 16) / 65535) * c.cell;
    const u = ((a >>> 10) & 1023) / 1023;
    const r = c.r0 * (c.r1 / c.r0) ** (u * u);
    for (const hole of this.clearings) if ((x - hole.x) ** 2 + (z - hole.z) ** 2 < (hole.r + r) ** 2) return false;
    const t = this.terrain;
    // Blocks belong to young craters, whose fresh ejecta is bright. Old plains keep only a few.
    const youth = Math.min(1, Math.max(0, (t.albedoAt(x, z) - 1.03) * 9));
    if (pick > c.chance * (0.7 + 1.9 * youth)) return true;
    const ground = t.evaluate(x, z), squash = 0.62 + 0.36 * ((d & 255) / 255);
    this.alive[s] = 1;
    this.x[s] = x;
    this.z[s] = z;
    this.r[s] = r;
    this.squash[s] = squash;
    this.yaw[s] = ((d >>> 8) & 1023) / 1023 * 6.2832;
    this.shape[s] = (d >>> 18) % SHAPES;
    this.slopeA[s] = (t.evaluate(x - 2 * r, z) - ground) / (2 * r);
    this.slopeB[s] = (t.evaluate(x, z + r) - t.evaluate(x, z - r)) / (2 * r);
    // Bedded deeper on a slope, so the downhill edge does not float.
    const tilt = Math.min(0.6, Math.hypot(this.slopeA[s], this.slopeB[s]));
    this.y[s] = ground + r * (squash * SINK - 0.55 * tilt);
    let shade = -10;                           // height of the terrain's own shadow here
    for (let q = Math.max(1, r * 1.5); q < 900; q *= 1.6) shade = Math.max(shade, t.evaluate(x + q, z) - q * this.sunTan - this.y[s]);
    this.shade[s] = shade;
    return true;
  }

  /** Sort visible rocks into batches for this frame. */
  update(eye, origin, frustum) {
    const { near, far, nearCasters, farCasters, shadows } = this;
    near.count = far.count = nearCasters.count = farCasters.count = shadows.count = 0;
    this.closeCount = 0;
    // Largest first: if a list ever fills, it is pebbles that miss out.
    for (let k = this.classes.length - 1; k >= 0; k--) {
      const c = this.classes[k], edge = c.reach * c.cell;
      for (let s = c.first, end = c.first + c.side * c.side; s < end && this.enabled; s++) {
        if (this.alive[s] === 0) continue;
        const dx = this.x[s] - eye.x, dz = this.z[s] - eye.z, d = Math.sqrt(dx * dx + dz * dz);
        const grown = Math.min(1, (edge - d) / (edge * 0.12));   // rises out of the soil at the rim
        if (grown <= 0) continue;
        const r = this.r[s] * grown, squash = this.squash[s];
        const x = this.x[s] - origin.x, z = this.z[s] - origin.z, y = this.y[s];
        const fine = r / Math.max(d, 0.1) > NEAR_SIZE;
        if (d < CASTER_RANGE && this.closeCount < MAX_CASTERS) {
          this.close[this.closeCount++] = s;
          (fine ? nearCasters : farCasters).push(x, y, z, r, this.yaw[s], squash, this.shape[s], 0);
        }
        this.sphere.center.set(x, y - (d * d) / 3474800, z);
        this.sphere.radius = r * 1.15;
        if (frustum.intersectsSphere(this.sphere)) {
          (fine && near.count < MAX_NEAR ? near : far).push(x, y, z, r, this.yaw[s], squash, this.shape[s], this.shade[s]);
        }
        const height = r * squash * (0.8 + SINK), tan = this.sunTan + this.slopeA[s];
        const cast = Math.min(r * 9, height / Math.max(0.05, tan)) + r * 0.3;
        this.sphere.center.x -= cast * 0.5;
        this.sphere.radius = cast * 0.5 + r * 1.5;
        if (frustum.intersectsSphere(this.sphere)) {
          shadows.push(x, y - r * squash * SINK, z, r * 0.86, cast, this.slopeA[s], this.slopeB[s], this.shade[s] < -r * 0.3 ? 1 : 0);
        }
      }
    }
    near.finish(); far.finish(); nearCasters.finish(); farCasters.finish(); shadows.finish();
  }

  /** Height of rock under (x, z), or -Infinity. Rocks are domes to a boot. */
  topAt(s, x, z, margin) {
    const r = this.r[s] * 0.84;
    const d = Math.max(0, Math.hypot(x - this.x[s], z - this.z[s]) - margin) / r;
    return d >= 1 ? -Infinity : this.y[s] + this.r[s] * this.squash[s] * 0.8 * Math.sqrt(1 - d * d);
  }

  dispose() {
    for (const t of this.textures) t.dispose();
    for (const batch of [this.near, this.far, this.nearCasters, this.farCasters, this.shadows]) {
      batch.geometry.dispose();
      batch.mesh.material.dispose();
    }
  }
}
