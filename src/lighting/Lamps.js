import {
  AdditiveBlending, DynamicDrawUsage, GLSL3, InstancedBufferAttribute, InstancedBufferGeometry, Mesh,
  PlaneGeometry, RawShaderMaterial, Vector3, Vector4,
} from 'three';
import { MAX_LAMPS } from '../shaders/common/lamps.js';
import { GLARE_FRAG, GLARE_VERT } from '../shaders/glare.js';

const MAX_GLARES = 16;

/**
 * Every artificial light: uniforms that illuminate surfaces, plus one instanced draw of lens
 * glare. Glare is depth-tested at the lamp, so bloom appears only for sources really in view.
 */
export class Lamps {
  constructor(defines) {
    this.uniforms = {
      uLampPos: { value: Array.from({ length: MAX_LAMPS }, () => new Vector4(0, 0, 0, 0)) },
      uLampDir: { value: Array.from({ length: MAX_LAMPS }, () => new Vector4(0, -1, 0, 0.9)) },
      uLampColor: { value: Array.from({ length: MAX_LAMPS }, () => new Vector3()) },
    };
    this.count = 0;
    this.place = new Float32Array(MAX_GLARES * 4);
    this.tint = new Float32Array(MAX_GLARES * 4);
    this.aim = new Float32Array(MAX_GLARES * 4);
    const quad = new PlaneGeometry(2, 2);
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', quad.attributes.position);
    g.setIndex(quad.index);
    this.attributes = [['aPlace', this.place], ['aTint', this.tint], ['aAim', this.aim]].map(([name, data]) => {
      const attribute = new InstancedBufferAttribute(data, 4).setUsage(DynamicDrawUsage);
      g.setAttribute(name, attribute);
      return attribute;
    });
    this.mesh = new Mesh(g, new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader: GLARE_VERT, fragmentShader: GLARE_FRAG, defines, uniforms: {},
      transparent: true, blending: AdditiveBlending, depthWrite: false,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 14;
  }

  begin() { this.count = 0; }

  /** Light a cone. `slot` is fixed per fixture; intensity 0 switches it off. */
  spot(slot, x, y, z, dx, dy, dz, cosEdge, reach, r, g, b) {
    this.uniforms.uLampPos.value[slot].set(x, y, z, reach);
    this.uniforms.uLampDir.value[slot].set(dx, dy, dz, cosEdge);
    this.uniforms.uLampColor.value[slot].set(r, g, b);
  }

  off(slot) { this.uniforms.uLampPos.value[slot].w = 0; }

  /** A visible source this frame. `focus` 0 shines all round; higher values need a facing view. */
  glare(x, y, z, size, r, g, b, dx = 0, dy = 1, dz = 0, focus = 0) {
    if (this.count === MAX_GLARES) return;
    const o = this.count++ * 4;
    this.place[o] = x; this.place[o + 1] = y; this.place[o + 2] = z; this.place[o + 3] = size;
    this.tint[o] = r; this.tint[o + 1] = g; this.tint[o + 2] = b;
    this.aim[o] = dx; this.aim[o + 1] = dy; this.aim[o + 2] = dz; this.aim[o + 3] = focus;
  }

  end() {
    this.mesh.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    for (const attribute of this.attributes) attribute.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
