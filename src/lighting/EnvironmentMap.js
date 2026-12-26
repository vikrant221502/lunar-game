import { ClampToEdgeWrapping, LinearFilter, UnsignedByteType, WebGLRenderTarget } from 'three';
import { FullscreenPass } from '../core/FullscreenPass.js';
import { ENV_LEVELS, ENV_TILE } from '../shaders/common/environment.js';
import { FULLSCREEN_VERT } from '../shaders/detailBake.js';
import { ENVIRONMENT_FRAG } from '../shaders/environmentBake.js';

/** Image-based light for metal, foil, glass and rock. One 384 x 64 texture, baked in one draw. */
export class EnvironmentMap {
  constructor(light) {
    this.light = light;
    this.target = new WebGLRenderTarget(ENV_TILE * ENV_LEVELS, ENV_TILE, {
      type: UnsignedByteType, minFilter: LinearFilter, magFilter: LinearFilter, wrapS: ClampToEdgeWrapping,
      wrapT: ClampToEdgeWrapping, generateMipmaps: false, depthBuffer: false,
    });
    this.uniforms = { uEnvironment: { value: this.target.texture } };
  }

  bake(gl) {
    const { uSunDir, uSunRadiance, uEarthDir } = this.light.uniforms;
    const pass = new FullscreenPass({
      vertexShader: FULLSCREEN_VERT, fragmentShader: ENVIRONMENT_FRAG, uniforms: { uSunDir, uSunRadiance, uEarthDir },
    });
    pass.render(gl, this.target);
    gl.setRenderTarget(null);
    pass.dispose();
  }

  dispose() { this.target.dispose(); }
}
