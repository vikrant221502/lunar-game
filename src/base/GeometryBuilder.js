import { BufferAttribute, BufferGeometry, CylinderGeometry, Euler, Matrix3, Matrix4, Quaternion, Vector3 } from 'three';

const UP = new Vector3(0, 1, 0);

/** Merges primitives into one mesh, baking each part's material into its vertices. */
export class GeometryBuilder {
  constructor() {
    this.position = [];
    this.normal = [];
    this.base = [];
    this.surface = [];
    this.index = [];
    this.stack = [new Matrix4()];
  }

  /** Everything added inside `build` is placed relative to this frame. */
  group({ at = [0, 0, 0], turn = [0, 0, 0], scale = 1 }, build) {
    const m = new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(scale, scale, scale));
    this.stack.push(m.premultiply(this.stack.at(-1)));
    build();
    this.stack.pop();
  }

  /**
   * @param {BufferGeometry} geometry
   * @param {{color:number[], rough:number, metal?:number, crumple?:number, glow?:number, open?:number}} material
   */
  add(geometry, material, { at = [0, 0, 0], turn = [0, 0, 0], scale = [1, 1, 1], flat = false } = {}) {
    const g = flat && geometry.index ? geometry.toNonIndexed() : geometry;
    if (flat) g.computeVertexNormals();
    const m = new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(...scale));
    m.premultiply(this.stack.at(-1));
    const nm = new Matrix3().getNormalMatrix(m);
    const p = g.attributes.position, n = g.attributes.normal, v = new Vector3(), first = this.position.length / 3;
    const { color, rough, metal = 0, crumple = 0, glow = 0, open = 1 } = material;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      this.position.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
      this.normal.push(v.x, v.y, v.z);
      this.base.push(...color.map((c) => Math.round(Math.sqrt(c) * 255)), Math.round(rough * 255));
      this.surface.push(Math.round(metal * 255), Math.round(crumple * 255), Math.round(glow * 255), Math.round(open * 255));
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.index.push(first + g.index.getX(i));
    else for (let i = 0; i < p.count; i++) this.index.push(first + i);
    geometry.dispose();
    return this;
  }

  /** A strut from a to b. */
  rod(a, b, radius, material, { end = radius, sides = 10, caps = true } = {}) {
    const from = new Vector3(...a), to = new Vector3(...b), axis = to.clone().sub(from), length = axis.length();
    const g = new CylinderGeometry(end, radius, length, sides, 1, !caps);
    g.applyQuaternion(new Quaternion().setFromUnitVectors(UP, axis.normalize()));
    const mid = from.add(to).multiplyScalar(0.5);
    return this.add(g, material, { at: mid.toArray() });
  }

  /** A run of rods through points: cables, rails and hoops. */
  path(points, radius, material, sides = 6) {
    for (let i = 1; i < points.length; i++) this.rod(points[i - 1], points[i], radius, material, { sides, caps: false });
    return this;
  }

  build() {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.position), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.normal), 3));
    g.setAttribute('aBase', new BufferAttribute(new Uint8Array(this.base), 4, true));
    g.setAttribute('aSurface', new BufferAttribute(new Uint8Array(this.surface), 4, true));
    g.setIndex(new BufferAttribute(this.position.length / 3 > 65535 ? new Uint32Array(this.index) : new Uint16Array(this.index), 1));
    g.computeBoundingSphere();
    return g;
  }
}
