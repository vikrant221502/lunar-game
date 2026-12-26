import { DataTexture, FloatType, IcosahedronGeometry, NearestFilter, RGBAFormat } from 'three';

export const SHAPES = 8;

function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x9e3779b9) >>> 0;
    let t = Math.imul(s ^ (s >>> 16), 0x21f0aaad);
    t = Math.imul(t ^ (t >>> 15), 0x735a2d97);
    return ((t ^ (t >>> 15)) >>> 0) / 4294967296;
  };
}

/** Smooth 3D bumps from a few random plane waves: enough to break up a facet. */
function lumps(rand) {
  const waves = Array.from({ length: 14 }, (_, i) => {
    const f = 2.2 * 1.32 ** i, a = rand() * 6.283, y = rand() * 2 - 1, r = Math.sqrt(1 - y * y);
    return [Math.cos(a) * r * f, y * f, Math.sin(a) * r * f, rand() * 6.283, 0.052 / 1.25 ** i];
  });
  return (x, y, z) => {
    let s = 0;
    for (const [a, b, c, p, k] of waves) s += k * Math.sin(a * x + b * y + c * z + p);
    return s;
  };
}

/** A block broken out of bedrock: fracture planes cut into a sphere, corners worn by impacts. */
function radiusFunction(seed) {
  const rand = random(seed);
  const planes = [];
  const count = 8 + Math.floor(rand() * 6);
  for (let i = 0; i < count; i++) {
    const y = 1 - 2 * ((i + 0.5) / count), a = i * 2.39996 + rand() * 1.1, r = Math.sqrt(1 - y * y);
    const n = [Math.cos(a) * r + (rand() - 0.5) * 0.5, y + (rand() - 0.5) * 0.5, Math.sin(a) * r + (rand() - 0.5) * 0.5];
    const l = Math.hypot(...n);
    planes.push([n[0] / l, n[1] / l, n[2] / l, 0.60 + rand() * 0.32]);
  }
  const bump = lumps(rand), worn = 26 - rand() * 14;
  const sx = 0.86 + rand() * 0.28, sz = 0.86 + rand() * 0.28;
  return (x, y, z) => {
    let sum = Math.exp(-worn * 1.04);
    for (const [a, b, c, d] of planes) {
      const facing = a * x + b * y + c * z;
      if (facing > 0.05) sum += Math.exp(-worn * Math.min(3, d / facing));
    }
    const r = -Math.log(sum) / worn;           // smooth minimum of every cut
    return [r * sx, r * (1 + bump(x, y, z)), r * sz];
  };
}

/** Shared topology plus a texture holding every shape's vertices: any mix of shapes is one draw. */
export function boulderShapes(detail) {
  const source = new IcosahedronGeometry(1, detail);
  const p = source.attributes.position;
  const lookup = new Map(), dirs = [], index = new Uint16Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const d = [p.getX(i), p.getY(i), p.getZ(i)], key = d.map((v) => Math.round(v * 1e4)).join();
    if (!lookup.has(key)) { lookup.set(key, dirs.length); dirs.push(d); }
    index[i] = lookup.get(key);
  }
  source.dispose();
  const count = dirs.length;
  const data = new Float32Array(count * SHAPES * 2 * 4);
  for (let s = 0; s < SHAPES; s++) {
    const radius = radiusFunction(1009 + s * 7919);
    const at = data.subarray(count * 8 * s), normal = at.subarray(count * 4);
    dirs.forEach(([x, y, z], i) => {
      const [a, b, c] = radius(x, y, z);
      const r = Math.min(b, 1.1);
      at[i * 4] = x * r * (a / (b || 1)) ** 0.5;
      at[i * 4 + 1] = y * r;
      at[i * 4 + 2] = z * r * (c / (b || 1)) ** 0.5;
    });
    for (let t = 0; t < index.length; t += 3) {
      const [i, j, k] = [index[t] * 4, index[t + 1] * 4, index[t + 2] * 4];
      const ux = at[j] - at[i], uy = at[j + 1] - at[i + 1], uz = at[j + 2] - at[i + 2];
      const vx = at[k] - at[i], vy = at[k + 1] - at[i + 1], vz = at[k + 2] - at[i + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const o of [i, j, k]) { normal[o] += nx; normal[o + 1] += ny; normal[o + 2] += nz; }
    }
    for (let i = 0; i < count; i++) {
      const o = i * 4, l = Math.hypot(normal[o], normal[o + 1], normal[o + 2]) || 1;
      normal[o] /= l; normal[o + 1] /= l; normal[o + 2] /= l;
    }
  }
  const texture = new DataTexture(data, count, SHAPES * 2, RGBAFormat, FloatType);
  texture.minFilter = NearestFilter;
  texture.magFilter = NearestFilter;
  texture.needsUpdate = true;
  return { index, count, texture };
}
