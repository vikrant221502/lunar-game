import { OUTPUT_GLSL } from './common/output.js';

/** Catalogue stars as points at infinity. aStar = direction, aLook = colour, radiance. */
export const STARS_VERT = /* glsl */`
precision highp float;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform float uPixelScale;
in vec3 position;
in vec4 aLook;
out mediump vec3 vColor;
out mediump float vCore;
void main() {
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position.z = gl_Position.w * 0.999999;
  float size = (1.7 + 1.1 * smoothstep(0.05, 0.9, aLook.a)) * uPixelScale;
  gl_PointSize = max(size, 1.5);
  vCore = gl_PointSize;
  vColor = aLook.rgb * aLook.a;
}
`;
export const STARS_FRAG = /* glsl */`
precision mediump float;
in mediump vec3 vColor;
in mediump float vCore;
out vec4 outColor;
${OUTPUT_GLSL}
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float fall = max(0.0, 1.0 - dot(q, q));
  outColor = vec4(encodeRadiance(vColor * fall * fall), 1.0);
}
`;

/** A quad facing the viewer in direction uDir, uHalfSize wide in tangent units. */
export const BILLBOARD_VERT = /* glsl */`
precision highp float;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform highp vec3 uDir;
uniform highp vec3 uRight;
uniform highp vec3 uUp;
uniform highp float uHalfSize;
in vec3 position;
out highp vec2 vQuad;
void main() {
  vQuad = position.xy;
  vec3 dir = uDir + (uRight * position.x + uUp * position.y) * uHalfSize;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * dir, 1.0);
  gl_Position.z = gl_Position.w * 0.999999;
}
`;

/** The photosphere is a hard disc; the corona is the only thing a vacuum leaves around it. */
export const SUN_FRAG = /* glsl */`
precision mediump float;
uniform float uDiscRadius;
uniform vec3 uDiscRadiance;
in highp vec2 vQuad;
out vec4 outColor;
${OUTPUT_GLSL}
void main() {
  highp float r = length(vQuad) / uDiscRadius;
  float aa = float(fwidth(r));
  float disc = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, r);
  float limb = 0.55 + 0.45 * sqrt(max(0.0, 1.0 - min(r, 1.0) * min(r, 1.0)));
  float ang = atan(vQuad.y, vQuad.x);
  float streamer = 0.8 + 0.2 * sin(ang * 2.0 + 0.6) + 0.12 * sin(ang * 5.0 + 2.1);
  float corona = streamer * 0.35 / (1.0 + r * r * r * 0.5) * (1.0 - smoothstep(0.6, 1.0, length(vQuad)));
  outColor = vec4(encodeRadiance(uDiscRadiance * disc * limb + vec3(1.0, 0.96, 0.9) * corona), 1.0);
}
`;
