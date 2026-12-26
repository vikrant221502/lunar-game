import { PART } from '../rover/Builder.js';

/** A rigid matrix palette shared by the main and both depth views. No skin weights required. */
export const RIG_GLSL = /* glsl */`
#ifdef ROVER
uniform mat4 uJoints[${PART.COUNT}];
uniform bool uInside;
in vec4 aRig;                                 // part, detail kind, detail UV
#ifndef SHADOW_CASTER
out highp vec2 vMark;
flat out mediump float vDetail;
#endif
#endif
`;
export const POSE_GLSL = /* glsl */`
#ifdef ROVER
  int part = int(aRig.x + 0.5);
  #ifndef SHADOW_CASTER
  if (part == ${PART.HELMET} && uInside) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  #endif
  mat4 rig = uJoints[part + gl_InstanceID];
  localPosition = rig * localPosition;
  #ifndef SHADOW_CASTER
    objectNormal = mat3(rig) * objectNormal;
    vMark = aRig.zw;
    vDetail = aRig.y;
  #endif
#endif
`;
export const HARDWARE_GLSL = /* glsl */`
#ifdef ROVER
uniform mediump sampler2D uLabels;
uniform float uHeadlights;
in highp vec2 vMark;
flat in mediump float vDetail;
// Crossed stainless filaments: resolve the gaps up close, converge to averaged reflectance
// farther away (no shimmering subpixel holes). The chevron cleats are actual geometry.
float wireCoverage(highp vec2 uv, vec2 repeats) {
  highp vec2 t = uv * repeats;
  t = vec2(t.x + t.y, t.x - t.y);
  vec2 f = clamp(vec2(fwidth(t)), 0.025, 1.0);
  vec2 q = abs(fract(t + 0.5) - 0.5);
  vec2 coverage = 1.0 - smoothstep(0.112 - f * 0.48, 0.112 + f * 0.48, q);
  float wire = max(coverage.x, coverage.y);
  return mix(wire, 0.48, smoothstep(0.27, 0.88, max(f.x, f.y)));
}
#endif
`;
export const FINISH_GLSL = /* glsl */`
#ifdef ROVER
  if (vDetail > 1.5) {
    float grid = wireCoverage(vMark, vDetail < 2.5 ? vec2(122.0, 31.0) : vec2(169.0, 46.0));
    if (grid < 0.16) discard;
    base *= mix(0.23, 1.12, grid);
    rough = max(rough, 0.5);
  } else if (vDetail > 0.5) {
    vec3 pigment = texture(uLabels, vMark).rgb;
    base *= pigment * pigment;
    if (vMark.y > 0.5) emission = 0.009 * dot(pigment, vec3(0.333));
  } else if (emission > 0.95) {
    emission *= uHeadlights;
    base *= 0.32;
  } else if (metal > 0.7 && vSurface.y < 0.01 && rough > 0.3) {
    // Brushed aluminium. Use a filtered material-space grain; never a screen-door texture.
    highp vec2 brush = vec2(vLocal.x + 0.33 * vLocal.z, vLocal.y + 0.47 * vLocal.z) * vec2(0.7, 18.0);
    vec2 sx = textureGrad(uFoil, brush, vec2(px.x + 0.33 * px.z, px.y + 0.47 * px.z) * vec2(0.7, 18.0),
      vec2(py.x + 0.33 * py.z, py.y + 0.47 * py.z) * vec2(0.7, 18.0)).rg - vec2(0.5);
    rough = clamp(rough + 0.16 * sx.y, 0.27, 0.65);
    base *= 1.0 + sx.x * 0.19;
  }
#endif
`;

/** Directional contact patch in the terrain shader, in metres. The height gate removes marks
 * from lofted tyres; sun-shadow shape and length still come from the actual casting geometry. */
export const CONTACT_GLSL = /* glsl */`
uniform highp vec2 uRoverCentre;
uniform highp vec4 uPatch[4];                  // centre xz, bottom height, load
uniform vec2 uTangent[4];                      // direction of travel (before slip)
float underWheels(highp vec3 p) {
  highp vec2 fromRover = p.xz - uRoverCentre;
  if (dot(fromRover, fromRover) > 5.0) return 1.0;
  float ao = 1.0;
  for (int i = 0; i < 4; ++i) {
    vec2 d = vec2(p.xz - uPatch[i].xy);
    vec2 a = uTangent[i];
    vec2 q = vec2(dot(d, a), dot(d, vec2(-a.y, a.x))) / vec2(0.235, 0.158);
    float w = 1.0 - smoothstep(0.22, 1.4, dot(q, q));
    float ground = 1.0 - smoothstep(0.05, 0.21, abs(float(p.y - uPatch[i].z)));
    ao *= 1.0 - 0.68 * w * ground * uPatch[i].w;
  }
  return ao;
}
`;
