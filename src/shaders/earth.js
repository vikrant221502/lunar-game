import { NOISE_GLSL } from './common/noise.js';
import { OUTPUT_GLSL } from './common/output.js';

/** Bakes an equirectangular map: rgb = sqrt(surface albedo), a = cloud cover. */
export const EARTH_BAKE_FRAG = /* glsl */`
precision highp float;
uniform highp sampler2D uLand;
in highp vec2 vUv;
out highp vec4 outColor;
${NOISE_GLSL}
highp float fbm(highp vec2 uv, int n, int octaves, highp uint seed) {
  highp float h = 0.0, a = 0.5;
  for (int i = 0; i < octaves; i++) {
    h += a * gradNoise(uv * vec2(float(n), float(n) * 0.5), n, seed + uint(i));
    n *= 2;
    a *= 0.55;
  }
  return h;
}
void main() {
  highp float lat = (vUv.y - 0.5) * 180.0;
  highp float absLat = abs(lat);
  highp vec2 uv = vUv;
  float n1 = fbm(uv, 16, 6, 3u);
  float n2 = fbm(uv + 0.31, 32, 5, 9u);
  float land = smoothstep(0.35, 0.65, texture(uLand, uv + vec2(n2, n1) * 0.002).r);

  vec3 deep = vec3(0.008, 0.028, 0.085);
  vec3 shelf = vec3(0.02, 0.09, 0.15);
  float coast = textureLod(uLand, uv, 3.0).r;
  vec3 ocean = mix(deep, shelf, smoothstep(0.05, 0.6, coast) * 0.6);

  vec3 forest = vec3(0.035, 0.065, 0.022);
  vec3 grass = vec3(0.12, 0.115, 0.05);
  vec3 desert = vec3(0.40, 0.27, 0.14);
  vec3 tundra = vec3(0.17, 0.16, 0.12);
  vec3 ice = vec3(0.82, 0.86, 0.9);
  float dry = exp(-pow((absLat - 23.0) / 9.5, 2.0)) + n1 * 0.9;
  // The great dry belt runs Sahara - Arabia - central Asia, and across Australia.
  highp float lon = (vUv.x - 0.5) * 360.0;
  float belt = smoothstep(-20.0, 0.0, lon) * (1.0 - smoothstep(65.0, 85.0, lon)) * step(0.0, lat)
             + smoothstep(112.0, 120.0, lon) * (1.0 - smoothstep(145.0, 152.0, lon)) * step(lat, 0.0);
  dry *= mix(0.55, 1.15, clamp(belt, 0.0, 1.0));
  vec3 ground = mix(forest, grass, smoothstep(0.15, 0.45, dry + n2 * 0.4));
  ground = mix(ground, desert, smoothstep(0.42, 0.75, dry));
  ground = mix(ground, tundra, smoothstep(52.0, 66.0, absLat + n1 * 14.0));
  vec3 surface = mix(ocean, ground, land);
  float polar = smoothstep(68.0, 76.0, absLat + n1 * 9.0 + (lat < 0.0 ? 4.0 : 0.0));
  float greenland = land * step(0.0, lat) * smoothstep(-58.0, -50.0, lon) * (1.0 - smoothstep(-25.0, -18.0, lon)) * smoothstep(60.0, 66.0, lat);
  surface = mix(surface, ice, max(polar * mix(0.75, 1.0, land), greenland));

  // Clouds: domain-warped streaks, thick along the ITCZ and the mid-latitude storm tracks.
  highp vec2 swirl = vec2(fbm(uv, 8, 4, 21u), fbm(uv + 0.5, 8, 4, 22u));
  highp vec2 c = uv + swirl * vec2(0.055, 0.075);
  c += 0.03 * vec2(fbm(c, 16, 4, 23u), fbm(c, 16, 4, 24u));
  float cover = fbm(c, 8, 8, 31u) * 1.7 + fbm(c * vec2(1.0, 1.0), 64, 4, 33u) * 0.5;
  float bands = 0.30 * exp(-pow((lat - 6.0) / 7.0, 2.0)) + 0.34 * exp(-pow((absLat - 54.0) / 15.0, 2.0))
              - 0.22 * exp(-pow((absLat - 23.0) / 9.0, 2.0));
  float cloud = smoothstep(0.02, 0.62, cover + bands);
  outColor = vec4(sqrt(surface), cloud);
}
`;

export const EARTH_FRAG = /* glsl */`
precision mediump float;
uniform mediump sampler2D uMap;
uniform highp vec3 uDir;
uniform highp vec3 uRight;
uniform highp vec3 uUp;
uniform vec3 uSunDir;
uniform vec3 uRadiance;
uniform highp mat3 uToGeo;
uniform float uDiscRadius;
uniform highp float uDiscPixels;
in highp vec2 vQuad;
out vec4 outColor;
${OUTPUT_GLSL}
void main() {
  highp vec2 q = vQuad / uDiscRadius;
  highp float r2 = dot(q, q);
  highp float r = sqrt(r2);
  highp float aa = 0.73 / max(uDiscPixels, 1.0);
  float cover = float(1.0 - smoothstep(1.0 - aa, 1.0 + aa, r));
  highp float z = sqrt(max(0.0, 1.0 - min(r2, 1.0)));
  highp vec3 n = uRight * q.x + uUp * q.y - uDir * z;
  if (r > 1.0) n = normalize(uRight * q.x + uUp * q.y);

  highp vec3 g = uToGeo * n;
  highp vec2 uv = vec2(atan(g.x, g.z) * 0.15915494 + 0.5, asin(clamp(g.y, -1.0, 1.0)) * 0.31830989 + 0.5);
  // The uniform is a radius, not a diameter. One radian near disc centre spans 1024/(2π) texels.
  highp float texels = 163.0 / max(uDiscPixels, 1.0);
  vec4 map = textureLod(uMap, uv, max(0.0, log2(texels)));
  vec3 surface = map.rgb * map.rgb;

  float mu0 = float(dot(n, uSunDir));
  float day = smoothstep(-0.04, 0.16, mu0) * max(mu0, 0.0) + 0.03 * smoothstep(-0.10, 0.06, mu0);
  // Sun glitter on open water, hidden by cloud.
  vec3 h = normalize(uSunDir - vec3(uDir));
  float water = smoothstep(0.02, 0.06, surface.b - surface.r) * (1.0 - map.a);
  float glint = pow(max(dot(vec3(n), h), 0.0), 60.0) * 0.5 * water;
  vec3 color = mix(surface, vec3(0.78, 0.80, 0.83), map.a * 0.95) * day + glint * day;

  // Air: blue in-scatter that thickens towards the limb, reddening across the terminator.
  float rim = pow(1.0 - float(z), 3.0);
  vec3 air = mix(vec3(0.95, 0.45, 0.22), vec3(0.20, 0.46, 1.0), smoothstep(-0.08, 0.22, mu0));
  float lit = smoothstep(-0.16, 0.35, mu0);
  color += air * lit * (0.035 + 0.55 * rim);
  color *= cover;
  float halo = float(exp(-max(0.0, r - 1.0) * 38.0)) * (1.0 - cover) * lit * 0.42;
  color += air * halo;
  float alpha = max(cover, halo);
  outColor = vec4(encodeRadiance(color * uRadiance), alpha);
}
`;
