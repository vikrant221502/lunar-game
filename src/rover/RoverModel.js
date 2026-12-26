import { DoubleSide, Euler, GLSL3, Matrix4, Mesh, RawShaderMaterial, Vector2, Vector3, Vector4 } from 'three';
import { OBJECT_FRAG, OBJECT_VERT } from '../shaders/object.js';
import { DEPTH_ONLY_FRAG } from '../shaders/regolith.js';
import { PART } from './Builder.js';
import { buildChassis } from './Chassis.js';
import { buildGear, PIVOT } from './RunningGear.js';
import { DIAL_GAP, markings } from './markings.js';
import { DASH, DEG, LAMP_TILT, LAMP_X, LAMP_Y, LAMP_Z, METERS, RADIUS, TILT, YOKE, clamp } from './layout.js';

/** All lights and signed attitude dials are derived from the same transforms as the visible model. */
export class RoverModel {
  constructor({ scene, shadow, uniforms, terrainUniforms, defines, anisotropy }) {
    this.labels = markings(anisotropy);
    this.joints = Array.from({ length: PART.COUNT }, () => new Matrix4());
    this.channels = {
      uJoints: { value: this.joints },
      uInside: { value: false }, uHeadlights: { value: 0 },
    };
    this.material = new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader: OBJECT_VERT, fragmentShader: OBJECT_FRAG,
      defines: { ...defines, ROVER: 1 }, side: DoubleSide,
      uniforms: { ...uniforms, ...this.channels, uDust: { value: 0.195 }, uLabels: { value: this.labels } },
    });
    this.caster = new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader: OBJECT_VERT, fragmentShader: DEPTH_ONLY_FRAG,
      defines: { SHADOW_CASTER: 1, ROVER: 1 }, side: DoubleSide, uniforms: this.channels,
      polygonOffset: true, polygonOffsetFactor: 1.4, polygonOffsetUnits: 4,
    });
    this.chassis = buildChassis();
    this.gear = buildGear();
    this.meshes = [];
    for (const g of [this.chassis, this.gear]) {
      const main = new Mesh(g, this.material), depth = new Mesh(g, this.caster);
      this.meshes.push(main, depth);
      main.renderOrder = -3;
      scene.add(main); shadow.scene.add(depth);
    }
    this.centre = new Vector2();
    this.patch = Array.from({ length: 4 }, () => new Vector4());
    this.tangent = Array.from({ length: 4 }, () => new Vector2());
    Object.assign(terrainUniforms, {
      uPatch: { value: this.patch }, uTangent: { value: this.tangent }, uRoverCentre: { value: this.centre },
    });
    this.frame = new Matrix4();
    this.level = new Matrix4();
    this.tmp = new Matrix4();
    this.euler = new Euler(0, 0, 0, 'YXZ');
    this.head = new Vector3(); this.beam = new Vector3();
    this.dash = new Matrix4().makeRotationX(TILT).setPosition(...DASH);
    this.dials = [0, 1].map(i => new Matrix4().makeTranslation(METERS[0] + DIAL_GAP * i, METERS[1], METERS[2]).premultiply(this.dash));
  }

  update(rover, origin, lamps, eye) {
    const { body: p, lights, occupied, camera } = rover;
    const x = p.x - origin.x, z = p.z - origin.z;
    this.centre.set(x, z);
    // Outside the local shadow field a parked machine still draws in the view frustum.
    const close = Math.abs(p.x - eye.x) < 86 && Math.abs(p.z - eye.z) < 86;
    this.chassis.setDrawRange(0, occupied ? this.chassis.index.count : this.chassis.userData.vacantCount);
    this.channels.uInside.value = occupied && camera.cockpit;
    this.channels.uHeadlights.value = lights ? 1 : 0;
    this.euler.set(p.pitch, p.yaw, p.roll);
    this.frame.makeRotationFromEuler(this.euler).setPosition(x, p.y, z);
    for (let k = 0; k < this.meshes.length; k++) {
      const m = this.meshes[k];
      m.matrixAutoUpdate = false;
      m.matrix.copy(this.frame);
      m.matrixWorldNeedsUpdate = true;
      m.visible = k % 2 === 0 || close;
    }
    // Keep the last pose for a distant, parked vehicle. Depth casters and lamps have no reach there.
    if (!close) { lamps.off(2); lamps.off(3); return; }
    this.#pose(p, origin);
    for (let k = 0; k < 2; k++) {
      if (!lights) { lamps.off(2 + k); continue; }
      const sign = 2 * k - 1;
      const beam = this.beam.set(0.068 * sign, Math.sin(LAMP_TILT), -Math.cos(LAMP_TILT)).transformDirection(this.frame);
      const head = this.head.set(sign * LAMP_X, LAMP_Y, LAMP_Z - 0.032).applyMatrix4(this.frame);
      lamps.spot(2 + k, head.x, head.y, head.z, beam.x, beam.y, beam.z, 0.941, 29, 85, 92, 99);
      lamps.glare(head.x, head.y, head.z, 0.45, 7.8, 8.5, 9.5, beam.x, beam.y, beam.z, 6);
    }
  }

  #pose(p, origin) {
    const j = this.joints, t = this.tmp;
    // The wheel sits vertically under its hard point. Undo the sprung roll and pitch to level
    // the hub, then apply its own steering, followed by spin on the wire wheel only.
    const level = this.level.makeRotationZ(-p.roll).multiply(t.makeRotationX(-p.pitch));
    for (let i = 0; i < 4; i++) {
      const w = p.wheels[i], side = Math.sign(w.sx);
      const guard = j[PART.GUARD + i];
      guard.makeTranslation(w.sx, 0, w.sz).multiply(level);
      guard.multiply(t.makeTranslation(0, RADIUS + w.stroke, 0)).multiply(t.makeRotationY(w.turn));
      j[PART.TYRE + i].copy(guard).multiply(t.makeRotationX(w.spin));
      const stroke = RADIUS + w.stroke, m = level.elements;
      const reach = Math.abs(w.sx) - PIVOT - 0.122;
      const dx = m[4] * stroke + side * reach;
      const dy = m[5] * stroke - RADIUS;
      const dz = m[6] * stroke;
      const link = j[PART.LINK + i].makeTranslation(side * PIVOT, RADIUS, w.sz);
      link.multiply(t.makeRotationY(-Math.atan2(dz * side, dx * side)));
      link.multiply(t.makeRotationZ(Math.atan2(dy * side, Math.hypot(dx, dz))));
      link.multiply(t.makeScale(Math.hypot(dx, dy, dz) / reach, 1, 1));
      // Match underWheels(): render-space XZ in .xy, tyre bottom in .z, contact strength in .w.
      this.patch[i].set(w.x - origin.x, w.z - origin.z, w.y - RADIUS,
        w.contact ? clamp(0.65 + 0.22 * w.load, 0, 1) : 0);
      this.tangent[i].set(-Math.sin(p.yaw + w.turn), -Math.cos(p.yaw + w.turn));
    }
    j[PART.SPEED].copy(this.dials[0]).multiply(t.makeRotationZ((130 - Math.min(20, p.speed * 3.6) * 13) * DEG));
    j[PART.HDG].copy(this.dials[1]).multiply(t.makeRotationZ(p.yaw));
    j[PART.HANDLE].makeTranslation(...YOKE).multiply(t.makeRotationZ(-p.steer * 0.27));
    j[PART.HANDLE].multiply(t.makeRotationX(-p.throttle * 0.18));
  }

  dispose() {
    for (const m of this.meshes) m.removeFromParent();
    this.chassis.dispose(); this.gear.dispose(); this.labels.dispose();
    this.material.dispose(); this.caster.dispose();
  }
}
