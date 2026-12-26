import {
  LinearFilter, LinearMipmapLinearFilter, NearestFilter, RepeatWrapping, UnsignedByteType, WebGLRenderTarget,
} from 'three';
import { FullscreenPass } from '../core/FullscreenPass.js';
import {
  DETAIL_HEIGHT_FRAG, DETAIL_RESOLVE_FRAG, FULLSCREEN_VERT, GROUND_SPAN, GROUND_TILE,
} from '../shaders/detailBake.js';

const SIZE = 1024;

/** The procedural relief maps for soil, rock and foil, synthesised on the GPU while the loader is up. */
export class DetailTextures {
  constructor(anisotropy) {
    const map = (size = SIZE) => new WebGLRenderTarget(size, size, {
      type: UnsignedByteType, wrapS: RepeatWrapping, wrapT: RepeatWrapping, magFilter: LinearFilter,
      minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy, depthBuffer: false,
    });
    this.groundTarget = map();
    this.fractalTarget = map();
    this.rockTarget = map(512);
    this.foilTarget = map(512);
  }

  get ground() { return this.groundTarget.texture; }
  get fractal() { return this.fractalTarget.texture; }
  get rock() { return this.rockTarget.texture; }
  get foil() { return this.foilTarget.texture; }

  /** Runs at start-up and again after a lost context. */
  bake(gl) {
    const scratch = (size) => new WebGLRenderTarget(size, size, {
      type: UnsignedByteType, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false,
    });
    const height = scratch(SIZE), small = scratch(512);
    // Height range (in texels) spanned by 0..1, so slopes come out as true rise over run.
    const ground = GROUND_SPAN / (GROUND_TILE / SIZE);
    const fractal = SIZE / 20;
    this.#bakeOne(gl, height, this.groundTarget, ground, { GROUND: 1 });
    this.#bakeOne(gl, height, this.fractalTarget, fractal, {});
    this.#bakeOne(gl, small, this.rockTarget, 512 * 0.14, { ROCK: 1 });
    this.#bakeOne(gl, small, this.foilTarget, 512 * 0.16, { FOIL: 1 });
    small.dispose();
    height.dispose();
  }

  #bakeOne(gl, height, target, heightToTexels, defines) {
    const synth = new FullscreenPass({ vertexShader: FULLSCREEN_VERT, fragmentShader: DETAIL_HEIGHT_FRAG, uniforms: {}, defines });
    const resolve = new FullscreenPass({
      vertexShader: FULLSCREEN_VERT, fragmentShader: DETAIL_RESOLVE_FRAG, defines: { DETAIL_SIZE: target.width },
      uniforms: { uHeight: { value: height.texture }, uHeightToTexels: { value: heightToTexels } },
    });
    synth.render(gl, height);
    resolve.render(gl, target);
    gl.setRenderTarget(null);
    synth.dispose();
    resolve.dispose();
  }

  dispose() {
    this.groundTarget.dispose();
    this.fractalTarget.dispose();
    this.rockTarget.dispose();
    this.foilTarget.dispose();
  }
}
