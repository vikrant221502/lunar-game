import {
  DepthTexture, LessEqualCompare, LinearFilter, Matrix4, NearestFilter, OrthographicCamera, RedFormat, Scene,
  UnsignedByteType, UnsignedIntType, Vector2, Vector3, WebGLRenderTarget,
} from 'three';

const HALF_WIDTH = 13;
const DEPTH = 60;

/** One Sun shadow map for everything that never moves at the base. Drawn once, then only read. */
export class CampShadow {
  constructor(light, camp, size) {
    const sun = light.sunDirection;
    const right = new Vector3(0, 0, -1), up = new Vector3().crossVectors(sun, right).normalize();
    this.camera = new OrthographicCamera(-HALF_WIDTH, HALF_WIDTH, 7, -6, 0, DEPTH * 2);
    this.camera.matrixAutoUpdate = false;
    this.camera.matrix.makeBasis(right, up, sun).setPosition(sun.x * DEPTH, sun.y * DEPTH, sun.z * DEPTH);
    this.camera.updateMatrixWorld(true);
    this.camp = camp;
    this.scene = new Scene();
    this.scene.add(camp.caster);
    const depth = new DepthTexture(size * 2, size, UnsignedIntType);
    depth.compareFunction = LessEqualCompare;
    depth.minFilter = LinearFilter;
    depth.magFilter = LinearFilter;
    this.target = new WebGLRenderTarget(size * 2, size, {
      format: RedFormat, type: UnsignedByteType, minFilter: NearestFilter, magFilter: NearestFilter,
      generateMipmaps: false, depthTexture: depth, stencilBuffer: false,
    });
    this.local = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(this.camera.projectionMatrix).multiply(this.camera.matrixWorldInverse);
    this.shift = new Matrix4();
    this.uniforms = {
      uCampShadow: { value: depth }, uCampMatrix: { value: new Matrix4() }, uCampTexel: { value: new Vector2(0.5 / size, 1 / size) },
    };
    this.stale = true;
  }

  update(origin) {
    this.shift.makeTranslation(origin.x - this.camp.x, -this.camp.y, origin.z - this.camp.z);
    this.uniforms.uCampMatrix.value.multiplyMatrices(this.local, this.shift);
  }

  render(gl) {
    if (!this.stale) return;
    this.stale = false;
    gl.setRenderTarget(this.target);
    gl.clear(true, true, false);
    gl.render(this.scene, this.camera);
  }

  dispose() { this.target.dispose(); }
}
