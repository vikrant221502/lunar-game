import { HalfFloatType, LinearFilter, UnsignedByteType, Vector2, Vector3, Vector4, WebGLRenderTarget } from 'three';
import { FullscreenPass } from '../core/FullscreenPass.js';
import { POST_FRAG, POST_VERT } from '../shaders/post.js';
import { SUN_ANGULAR_RADIUS } from '../sky/Sky.js';
import { AutoExposure } from './AutoExposure.js';

/** Scene target -> 1x1 meter -> one merged pass to the screen. */
export class PostPipeline {
  constructor(renderer, defines, visor) {
    this.visor = visor;
    this.renderer = renderer;
    this.target = new WebGLRenderTarget(4, 4, {
      type: renderer.halfFloat ? HalfFloatType : UnsignedByteType, minFilter: LinearFilter, magFilter: LinearFilter,
      generateMipmaps: false, depthBuffer: true, stencilBuffer: false, samples: renderer.quality.msaa,
      resolveDepthBuffer: false,               // nothing reads scene depth: let tile GPUs discard it
    });
    this.exposure = new AutoExposure(defines);
    this.sunScreen = new Vector4();
    this.sunView = new Vector3();
    this.pass = new FullscreenPass({
      vertexShader: POST_VERT, fragmentShader: POST_FRAG, defines,
      uniforms: {
        ...visor.uniforms,
        uScene: { value: this.target.texture },
        uMeter: { value: null },
        uUvScale: { value: new Vector2(1, 1) },
        uUvMax: { value: new Vector2(1, 1) },
        uSunScreen: { value: this.sunScreen },
        uAspect: { value: 1 },
        uBloomTint: { value: new Vector3(1.0, 0.95, 0.87) },
      },
    });
    const meter = this.exposure.pass.uniforms;
    meter.uScene.value = this.target.texture;
    meter.uUvScale.value = this.pass.uniforms.uUvScale.value;
    meter.uSunScreen.value = this.sunScreen;
    this.renderWidth = 4;
    this.renderHeight = 4;
  }

  resize() {
    this.target.setSize(this.renderer.bufferWidth, this.renderer.bufferHeight);
    this.exposure.reset();
  }

  /** Render only `scale` of the target; the merged pass stretches that corner over the screen. */
  setScale(scale) {
    const { width, height } = this.target;
    const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
    this.renderWidth = w;
    this.renderHeight = h;
    this.target.viewport.set(0, 0, w, h);
    this.target.scissor.set(0, 0, w, h);
    this.target.scissorTest = w < width || h < height;
    this.pass.uniforms.uUvScale.value.set(w / width, h / height);
    this.pass.uniforms.uUvMax.value.set((w - 0.5) / width, (h - 0.5) / height);
  }

  render(scene, camera, sunDirection, dt, inHelmet) {
    this.visor.update(camera, inHelmet);
    const gl = this.renderer.gl;
    gl.setRenderTarget(this.target);
    gl.clear(true, true, false);
    gl.render(scene, camera);

    const v = this.sunView.copy(sunDirection).transformDirection(camera.matrixWorldInverse);
    const p = camera.projectionMatrix.elements;
    const front = v.z < -0.05;
    const w = front ? -v.z : 1;
    this.sunScreen.set(
      (v.x * p[0]) / w * 0.5 + 0.5, (v.y * p[5]) / w * 0.5 + 0.5, Math.tan(SUN_ANGULAR_RADIUS) * p[5] * 0.5, front ? 1 : 0,
    );
    this.pass.uniforms.uAspect.value = camera.aspect;
    this.exposure.pass.uniforms.uAspect.value = camera.aspect;
    this.exposure.update(gl, dt);
    this.pass.uniforms.uMeter.value = this.exposure.texture;
    this.pass.render(gl, null);
  }

  dispose() {
    this.visor.dispose();
    this.target.dispose();
    this.exposure.dispose();
    this.pass.dispose();
  }
}
