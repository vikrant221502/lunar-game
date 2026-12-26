import { AdditiveBlending, GLSL3, Mesh, PlaneGeometry, RawShaderMaterial, Vector3 } from 'three';
import { BILLBOARD_VERT, SUN_FRAG } from '../shaders/sky.js';
import { Earth } from './Earth.js';
import { Starfield } from './Starfield.js';

export const SUN_ANGULAR_RADIUS = (0.533 / 2) * Math.PI / 180;
const QUAD_RADII = 14;

/** Stars, Earth and Sun: three draw calls, drawn after the ground so hidden sky costs nothing. */
export class Sky {
  constructor(scene, light, defines) {
    this.stars = new Starfield(defines);
    this.earth = new Earth(light, defines);
    const dir = light.sunDirection;
    const right = new Vector3().crossVectors(dir, new Vector3(0, 1, 0)).normalize();
    this.sun = new Mesh(new PlaneGeometry(2, 2), new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader: BILLBOARD_VERT, fragmentShader: SUN_FRAG, defines,
      uniforms: {
        uDir: { value: dir },
        uRight: { value: right },
        uUp: { value: new Vector3().crossVectors(right, dir) },
        uHalfSize: { value: Math.tan(SUN_ANGULAR_RADIUS) * QUAD_RADII },
        uDiscRadius: { value: 1 / QUAD_RADII },
        uDiscRadiance: { value: new Vector3(120, 116, 108) },
      },
      transparent: true, blending: AdditiveBlending, depthWrite: false,
    }));
    this.sun.frustumCulled = false;
    this.sun.renderOrder = 12;
    scene.add(this.stars.mesh, this.earth.mesh, this.sun);
  }

  bake(gl) { this.earth.bake(gl); }

  /** @param {number} pixelsPerRadian at the centre of the internal render target */
  update(pixelsPerRadian, pixelRatio) {
    this.stars.uniforms.uPixelScale.value = pixelRatio;
    this.earth.uniforms.uDiscPixels.value = this.earth.uniforms.uHalfSize.value * this.earth.uniforms.uDiscRadius.value * pixelsPerRadian;
  }

  dispose() {
    this.stars.dispose();
    this.earth.dispose();
    this.sun.geometry.dispose();
    this.sun.material.dispose();
  }
}
