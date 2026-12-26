import { NearestFilter, UnsignedByteType, Vector2, Vector4, WebGLRenderTarget } from 'three';
import { FullscreenPass } from '../core/FullscreenPass.js';
import { FULLSCREEN_VERT } from '../shaders/detailBake.js';
import { METER_FRAG } from '../shaders/post.js';

/** A 1x1 light meter that lives entirely on the GPU: no read-back, no pipeline stall. */
export class AutoExposure {
  constructor(defines) {
    const cell = () => new WebGLRenderTarget(1, 1, {
      type: UnsignedByteType, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false,
    });
    this.front = cell();
    this.back = cell();
    this.pass = new FullscreenPass({
      vertexShader: FULLSCREEN_VERT, fragmentShader: METER_FRAG, defines,
      uniforms: {
        uScene: { value: null },
        uPrevious: { value: null },
        uUvScale: { value: new Vector2(1, 1) },
        uSunScreen: { value: new Vector4() },
        uAspect: { value: 1 },
        uDt: { value: 0 },
        uKey: { value: 0.27 },
        uHighlight: { value: 0.62 },
        uEvLimits: { value: new Vector2(-1.2, 3.1) },
        uSunThreshold: { value: 8 },
      },
    });
    this.instant = true;
  }

  get texture() { return this.front.texture; }

  /** Jump straight to the right exposure on the next frame. */
  reset() { this.instant = true; }

  update(gl, dt) {
    const swap = this.front; this.front = this.back; this.back = swap;
    this.pass.uniforms.uPrevious.value = this.back.texture;
    this.pass.uniforms.uDt.value = this.instant ? 1000 : dt;
    this.instant = false;
    this.pass.render(gl, this.front);
  }

  dispose() {
    this.front.dispose();
    this.back.dispose();
    this.pass.dispose();
  }
}
