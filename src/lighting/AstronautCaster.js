import {
  BoxGeometry, BufferAttribute, BufferGeometry, CapsuleGeometry, GLSL3, Matrix4, Mesh, Quaternion,
  RawShaderMaterial, SphereGeometry, Vector3, Euler,
} from 'three';
import { DEPTH_ONLY_FRAG } from '../shaders/regolith.js';

const VERT = /* glsl */`
precision highp float;
uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform float uStride;
uniform float uTuck;
in vec3 position;
in vec2 aLimb;                                 // swing direction, hinge height
void main() {
  vec3 p = position;
  float angle = aLimb.x * uStride + abs(aLimb.x) * uTuck;
  float s = sin(angle), c = cos(angle);
  vec2 q = vec2(p.y - aLimb.y, p.z);
  if (aLimb.x != 0.0) p.yz = vec2(q.x * c - q.y * s + aLimb.y, q.x * s + q.y * c);
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
}
`;

/** [geometry, position, rotation, swing, hinge height] of a suited figure, facing -Z. */
function suitParts() {
  const cap = (r, l) => new CapsuleGeometry(r, l, 4, 12);
  return [
    [new SphereGeometry(0.165, 18, 14), [0, 1.68, -0.02], [0, 0, 0], 0, 0],
    [cap(0.235, 0.32), [0, 1.22, 0], [0, 0, 0], 0, 0],
    [new BoxGeometry(0.48, 0.66, 0.24), [0, 1.36, 0.29], [0, 0, 0], 0, 0],
    [new BoxGeometry(0.44, 0.15, 0.22), [0, 1.76, 0.28], [0, 0, 0], 0, 0],
    [new BoxGeometry(0.24, 0.2, 0.12), [0, 1.24, -0.25], [0, 0, 0], 0, 0],
    [cap(0.09, 0.26), [-0.31, 1.27, -0.02], [0.15, 0, -0.24], -0.5, 1.42],
    [cap(0.09, 0.26), [0.31, 1.27, -0.02], [0.15, 0, 0.24], 0.5, 1.42],
    [cap(0.08, 0.22), [-0.36, 1.03, -0.14], [0.95, 0, -0.05], -0.5, 1.42],
    [cap(0.08, 0.22), [0.36, 1.03, -0.14], [0.95, 0, 0.05], 0.5, 1.42],
    [cap(0.125, 0.6), [-0.14, 0.56, 0], [0, 0, -0.03], 1, 0.92],
    [cap(0.125, 0.6), [0.14, 0.56, 0], [0, 0, 0.03], -1, 0.92],
    [new BoxGeometry(0.15, 0.13, 0.33), [-0.155, 0.065, -0.04], [0, 0, 0], 1, 0.92],
    [new BoxGeometry(0.15, 0.13, 0.33), [0.155, 0.065, -0.04], [0, 0, 0], -1, 0.92],
  ];
}

function buildSuit() {
  const parts = suitParts();
  let vertices = 0, indices = 0;
  for (const [g] of parts) { vertices += g.attributes.position.count; indices += g.index.count; }
  const position = new Float32Array(vertices * 3);
  const limb = new Float32Array(vertices * 2);
  const index = new Uint16Array(indices);
  const m = new Matrix4(), v = new Vector3();
  let vo = 0, io = 0;
  for (const [g, at, turn, swing, hinge] of parts) {
    m.compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(1, 1, 1));
    const p = g.attributes.position;
    for (let i = 0; i < g.index.count; i++) index[io++] = g.index.getX(i) + vo;
    for (let i = 0; i < p.count; i++, vo++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m).toArray(position, vo * 3);
      limb[vo * 2] = swing;
      limb[vo * 2 + 1] = hinge;
    }
    g.dispose();
  }
  const merged = new BufferGeometry();
  merged.setAttribute('position', new BufferAttribute(position, 3));
  merged.setAttribute('aLimb', new BufferAttribute(limb, 2));
  merged.setIndex(new BufferAttribute(index, 1));
  return merged;
}

/** The player's body as the Sun sees it. It exists only in the shadow map and grounds the feet. */
export class AstronautCaster {
  constructor() {
    this.uniforms = { uStride: { value: 0 }, uTuck: { value: 0 } };
    this.mesh = new Mesh(buildSuit(), new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader: VERT, fragmentShader: DEPTH_ONLY_FRAG, uniforms: this.uniforms,
    }));
    this.mesh.frustumCulled = false;
  }

  update(player, origin) {
    this.mesh.position.set(player.x - origin.x, player.y, player.z - origin.z);
    this.mesh.rotation.y = player.yaw;
    this.uniforms.uStride.value = player.strideSwing;
    this.uniforms.uTuck.value = player.tuck;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
