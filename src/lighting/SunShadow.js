import {
  DepthTexture, LessEqualCompare, LinearFilter, Matrix4, NearestFilter, OrthographicCamera, RedFormat, Scene,
  UnsignedByteType, UnsignedIntType, Vector3, Vector4, WebGLRenderTarget,
} from 'three';

/** Half extents in metres across the light, and how far each map is pushed ahead of the player. */
const NEAR = { width: 6.5, height: 3.4, lead: 2 };
const FAR = { width: 24, height: 12, lead: 9 };
const DEPTH = 90;

/**
 * Two tight, hard-edged Sun shadow maps side by side in one texture: a fine one around the player
 * and a wider one ahead. Both are quantised to whole texels in world space, so edges do not crawl.
 */
export class SunShadow {
  constructor(light, size) {
    const sun = light.sunDirection;
    this.sun = sun;
    this.right = new Vector3(0, 0, -1);        // sun x up, for a Sun due +X
    this.up = new Vector3().crossVectors(this.sun, this.right).normalize();
    if (this.up.y < 0) { this.up.negate(); this.right.negate(); }
    this.basis = new Matrix4().makeBasis(this.right, this.up, this.sun);
    this.near = this.#cascade(NEAR);
    this.far = this.#cascade(FAR);
    this.scene = new Scene();
    /** Called before each map is drawn, so casters can shed what cannot reach it. */
    this.onCascade = null;
    this.matrix = new Matrix4();
    this.bias = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    this.uniforms = {
      uShadowMap: { value: null },
      uShadowMatrix: { value: this.matrix },   // render space to the far map, 0..1
      uShadowNear: { value: new Vector4() },   // far map xy to near map xy: scale, offset
      uShadowTexel: { value: 1 },
    };
    this.setSize(size);
  }

  setSize(size) {
    this.target?.dispose();
    this.size = size;
    const depth = new DepthTexture(size * 2, size, UnsignedIntType);
    depth.compareFunction = LessEqualCompare;
    depth.minFilter = LinearFilter;            // hardware 2x2 compare
    depth.magFilter = LinearFilter;
    this.target = new WebGLRenderTarget(size * 2, size, {
      format: RedFormat, type: UnsignedByteType, minFilter: NearestFilter, magFilter: NearestFilter,
      generateMipmaps: false, depthTexture: depth, stencilBuffer: false,
    });
    this.uniforms.uShadowMap.value = depth;
    this.uniforms.uShadowTexel.value = 1 / size;
  }

  #cascade(extent) {
    const camera = new OrthographicCamera(-extent.width, extent.width, extent.height, -extent.height, 0, DEPTH * 2);
    camera.matrixAutoUpdate = false;
    return { ...extent, camera, a: 0, b: 0, focus: new Vector3() };
  }

  /** Aim at the player. World metres in, render-space cameras out. */
  update(x, y, z, yaw, origin) {
    const { near, far } = this;
    const depth = (x - Math.sin(yaw) * far.lead) * this.sun.x + y * this.sun.y;
    this.#aim(near, x, y, z, yaw, depth, origin);
    this.#aim(far, x, y, z, yaw, depth, origin);
    this.matrix.multiplyMatrices(far.camera.projectionMatrix, far.camera.matrixWorldInverse).premultiply(this.bias);
    const sx = far.width / near.width, sy = far.height / near.height;
    this.uniforms.uShadowNear.value.set(
      sx, sy, (far.a - near.a) / (2 * near.width) + 0.5 - 0.5 * sx, (far.b - near.b) / (2 * near.height) + 0.5 - 0.5 * sy,
    );
  }

  #aim(cascade, x, y, z, yaw, c, origin) {
    const { right, up, sun } = this;
    const fx = x - Math.sin(yaw) * cascade.lead, fz = z - Math.cos(yaw) * cascade.lead;
    const texelX = (cascade.width * 2) / this.size, texelY = (cascade.height * 2) / this.size;
    const a = Math.round((fx * right.x + y * right.y + fz * right.z) / texelX) * texelX;
    // Half a suit height up, so a map this shallow holds the whole figure and its shadow.
    const b = Math.round((fx * up.x + (y + 0.8) * up.y + fz * up.z) / texelY) * texelY;
    cascade.a = a;
    cascade.b = b;
    const f = cascade.focus.set(
      a * right.x + b * up.x + c * sun.x, a * right.y + b * up.y + c * sun.y, a * right.z + b * up.z + c * sun.z,
    );
    const m = cascade.camera.matrix;
    m.copy(this.basis);
    m.setPosition(f.x - origin.x + sun.x * DEPTH, f.y + sun.y * DEPTH, f.z - origin.z + sun.z * DEPTH);
    cascade.camera.matrixWorldNeedsUpdate = true;
    cascade.camera.updateMatrixWorld(true);
  }

  /** Can a world-space box cast into this map? Exact test on the two axes across the light. */
  touches(cascade, x, z, size, low, high) {
    const { up } = this, { focus, width, height } = cascade;
    if (z + size < focus.z - width || z > focus.z + width) return false;
    // up.x < 0 < up.y for a Sun due +X, so these pairs are the extremes.
    const top = (x - focus.x) * up.x + (high - focus.y) * up.y;
    const bottom = (x + size - focus.x) * up.x + (low - focus.y) * up.y;
    return top > -height && bottom < height;
  }

  render(gl) {
    const { target, size } = this;
    target.viewport.set(0, 0, size * 2, size);
    target.scissorTest = false;
    gl.setRenderTarget(target);
    gl.clear(true, true, false);
    this.#draw(gl, this.near, 0);
    this.#draw(gl, this.far, size);
  }

  #draw(gl, cascade, offset) {
    const { target, size } = this;
    target.viewport.set(offset, 0, size, size);
    target.scissor.set(offset, 0, size, size);
    target.scissorTest = true;
    gl.setRenderTarget(target);
    this.onCascade?.(cascade);
    gl.render(this.scene, cascade.camera);
  }

  dispose() { this.target.dispose(); }
}
