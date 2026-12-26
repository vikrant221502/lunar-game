import {
  CustomBlending, DstColorFactor, GLSL3, InstancedBufferGeometry, Mesh, PlaneGeometry, RawShaderMaterial, SrcColorFactor,
} from 'three';
import { PRINT_FRAG, PRINT_VERT } from '../shaders/decal.js';
import { InstanceRing } from './InstanceRing.js';
import { treadTexture } from './treadTexture.js';

/** Boot and wheel marks. The oldest is overwritten when the ring is full. One draw. */
export class Prints {
  constructor({ uniforms, defines, capacity, anisotropy }) {
    this.ring = new InstanceRing(capacity);
    this.texture = treadTexture(anisotropy);
    const quad = new PlaneGeometry(2, 2), g = new InstancedBufferGeometry();
    g.setAttribute('position', quad.attributes.position);
    g.setIndex(quad.index);
    g.setAttribute('aPlace', this.ring.attributes[0]);
    g.setAttribute('aTread', this.ring.attributes[1]);
    this.mesh = new Mesh(g, new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader: PRINT_VERT, fragmentShader: PRINT_FRAG, defines,
      uniforms: { ...uniforms, uTread: { value: this.texture } },
      transparent: true, blending: CustomBlending, blendSrc: DstColorFactor, blendDst: SrcColorFactor, depthWrite: false,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
  }

  /** World metres. kind: 0 left boot, 1 right boot, 2 wheel. */
  add(x, y, z, yaw, slopeX, slopeZ, kind, strength = 1) {
    this.ring.push(x, y, z, yaw, slopeX, slopeZ, kind, strength);
  }

  update(origin) {
    this.ring.follow(origin);
    this.ring.flush();
    this.mesh.geometry.instanceCount = this.ring.used;
    this.mesh.visible = this.ring.used > 0;
  }

  dispose() {
    this.texture.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
