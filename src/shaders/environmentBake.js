import { BRDF_GLSL } from './common/brdf.js';
import { ENV_LEVELS, ENV_RANGE, ENV_TILE } from './common/environment.js';

/**
 * Procedural surroundings, importance-sampled per roughness: black sky, sunlit regolith below the
 * horizon with its true backscatter, and a blue Earth. The Sun is left out: it is an exact light.
 */
export const ENVIRONMENT_FRAG = /* glsl */`
precision highp float;
uniform vec3 uSunDir;
uniform vec3 uSunRadiance;
uniform vec3 uEarthDir;
in highp vec2 vUv;
out highp vec4 outColor;
${BRDF_GLSL}
vec3 surroundings(vec3 d) {
  vec3 ground = hapkeRegolith(vec3(0.345, 0.327, 0.302), uSunDir.y, max(-d.y, 0.05), dot(uSunDir, -d)) * uSunRadiance;
  vec3 c = ground * smoothstep(0.015, -0.015, d.y);
  // Wider and dimmer than the real disc, with the same total light, so 64 texels can hold it.
  c += vec3(0.42, 0.66, 1.0) * 0.32 * smoothstep(0.9945, 0.9985, dot(d, uEarthDir));
  return c;
}
void main() {
  vec2 px = gl_FragCoord.xy;
  float level = floor(px.x / ${ENV_TILE.toFixed(1)});
  vec2 f = clamp((vec2(px.x - level * ${ENV_TILE.toFixed(1)}, px.y) - 1.0) / ${(ENV_TILE - 2).toFixed(1)}, 0.0, 1.0) * 2.0 - 1.0;
  vec3 n = vec3(f.x, 1.0 - abs(f.x) - abs(f.y), f.y);
  if (n.y < 0.0) n.xz = (1.0 - abs(n.zx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.z >= 0.0 ? 1.0 : -1.0);
  n = normalize(n);
  float roughness = level / ${(ENV_LEVELS - 1).toFixed(1)};
  vec3 t = normalize(abs(n.y) < 0.9 ? cross(n, vec3(0.0, 1.0, 0.0)) : cross(n, vec3(1.0, 0.0, 0.0)));
  vec3 b = cross(n, t);
  float a2 = pow(roughness, 4.0);
  vec3 sum = vec3(0.0);
  float weight = 0.0;
  const int COUNT = 256;
  for (int i = 0; i < COUNT; i++) {
    uint bits = uint(i);
    bits = (bits << 16u) | (bits >> 16u);
    bits = ((bits & 0x55555555u) << 1u) | ((bits & 0xAAAAAAAAu) >> 1u);
    bits = ((bits & 0x33333333u) << 2u) | ((bits & 0xCCCCCCCCu) >> 2u);
    bits = ((bits & 0x0F0F0F0Fu) << 4u) | ((bits & 0xF0F0F0F0u) >> 4u);
    bits = ((bits & 0x00FF00FFu) << 8u) | ((bits & 0xFF00FF00u) >> 8u);
    float u = (float(i) + 0.5) / float(COUNT), v = float(bits) * 2.3283064365386963e-10;
    float phi = 6.2831853 * u;
    vec3 l;
    float w = 1.0;
    if (level > ${(ENV_LEVELS - 1.5).toFixed(1)}) {
      float s = sqrt(v);                       // cosine lobe: irradiance over pi
      l = t * cos(phi) * s + b * sin(phi) * s + n * sqrt(1.0 - v);
    } else {
      float c = sqrt((1.0 - v) / (1.0 + (a2 - 1.0) * v));
      float s = sqrt(max(0.0, 1.0 - c * c));
      vec3 h = t * cos(phi) * s + b * sin(phi) * s + n * c;
      l = 2.0 * dot(n, h) * h - n;
      w = max(dot(n, l), 0.0);
    }
    sum += surroundings(l) * w;
    weight += w;
  }
  outColor = vec4(sqrt(clamp(sum / max(weight, 1e-3) / ${ENV_RANGE.toFixed(1)}, 0.0, 1.0)), 1.0);
}
`;
