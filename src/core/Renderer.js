import { NoToneMapping, LinearSRGBColorSpace, WebGLRenderer } from 'three';

/** Owns the canvas, WebGL2 context and pixel sizes. */
export class Renderer {
  constructor(container, quality) {
    this.container = container;
    this.quality = quality;
    this.gl = new WebGLRenderer({
      antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance',
    });
    this.gl.autoClear = false;
    this.gl.toneMapping = NoToneMapping;       // the post pass does all colour management
    this.gl.outputColorSpace = LinearSRGBColorSpace;
    this.gl.info.autoReset = false;
    this.canvas = this.gl.domElement;
    this.canvas.className = 'moon-canvas';
    container.prepend(this.canvas);

    const context = this.gl.getContext();
    this.halfFloat = !quality.forceLdr && Boolean(
      context.getExtension('EXT_color_buffer_float') || context.getExtension('EXT_color_buffer_half_float'),
    );
    this.width = 0;
    this.height = 0;
    this.pixelRatio = 1;
  }

  static supported() {
    const probe = document.createElement('canvas').getContext('webgl2');
    probe?.getExtension('WEBGL_lose_context')?.loseContext();
    return Boolean(probe);
  }

  /** Match the container. Returns true when the drawing buffer changed size. */
  resize() {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const ratio = Math.min(window.devicePixelRatio || 1, this.quality.maxPixelRatio);
    if (w === this.width && h === this.height && ratio === this.pixelRatio) return false;
    this.width = w;
    this.height = h;
    this.pixelRatio = ratio;
    this.gl.setPixelRatio(ratio);
    this.gl.setSize(w, h);
    return true;
  }

  get aspect() { return this.width / this.height; }
  get bufferWidth() { return this.canvas.width; }
  get bufferHeight() { return this.canvas.height; }
}
