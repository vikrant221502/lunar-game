import {
  ClampToEdgeWrapping, DataTexture, Euler, GLSL3, LinearFilter, LinearMipmapLinearFilter, Matrix3, Matrix4, Mesh,
  PlaneGeometry, RawShaderMaterial, RedFormat, RepeatWrapping, UnsignedByteType, Vector3, WebGLRenderTarget,
} from 'three';
import { FullscreenPass } from '../core/FullscreenPass.js';
import { FULLSCREEN_VERT } from '../shaders/detailBake.js';
import { EARTH_BAKE_FRAG, EARTH_FRAG } from '../shaders/earth.js';
import { BILLBOARD_VERT } from '../shaders/sky.js';
import { LAND_HEIGHT, LAND_RLE, LAND_WIDTH } from './data/landMask.js';

/** The real Earth spans 1.9 degrees from the Moon. Doubled so it reads on a phone screen. */
export const EARTH_SCALE = 2;
const HALF_ANGLE = (0.95 * Math.PI / 180) * EARTH_SCALE;
const DISC_RADIUS = 0.82;                      // disc size within its quad, leaving room for the halo

function decodeLand() {
  const rle = Uint8Array.from(atob(LAND_RLE), (c) => c.charCodeAt(0));
  const mask = new Uint8Array(LAND_WIDTH * LAND_HEIGHT);
  let at = 0, value = 0;
  for (let i = 0; i < rle.length;) {
    let run = 0, shift = 0, byte;
    do { byte = rle[i++]; run |= (byte & 127) << shift; shift += 7; } while (byte & 128);
    // Stored north-up; textures are bottom-up.
    for (let k = 0; k < run; k++, at++) {
      if (value) mask[(LAND_HEIGHT - 1 - Math.floor(at / LAND_WIDTH)) * LAND_WIDTH + (at % LAND_WIDTH)] = 255;
    }
    value ^= 1;
  }
  return mask;
}

export class Earth {
  constructor(light, defines) {
    this.land = new DataTexture(decodeLand(), LAND_WIDTH, LAND_HEIGHT, RedFormat, UnsignedByteType);
    this.land.wrapS = RepeatWrapping;
    this.land.minFilter = LinearMipmapLinearFilter;
    this.land.magFilter = LinearFilter;
    this.land.generateMipmaps = true;
    this.land.needsUpdate = true;
    this.map = new WebGLRenderTarget(1024, 512, {
      type: UnsignedByteType, wrapS: RepeatWrapping, wrapT: ClampToEdgeWrapping, minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter, generateMipmaps: true, depthBuffer: false,
    });

    const dir = light.earthDirection;
    const right = new Vector3(-dir.z, 0, dir.x).normalize();
    if (right.dot(new Vector3().crossVectors(dir, new Vector3(0, 1, 0))) < 0) right.negate();
    const up = new Vector3().crossVectors(right, dir);
    // Disc axes -> geographic axes: tilt the pole, then turn the Atlantic and Africa to the viewer.
    const disc = new Matrix4().makeBasis(right, up, dir.clone().negate()).transpose();
    const turn = new Matrix4().makeRotationFromEuler(new Euler(0.18, 0.12, -0.41, 'YXZ'));
    this.uniforms = {
      uMap: { value: this.map.texture },
      uDir: { value: dir },
      uRight: { value: right },
      uUp: { value: up },
      uHalfSize: { value: Math.tan(HALF_ANGLE) / DISC_RADIUS },
      uDiscRadius: { value: DISC_RADIUS },
      uDiscPixels: { value: 40 },
      uSunDir: light.uniforms.uSunDir,
      uRadiance: { value: new Vector3(2.75, 2.8, 2.95) },
      uToGeo: { value: new Matrix3().setFromMatrix4(turn.multiply(disc)) },
    };
    this.mesh = new Mesh(new PlaneGeometry(2, 2), new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader: BILLBOARD_VERT, fragmentShader: EARTH_FRAG, uniforms: this.uniforms, defines,
      transparent: true, depthWrite: false,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 11;
  }

  bake(gl) {
    const pass = new FullscreenPass({
      vertexShader: FULLSCREEN_VERT, fragmentShader: EARTH_BAKE_FRAG, uniforms: { uLand: { value: this.land } },
    });
    pass.render(gl, this.map);
    gl.setRenderTarget(null);
    pass.dispose();
  }

  dispose() {
    this.land.dispose();
    this.map.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
