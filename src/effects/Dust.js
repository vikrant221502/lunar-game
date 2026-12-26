import { GLSL3, InstancedBufferGeometry, BufferAttribute, NormalBlending, Points, RawShaderMaterial } from 'three';
import { DUST_FRAG, DUST_VERT } from '../shaders/dust.js';
import { InstanceRing } from './InstanceRing.js';

const EPOCH = 1024;                            // seconds before birth times are rebased

/** A fixed pool of ballistic grains. Launch state is written once; the GPU flies the parabola. */
export class Dust {
  constructor({ uniforms, defines, capacity }) {
    this.ring = new InstanceRing(capacity);
    this.time = 1;
    this.lastLanding = 0;
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(3), 3));
    g.setAttribute('aStart', this.ring.attributes[0]);
    g.setAttribute('aThrow', this.ring.attributes[1]);
    this.uniforms = { ...uniforms, uTime: { value: 0 }, uPixels: { value: 300 } };
    this.mesh = new Points(g, new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader: DUST_VERT, fragmentShader: DUST_FRAG, defines, uniforms: this.uniforms,
      transparent: true, blending: NormalBlending, depthWrite: false,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 13;
  }

  /** Throw one clump. vy sets its height and, with lunar gravity, exactly when it lands. */
  throw(x, y, z, vx, vy, vz, size) {
    this.ring.push(x, y + 0.01, z, this.time, vx, vy, vz, size);
    this.lastLanding = Math.max(this.lastLanding, this.time + (2 * vy) / 1.62);
  }

  /** A fan of soil leaving (x, z) around direction (dx, dz). */
  burst(x, y, z, count, dx, dz, speed, lift, spread) {
    for (let i = 0; i < count; i++) {
      const a = (Math.random() - 0.5) * spread, c = Math.cos(a), s = Math.sin(a);
      const k = Math.random(), v = speed * (0.25 + 0.75 * k * k + 0.2 * Math.random());
      const ux = dx * c - dz * s, uz = dx * s + dz * c;
      this.throw(x + ux * 0.08 * Math.random(), y, z + uz * 0.08 * Math.random(),
        ux * v, lift * (0.2 + 0.8 * Math.random() * Math.random()), uz * v, 0.010 + 0.028 * Math.random() * Math.random());
    }
  }

  update(dt, origin, pixelsPerRadian) {
    this.time += dt;
    if (this.time > EPOCH) {
      for (let i = 0; i < this.ring.capacity; i++) this.ring.a[i * 4 + 3] -= EPOCH;
      this.time -= EPOCH;
      this.lastLanding -= EPOCH;
      this.ring.dirty = this.ring.capacity;
    }
    this.ring.follow(origin);
    this.ring.flush();
    this.uniforms.uTime.value = this.time;
    this.uniforms.uPixels.value = pixelsPerRadian;
    this.mesh.geometry.instanceCount = this.ring.used;
    this.mesh.visible = this.time < this.lastLanding;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
