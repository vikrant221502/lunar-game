import { BRDF_GLSL } from './common/brdf.js';
import { CURVATURE_GLSL } from './common/curvature.js';
import { OUTPUT_GLSL } from './common/output.js';
import { CAMP_SHADOW_GLSL, SUN_SHADOW_GLSL } from './common/sunShadow.js';

/**
 * Grains in a vacuum. Each follows its own exact parabola from launch to landing: nothing drags,
 * swirls or hangs. aStart = position, birth time. aThrow = velocity, clump size.
 */
export const DUST_VERT = /* glsl */`
precision highp float;
precision highp sampler2DShadow;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform highp vec3 uEye;
uniform highp float uTime;
uniform float uPixels;                         // pixels per radian
uniform highp mat4 uShadowMatrix;
uniform vec3 uSunDir;
uniform vec3 uSunRadiance;
uniform vec3 uBounceRadiance;
in vec3 position;
in vec4 aStart;
in vec4 aThrow;
out mediump vec4 vColor;
out mediump float vSeed;
${CURVATURE_GLSL}
${BRDF_GLSL}
${SUN_SHADOW_GLSL}
${CAMP_SHADOW_GLSL}
void main() {
  highp float t = uTime - aStart.w;
  highp float flight = 2.0 * aThrow.y / 1.62;
  if (t < 0.0 || t >= flight) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; vColor = vec4(0.0); vSeed = 0.0; return; }
  vec3 p = aStart.xyz + vec3(aThrow.x, aThrow.y - 0.81 * t, aThrow.z) * t;
  vec3 toEye = uEye - p;
  float d = length(toEye);
  float sun = sunShadow((uShadowMatrix * vec4(p, 1.0)).xyz) * campShadow(p);
  vec3 V = toEye / d;
  // Grains are bright from behind and, scattering forward, brighter still towards the Sun.
  float forward = pow(max(-dot(uSunDir, V), 0.0), 6.0);
  vec3 lit = hapkeRegolith(vec3(0.42, 0.40, 0.37), 0.6, 0.6, dot(uSunDir, V)) * uSunRadiance * (1.0 + 1.6 * forward) * sun;
  // The clump thins as its grains spread.
  float size = aThrow.w * (1.0 + 2.2 * t);
  float px = size * uPixels / max(d, 0.1);
  float alpha = 0.9 / (1.0 + 3.0 * t * t) * min(1.0, px * px * 0.3) * smoothstep(0.15, 0.6, d);
  vColor = vec4(lit + uBounceRadiance * 0.4, alpha);
  vSeed = fract(aStart.w * 91.7 + aThrow.x * 13.1);
  p.y -= horizonDrop(p.xz - uEye.xz);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  gl_PointSize = clamp(px * 2.0, 1.5, 48.0);
}
`;
export const DUST_FRAG = /* glsl */`
precision mediump float;
in mediump vec4 vColor;
in mediump float vSeed;
out vec4 outColor;
${OUTPUT_GLSL}
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r = dot(q, q);
  // Granular, not smoky: the clump is broken into specks.
  highp vec2 cell = floor(gl_PointCoord * 9.0) + vSeed * 57.0;
  highp float speck = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 437.585);
  float a = vColor.a * max(0.0, 1.0 - r) * (0.25 + 1.1 * step(0.45, float(speck)));
  outColor = vec4(encodeRadiance(vColor.rgb), min(a, 1.0));
}
`;
