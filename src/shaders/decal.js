import { BRDF_GLSL } from './common/brdf.js';
import { CURVATURE_GLSL } from './common/curvature.js';
import { CAMP_SHADOW_GLSL, SUN_SHADOW_GLSL } from './common/sunShadow.js';

/**
 * Marks on the soil. They are drawn after the ground and multiply what is there by
 * (relit / as it was), blended as 2 * src * dst, so soil texture and lighting stay coherent and
 * the regolith shader pays nothing for them.
 */
const RATIO_OUT = /* glsl */`
void writeRatio(vec3 ratio) {
#ifdef LDR_TARGET
  ratio = sqrt(max(ratio, 0.0));               // the target holds square roots
#endif
  outColor = vec4(clamp(ratio * 0.5, 0.0, 1.0), 1.0);
}
`;

/** Slides a decal towards the eye along its own view ray: same pixels, no depth fighting. */
const LIFT = /* glsl */`
vec4 lifted(vec3 p, vec3 eye) {
  float d = distance(p, eye);
  p.y -= horizonDrop(p.xz - eye.xz);
  vec3 toEye = eye - p;
  return vec4(p + toEye * min(0.3, 0.012 + 0.03 / max(d, 0.3)), 1.0);
}
`;

/** aPlace = x, y, z, yaw. aTread = ground slope x, z, kind (0/1 left/right boot, 2 wheel), strength. */
export const PRINT_VERT = /* glsl */`
precision highp float;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform highp vec3 uEye;
uniform highp mat4 uShadowMatrix;
in vec3 position;
in vec4 aPlace;
in vec4 aTread;
out highp vec2 vUv;
out highp vec3 vPos;
out highp vec3 vShadow;
out vec2 vTurn;
out vec4 vTread;
${CURVATURE_GLSL}
${LIFT}
void main() {
  bool wheel = aTread.z > 1.5;
  vec2 size = wheel ? vec2(0.17, 0.26) : vec2(0.125, 0.23);
  vec2 q = position.xy * size;
  float c = cos(aPlace.w), s = sin(aPlace.w);
  // position.y runs forward, which is -Z at yaw 0.
  vec2 xz = vec2(c * q.x - s * q.y, -s * q.x - c * q.y);
  vec3 p = aPlace.xyz + vec3(xz.x, dot(xz, aTread.xy), xz.y);
  vec2 uv = position.xy * 0.5 + 0.5;
  if (aTread.z > 0.5 && !wheel) uv.x = 1.0 - uv.x;
  vUv = vec2(uv.x * 0.5 + (wheel ? 0.5 : 0.0), uv.y);
  vPos = p;
  vTurn = vec2(c, s);
  vTread = aTread;
  vShadow = (uShadowMatrix * vec4(p + vec3(0.0, 0.015, 0.0), 1.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * lifted(p, uEye);
}
`;
export const PRINT_FRAG = /* glsl */`
precision mediump float;
uniform mediump sampler2D uTread;              // slope across, slope along, height, coverage
uniform highp vec3 uEye;
uniform vec3 uSunDir;
in highp vec2 vUv;
in highp vec3 vPos;
in highp vec3 vShadow;
in vec2 vTurn;
in vec4 vTread;
out vec4 outColor;
${BRDF_GLSL}
${SUN_SHADOW_GLSL}
${CAMP_SHADOW_GLSL}
${RATIO_OUT}
void main() {
  vec4 t = texture(uTread, vUv);
  float dist = float(distance(uEye, vPos));
  float cover = t.a * vTread.w * (1.0 - smoothstep(22.0, 34.0, dist));
  if (cover < 0.01) { outColor = vec4(0.5, 0.5, 0.5, 1.0); return; }
  float flip = vTread.z > 0.5 && vTread.z < 1.5 ? -1.0 : 1.0;
  vec2 s = (t.xy - 0.50196) * 3.0;
  s.x *= flip;
  vec2 slope = vec2(vTurn.x * s.x - vTurn.y * s.y, -vTurn.y * s.x - vTurn.x * s.y);
  vec3 V = vec3(normalize(uEye - vPos));
  vec3 N = normalize(vec3(-vTread.x, 1.0, -vTread.y));
  vec3 n = normalize(vec3(-vTread.x - slope.x, 1.0, -vTread.y - slope.y));

  // March the tread towards the Sun for its hard inner shadow. Heights are +-20 mm.
  vec2 sunFlat = vec2(vTurn.x * uSunDir.x - vTurn.y * uSunDir.z, -vTurn.y * uSunDir.x - vTurn.x * uSunDir.z);
  float rise = (uSunDir.y - dot(vTread.xy, uSunDir.xz)) / length(uSunDir.xz);
  bool wheel = vTread.z > 1.5;
  highp vec2 texel = normalize(sunFlat) * vec2(flip, 1.0) / (wheel ? vec2(0.68, 0.52) : vec2(0.5, 0.46));
  float lit = 1.0, reach = 0.004;
  for (int i = 0; i < 6; i++) {
    highp vec2 at = vUv + texel * reach;
    float edge = wheel ? 0.5 : 0.0;
    at.x = clamp(at.x, edge + 0.004, edge + 0.496);
    float h = (textureLod(uTread, at, 0.0).b - t.b) * 0.04 - reach * rise;
    lit = min(lit, 1.0 - smoothstep(-0.0006, 0.0010, h));
    reach *= 1.55;
  }
  vec3 w = vec3(0.345, 0.327, 0.302);
  float phase = dot(uSunDir, V);
  float before = hapkeRegolith(w, max(dot(N, uSunDir), 0.03), max(dot(N, V), 0.05), phase).g;
  float mu0 = dot(n, uSunDir);
  float after = mu0 > 0.0 ? hapkeRegolith(w, mu0, max(dot(n, V), 0.05), phase).g * lit : 0.0;
  float pit = clamp((0.5 - t.b) * 2.4, 0.0, 1.0);
  float shaded = (1.0 - 0.4 * pit) * (1.0 + 0.25 * dot(slope, vec2(uSunDir.x, 0.0)));
  float sun = sunShadow(vShadow) * campShadow(vPos);
  float ratio = mix(shaded, clamp(after / before, 0.045, 2.0) * (1.0 - 0.08 * pit), sun);
  writeRatio(vec3(mix(1.0, ratio, cover)));
}
`;

/** Shadows of rocks beyond the live maps, and the darkening where any rock meets the soil. */
export const ROCK_SHADOW_VERT = /* glsl */`
precision highp float;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform highp vec3 uEye;
uniform highp mat4 uShadowMatrix;
uniform vec3 uSunDir;
in vec3 position;
in vec4 aPlace;                                // soil point under the rock, footprint radius
in vec4 aCast;                                 // shadow length, slope along it, slope across, strength
out highp vec3 vShadow;
out highp vec2 vAt;                            // metres along and across the shadow
out highp float vDistance;
flat out vec3 vShape;
${CURVATURE_GLSL}
${LIFT}
void main() {
  float r = aPlace.w;
  float along = mix(-1.45 * r, aCast.x + 0.2 * r, position.y * 0.5 + 0.5);
  float across = position.x * 1.45 * r;
  // The Sun is due +X, so shadows run along -X.
  vec3 p = aPlace.xyz + vec3(-along, along * aCast.y + across * aCast.z, across);
  vAt = vec2(along, across);
  vShape = vec3(r, aCast.x, aCast.w);
  vDistance = distance(p, uEye);
  vShadow = (uShadowMatrix * vec4(p, 1.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * lifted(p, uEye);
}
`;
export const ROCK_SHADOW_FRAG = /* glsl */`
precision mediump float;
in highp vec3 vShadow;
in highp vec2 vAt;
in highp float vDistance;
flat in vec3 vShape;
out vec4 outColor;
${SUN_SHADOW_GLSL}
${RATIO_OUT}
void main() {
  float r = vShape.x, reach = vShape.y;
  float x = float(vAt.x) / reach, y = float(vAt.y) / r;
  // Broken outline: a tapered shape with a few facets rather than an oval.
  float wide = 0.94 * sqrt(max(0.0, 1.0 - pow(max(x, 0.0), 2.6))) * (1.0 - 0.09 * abs(sin(x * 9.0 + r * 40.0)));
  float d = (wide - abs(y)) * r;
  float px = max(fwidth(d), 0.012);
  float shadow = x > 0.0 && x < 1.0 ? smoothstep(-0.5 * px, 0.5 * px, d) : 0.0;
  float live = vShadow.z > 0.0 && vShadow.z < 1.0 ? shadowCoverage(vShadow) : 0.0;
  shadow *= (1.0 - live) * vShape.z;
  float ring = length(vec2(vAt)) / r;
  float contact = 0.5 * (1.0 - smoothstep(0.75, 1.4, ring)) * (1.0 - smoothstep(40.0, 90.0, float(vDistance)));
  writeRatio(mix(vec3(1.0), vec3(0.05, 0.052, 0.056), shadow) * (1.0 - contact));
}
`;
