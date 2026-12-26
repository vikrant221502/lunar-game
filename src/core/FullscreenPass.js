import { BufferAttribute, BufferGeometry, GLSL3, Mesh, OrthographicCamera, RawShaderMaterial, Scene } from 'three';

const triangle = new BufferGeometry();
triangle.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

/** One oversized triangle and a shader. */
export class FullscreenPass {
  constructor({ vertexShader, fragmentShader, uniforms, defines = {} }) {
    this.material = new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader, fragmentShader, uniforms, defines, depthTest: false, depthWrite: false,
    });
    this.uniforms = this.material.uniforms;
    this.scene = new Scene();
    this.mesh = new Mesh(triangle, this.material);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
    this.camera = camera;
  }

  render(gl, target) {
    gl.setRenderTarget(target);
    gl.render(this.scene, camera);
  }

  dispose() { this.material.dispose(); }
}
