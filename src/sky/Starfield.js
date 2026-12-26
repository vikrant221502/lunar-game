import { AdditiveBlending, BufferAttribute, BufferGeometry, Euler, GLSL3, Points, RawShaderMaterial, Vector3 } from 'three';
import { STAR_COUNT, STAR_DATA } from './data/starCatalog.js';
import { STARS_FRAG, STARS_VERT } from '../shaders/sky.js';

/** Orientation of the celestial sphere over this landing site. */
const SITE = new Euler(0.62, 1.1, -0.38);

/** Rough black-body tint from a B-V colour index. */
function starColor(bv, out) {
  const t = Math.min(1, Math.max(0, (bv + 0.3) / 2));
  out.set(0.72 + 0.42 * Math.min(1, t * 2), 0.82 + 0.1 * Math.sin(t * 3.1), 1.12 - 0.62 * t);
}

/** All 5,044 naked-eye stars at their catalogue positions, magnitudes and colours. One draw call. */
export class Starfield {
  constructor(defines) {
    const bytes = Uint8Array.from(atob(STAR_DATA), (c) => c.charCodeAt(0));
    const view = new DataView(bytes.buffer);
    const position = new Float32Array(STAR_COUNT * 3);
    const look = new Float32Array(STAR_COUNT * 4);
    const v = new Vector3(), c = new Vector3();
    for (let i = 0; i < STAR_COUNT; i++) {
      const ra = (view.getUint16(i * 6, true) / 65535) * Math.PI * 2;
      const dec = (view.getUint16(i * 6 + 2, true) / 65535) * Math.PI - Math.PI / 2;
      const magnitude = bytes[i * 6 + 4] / 25 - 2;
      starColor(bytes[i * 6 + 5] / 80 - 0.5, c);
      v.set(Math.cos(dec) * Math.cos(ra), Math.sin(dec), -Math.cos(dec) * Math.sin(ra)).applyEuler(SITE);
      v.toArray(position, i * 3);
      c.toArray(look, i * 4);
      // Compressed from the true 2.512^-m so the faint end survives an 8-bit display.
      look[i * 4 + 3] = 0.115 * 1.9 ** -(magnitude - 1);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.setAttribute('aLook', new BufferAttribute(look, 4));
    this.uniforms = { uPixelScale: { value: 1 } };
    this.mesh = new Points(geometry, new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader: STARS_VERT, fragmentShader: STARS_FRAG, uniforms: this.uniforms, defines,
      transparent: true, blending: AdditiveBlending, depthWrite: false,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
