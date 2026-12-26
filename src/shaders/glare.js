import { CURVATURE_GLSL } from './common/curvature.js';
import { OUTPUT_GLSL } from './common/output.js';

/** Lens bloom of a lamp: a quad at the source, pulled clear of its own housing. */
export const GLARE_VERT = /* glsl */`
precision highp float;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform vec3 cameraPosition;
in vec3 position;
in vec4 aPlace;
in vec4 aTint;
in vec4 aAim;
out mediump vec2 vQuad;
out mediump vec3 vTint;
${CURVATURE_GLSL}
void main() {
  vec3 p = aPlace.xyz;
  vec3 eye = cameraPosition - p;
  float d = length(eye);
  float facing = max(dot(eye / d, aAim.xyz), 0.0);
  float power = aAim.w > 0.0 ? 0.04 + pow(facing, aAim.w) : 1.0;
  p.y -= horizonDrop(p.xz - cameraPosition.xz);
  vec4 view = viewMatrix * vec4(p, 1.0);
  view.xyz *= 1.0 - min(0.25, d * 0.3) / d;
  // Glare belongs to the lens, so it shrinks more slowly than the lamp does.
  view.xy += position.xy * aPlace.w * (0.55 + 0.09 * d) * min(1.0, sqrt(power) + 0.25);
  vQuad = position.xy;
  vTint = aTint.rgb * power;
  gl_Position = projectionMatrix * view;
}
`;
export const GLARE_FRAG = /* glsl */`
precision mediump float;
in mediump vec2 vQuad;
in mediump vec3 vTint;
out vec4 outColor;
${OUTPUT_GLSL}
void main() {
  float r = length(vQuad);
  if (r >= 1.0) discard;
  float edge = (1.0 - r) * (1.0 - r);
  float glow = (0.9 / (1.0 + r * r * 260.0) + 0.05 / (1.0 + r * 9.0)) * edge;
  outColor = vec4(encodeRadiance(vTint * glow), 1.0);
}
`;
