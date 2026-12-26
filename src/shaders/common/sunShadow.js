/**
 * Lookup into the two-map Sun shadow atlas. `sc` is a position in the far map (0..1). Edges stay
 * hard: four hardware-filtered taps are averaged, then steepened back to about one texel, which
 * removes the stair-steps of a single tap without inventing a penumbra. Returns 1 outside.
 */
export const SUN_SHADOW_GLSL = /* glsl */`
uniform highp sampler2DShadow uShadowMap;
uniform highp vec4 uShadowNear;
uniform highp float uShadowTexel;
/** How completely the live maps cover this point: 1 inside, 0 beyond their edge. */
float shadowCoverage(highp vec3 sc) {
  highp vec2 rim = min(sc.xy, 1.0 - sc.xy);
  return smoothstep(0.004, 0.04, float(min(rim.x, rim.y)));
}
float sunShadow(highp vec3 sc) {
  if (sc.z <= 0.0 || sc.z >= 1.0) return 1.0;
  highp vec2 near = sc.xy * uShadowNear.xy + uShadowNear.zw;
  highp vec2 rim = min(near, 1.0 - near);
  if (min(rim.x, rim.y) > 0.01) {
    highp vec2 at = vec2(near.x * 0.5, near.y);
    highp vec2 o = vec2(uShadowTexel * 0.5, uShadowTexel);
    float lit = textureLod(uShadowMap, vec3(at + o * vec2(-0.35, -0.9), sc.z), 0.0)
              + textureLod(uShadowMap, vec3(at + o * vec2(0.9, -0.35), sc.z), 0.0)
              + textureLod(uShadowMap, vec3(at + o * vec2(0.35, 0.9), sc.z), 0.0)
              + textureLod(uShadowMap, vec3(at + o * vec2(-0.9, 0.35), sc.z), 0.0);
    return smoothstep(0.2, 0.8, lit * 0.25);
  }
  float inside = shadowCoverage(sc);
  if (inside <= 0.0) return 1.0;
  return mix(1.0, textureLod(uShadowMap, vec3(sc.x * 0.5 + 0.5, sc.yz), 0.0), inside);
}
`;

/** The base camp never moves, so its shadow is drawn once, at full detail, and seen from anywhere. */
export const CAMP_SHADOW_GLSL = /* glsl */`
uniform highp sampler2DShadow uCampShadow;
uniform highp mat4 uCampMatrix;
uniform highp vec2 uCampTexel;
float campShadow(highp vec3 p) {
  highp vec3 c = (uCampMatrix * vec4(p, 1.0)).xyz;
  if (min(min(c.x, c.y), c.z) <= 0.002 || max(max(c.x, c.y), c.z) >= 0.998) return 1.0;
  float lit = textureLod(uCampShadow, vec3(c.xy + uCampTexel * vec2(-0.35, -0.9), c.z), 0.0)
            + textureLod(uCampShadow, vec3(c.xy + uCampTexel * vec2(0.9, -0.35), c.z), 0.0)
            + textureLod(uCampShadow, vec3(c.xy + uCampTexel * vec2(0.35, 0.9), c.z), 0.0)
            + textureLod(uCampShadow, vec3(c.xy + uCampTexel * vec2(-0.9, 0.35), c.z), 0.0);
  return smoothstep(0.2, 0.8, lit * 0.25);
}
`;
