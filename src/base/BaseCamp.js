import { BoxGeometry, CylinderGeometry, DoubleSide, GLSL3, LatheGeometry, Matrix4, Mesh, RawShaderMaterial, SphereGeometry, Vector2, Vector3 } from 'three';
import { DEPTH_ONLY_FRAG } from '../shaders/regolith.js';
import { OBJECT_FRAG, OBJECT_VERT } from '../shaders/object.js';
import { GeometryBuilder } from './GeometryBuilder.js';
import { BEACON, BODY_RADIUS, LEG_REACH, buildLander } from './Lander.js';
import { CABLE, DARK_PAINT, GOLD_FILM, LAMP_LENS, PAINT, SILVER_FILM, SKIN, STEEL } from './materials.js';

const FACING = 2.45;                           // the ladder looks along this yaw
const BEACON_PERIOD = 1.6;
const BEACON_FLASH = 0.14;
const SWEPT = 17;

/** Lander, erectable dish, floodlights and cabling: one mesh, one draw. */
export class BaseCamp {
  /**
   * @param {{terrain: object, light: object, uniforms: object, defines: object, near: {x:number, z:number}}} options
   */
  constructor({ terrain, light, uniforms, defines, near }) {
    this.terrain = terrain;
    const site = this.#survey(near, light.sunTan);
    this.x = site.x;
    this.z = site.z;
    this.y = site.y;
    this.radius = 14;
    this.time = 0;
    this.solids = [];
    this.floods = [];
    /** Lets the soil know where the exhaust reached. */
    this.uniforms = { uCamp: { value: new Vector3(0, 0, SWEPT) } };

    const b = new GeometryBuilder();
    this.#lander(b);
    this.#dish(b, light.earthDirection);
    this.#floodlight(b, -9.2, 4.6);
    this.#floodlight(b, -7.4, -7.2);
    this.geometry = b.build();
    this.mesh = new Mesh(this.geometry, new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader: OBJECT_VERT, fragmentShader: OBJECT_FRAG, defines,
      uniforms: { ...uniforms, uDust: { value: 0.22 } }, side: DoubleSide,
    }));
    this.casterMaterial = new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader: OBJECT_VERT, fragmentShader: DEPTH_ONLY_FRAG,
      defines: { SHADOW_CASTER: 1 }, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 4,
    });
    this.caster = new Mesh(this.geometry, this.casterMaterial);
    this.caster.frustumCulled = false;
  }

  ground(dx, dz) { return this.terrain.evaluate(this.x + dx, this.z + dz) - this.y; }

  /** Pick the flattest sunlit ground close to the planned spot, as the crews did. */
  #survey(near, sunTan) {
    const h = (x, z) => this.terrain.evaluate(x, z);
    let best = null, bestCost = Infinity;
    for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) {
      const x = near.x + i * 2, z = near.z + j * 2;
      let low = Infinity, high = -Infinity, sum = 0;
      for (let k = 0; k < 9; k++) {
        const a = (k / 8) * Math.PI * 2, r = k === 8 ? 0 : LEG_REACH;
        const y = h(x + Math.cos(a) * r, z + Math.sin(a) * r);
        low = Math.min(low, y);
        high = Math.max(high, y);
        sum += y / 9;
      }
      const cost = high - low + 0.004 * Math.hypot(i, j);
      if (cost >= bestCost) continue;
      let sunlit = true;
      for (let d = 8; d < 600 && sunlit; d *= 1.35) sunlit = h(x + d, z) - sum < d * sunTan;
      if (!sunlit) continue;
      bestCost = cost;
      best = { x, z, y: sum };
    }
    return best ?? { x: near.x, z: near.z, y: h(near.x, near.z) };
  }

  #lander(b) {
    const s = Math.sin(FACING), c = Math.cos(FACING);
    const pads = [];
    for (let i = 0; i < 4; i++) {
      const a = FACING + (i * Math.PI) / 2, dx = -Math.sin(a) * LEG_REACH, dz = -Math.cos(a) * LEG_REACH;
      const y = this.ground(dx, dz);
      pads.push(y);
      this.#solid(dx, dz, 0.46, y - 0.2, y + 0.09);
      // The struts climb inwards; short pillars follow them.
      for (const [r, y0, y1] of [[3.72, 0.1, 1.2], [3.35, 0.7, 2.0]]) this.#solid(-Math.sin(a) * r, -Math.cos(a) * r, 0.14, y0, y1);
    }
    b.group({ turn: [0, FACING, 0] }, () => buildLander(b, pads));
    this.#solid(0, 0, BODY_RADIUS, 0.4, 6);
    this.beacon = [c * BEACON[0] + s * BEACON[2], BEACON[1], c * BEACON[2] - s * BEACON[0]];
  }

  /** Umbrella-rib S-band antenna on a tripod, boresighted on Earth, wired to the lander. */
  #dish(b, earth) {
    const x = 2.6, z = 8.2, y = this.ground(x, z), hub = y + 1.75;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.4, fx = x + Math.cos(a) * 1.05, fz = z + Math.sin(a) * 1.05, fy = this.ground(fx, fz);
      b.rod([fx, fy, fz], [x, hub, z], 0.02, STEEL, { sides: 8 });
      b.rod([fx * 0.55 + x * 0.45, fy * 0.55 + hub * 0.45, fz * 0.55 + z * 0.45], [x, y + 0.9, z], 0.011, STEEL, { sides: 6 });
      b.add(new CylinderGeometry(0.10, 0.11, 0.02, 16), GOLD_FILM, { at: [fx, fy + 0.01, fz] });
    }
    b.rod([x, y + 0.8, z], [x, hub + 0.1, z], 0.04, SKIN);
    b.add(new BoxGeometry(0.2, 0.24, 0.2), PAINT, { at: [x, hub, z] });
    const yaw = Math.atan2(-earth.x, -earth.z), pitch = Math.asin(earth.y);
    b.group({ at: [x, hub + 0.25, z], turn: [0, yaw, 0] }, () => b.group({ turn: [pitch, 0, 0] }, () => {
      const profile = [];
      for (let i = 0; i <= 10; i++) { const r = 0.06 + 1.24 * (i / 10); profile.push(new Vector2(r, r * r * 0.27)); }
      const bowl = new LatheGeometry(profile, 30);
      bowl.rotateX(-Math.PI / 2);
      b.add(bowl, { ...GOLD_FILM, rough: 0.42, crumple: 0.16 }, { at: [0, 0, -0.1] });
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2, rib = [];
        for (let k = 0; k <= 5; k++) { const r = 0.06 + 1.24 * (k / 5); rib.push([Math.cos(a) * r, Math.sin(a) * r, -0.082 - r * r * 0.27]); }
        b.path(rib, 0.011, SKIN, 5);
      }
      b.rod([0, 0, 0.1], [0, 0, -0.78], 0.02, SKIN);
      b.add(new CylinderGeometry(0.075, 0.05, 0.16, 16), PAINT, { at: [0, 0, -0.78], turn: [Math.PI / 2, 0, 0] });
    }));
    this.#solid(x, z, 0.75, y - 0.2, y + 3);
    this.#cable(b, [x, z], [0.7, 1.9]);
  }

  #floodlight(b, x, z) {
    const y = this.ground(x, z), head = [x, y + 2.35, z];
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + x, fx = x + Math.cos(a) * 0.62, fz = z + Math.sin(a) * 0.62;
      b.rod([fx, this.ground(fx, fz), fz], [x, y + 0.95, z], 0.016, DARK_PAINT, { sides: 8 });
    }
    b.rod([x, y + 0.75, z], head, 0.022, STEEL, { end: 0.016 });
    // Aimed at the lander's shaded flank.
    const to = new Vector3(-1.2 - head[0], 1.0 - head[1], -head[2] * 0.25).normalize();
    const yaw = Math.atan2(-to.x, -to.z), pitch = Math.asin(to.y);
    const lens = [];
    b.group({ at: head, turn: [0, yaw, 0] }, () => {
      b.rod([-0.36, 0, 0], [0.36, 0, 0], 0.018, STEEL);
      b.group({ turn: [pitch, 0, 0] }, () => {
        for (const s of [-1, 1]) {
          b.add(new CylinderGeometry(0.13, 0.085, 0.16, 22), DARK_PAINT, { at: [s * 0.22, 0, 0.02], turn: [-Math.PI / 2, 0, 0] });
          b.add(new CylinderGeometry(0.142, 0.142, 0.03, 22, 1, true), STEEL, { at: [s * 0.22, 0, -0.065], turn: [-Math.PI / 2, 0, 0] });
          b.add(new CylinderGeometry(0.118, 0.118, 0.012, 22), LAMP_LENS, { at: [s * 0.22, 0, -0.066], turn: [-Math.PI / 2, 0, 0] });
          for (let k = 0; k < 4; k++) b.add(new BoxGeometry(0.17, 0.10, 0.006), DARK_PAINT, { at: [s * 0.22, 0, 0.10 + k * 0.02] });
          const cy = Math.cos(yaw), sy = Math.sin(yaw);
          lens.push([head[0] + cy * s * 0.22 + to.x * 0.09, head[1] + to.y * 0.09, head[2] - sy * s * 0.22 + to.z * 0.09]);
        }
      });
    });
    b.add(new BoxGeometry(0.34, 0.22, 0.24), SILVER_FILM, { at: [x + 0.5, this.ground(x + 0.5, z + 0.3) + 0.11, z + 0.3], turn: [0, x, 0] });
    this.#cable(b, [x + 0.5, z + 0.3], [-1.5, z > 0 ? 1.2 : -1.2]);
    this.#solid(x, z, 0.4, y - 0.2, y + 2.6);
    this.floods.push({ head, to, lens });
  }

  /** Lies where it fell: follows the ground with a lazy snake. */
  #cable(b, [ax, az], [bx, bz]) {
    const length = Math.hypot(bx - ax, bz - az), n = Math.ceil(length / 0.3), points = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, w = Math.sin(t * Math.PI) * (0.45 * Math.sin(t * 9 + ax) + 0.2 * Math.sin(t * 23 + az));
      const x = ax + (bx - ax) * t + ((az - bz) / length) * w, z = az + (bz - az) * t + ((bx - ax) / length) * w;
      points.push([x, this.ground(x, z) + 0.01, z]);
    }
    b.path(points, 0.012, CABLE, 5);
  }

  #solid(dx, dz, r, low, high) {
    this.solids.push({ x: this.x + dx, z: this.z + dz, r, low: this.y + low, high: this.y + high });
  }

  /** Place in render space, run the beacon and register lights for this frame. */
  update(dt, origin, lamps) {
    this.time += dt;
    const ox = this.x - origin.x, oz = this.z - origin.z, y = this.y;
    this.mesh.position.set(ox, y, oz);
    this.uniforms.uCamp.value.set(ox, oz, SWEPT);
    for (let i = 0; i < this.floods.length; i++) {
      const { head, to, lens } = this.floods[i];
      lamps.spot(i, ox + head[0], y + head[1], oz + head[2], to.x, to.y, to.z, 0.80, 30, 13, 12, 10.2);
      for (let k = 0; k < lens.length; k++) {
        const l = lens[k];
        lamps.glare(ox + l[0], y + l[1], oz + l[2], 0.5, 7, 6.5, 5.6, to.x, to.y, to.z, 5);
      }
    }
    const phase = this.time % BEACON_PERIOD;
    if (phase < BEACON_FLASH) {
      const p = 9 * (1 - phase / BEACON_FLASH), l = this.beacon;
      lamps.glare(ox + l[0], y + l[1], oz + l[2], 0.55, p, p * 0.10, p * 0.05);
    }
  }

  dispose() {
    this.geometry.dispose();
    this.mesh.material.dispose();
    this.casterMaterial.dispose();
  }
}
