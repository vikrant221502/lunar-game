/** Prefiltered surroundings: roughness steps side by side, each an octahedral map of the sphere. */
export const ENV_TILE = 64;
export const ENV_LEVELS = 6;
export const ENV_RANGE = 4;

export const ENVIRONMENT_GLSL = /* glsl */`
uniform mediump sampler2D uEnvironment;
vec3 envTile(highp vec2 uv, float level) {
  highp vec2 at = (uv * ${(ENV_TILE - 2).toFixed(1)} + 1.0 + vec2(level * ${ENV_TILE.toFixed(1)}, 0.0)) / vec2(${(ENV_TILE * ENV_LEVELS).toFixed(1)}, ${ENV_TILE.toFixed(1)});
  vec3 c = textureLod(uEnvironment, at, 0.0).rgb;
  return c * c * ${ENV_RANGE.toFixed(1)};
}
/** Radiance around direction d, blurred for a surface of this roughness. 1.0 is a diffuse lobe. */
vec3 environment(vec3 d, float roughness) {
  highp vec3 a = d / (abs(d.x) + abs(d.y) + abs(d.z));
  highp vec2 uv = a.y >= 0.0 ? a.xz : (1.0 - abs(a.zx)) * vec2(a.x >= 0.0 ? 1.0 : -1.0, a.z >= 0.0 ? 1.0 : -1.0);
  uv = uv * 0.5 + 0.5;
  float level = clamp(roughness, 0.0, 1.0) * ${(ENV_LEVELS - 1).toFixed(1)};
  float low = floor(level);
  return mix(envTile(uv, low), envTile(uv, min(low + 1.0, ${(ENV_LEVELS - 1).toFixed(1)})), level - low);
}
/** Split-sum environment BRDF (Karis), as scale and bias on F0. */
vec2 envBrdf(float roughness, float nv) {
  vec4 r = roughness * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
  return vec2(-1.04, 1.04) * a + r.zw;
}
`;
