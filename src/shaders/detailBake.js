import { NOISE_GLSL } from './common/noise.js';

/** Fullscreen triangle shared by every bake and post pass. */
export const FULLSCREEN_VERT = /* glsl */`
in vec3 position;
out highp vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/** Metres covered by one repeat of the ground map, and its height span. */
export const GROUND_TILE = 4;
export const GROUND_SPAN = 0.1;
export const GROUND_MEAN = 0.38;

const FEATURES_GLSL = /* glsl */`
${NOISE_GLSL}
highp float smin(highp float a, highp float b, highp float k) {
  highp float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}
/** One lattice of craterlets; r is in lattice cells. */
highp float craterlets(highp vec2 uv, int n, float chance, float rMin, float rMax, highp uint seed) {
  highp vec2 p = uv * float(n);
  highp ivec2 base = ivec2(floor(p));
  highp float h = 0.0;
  highp float ragged = gradNoise(uv * float(n * 5), n * 5, seed + 3u) + 0.6 * gradNoise(uv * float(n * 11), n * 11, seed + 4u);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    highp ivec2 c = base + ivec2(i, j);
    highp vec4 a = hash4(c, n, seed);
    if (a.w > chance) continue;
    highp vec4 b = hash4(c, n, seed + 17u);
    highp vec2 d = p - (vec2(c) + 0.2 + 0.6 * a.xy);
    highp float r = mix(rMin, rMax, a.z * a.z * a.z);
    highp float l = length(d) + 1e-5;
    highp vec2 q = d / l;
    highp float t = l / r * (1.0 + (b.x - 0.5) * 0.3 * (q.x * q.x - q.y * q.y) + (b.y - 0.5) * 0.5 * q.x * q.y);
    t += ragged * 0.3 * smoothstep(0.1, 0.6, t);  // slumped, crumbly walls rather than a polished bowl
    if (t > 2.2) continue;
    highp float fresh = b.z * b.z * b.z;
    highp float depth = r * mix(0.05, 0.24, fresh);
    highp float rim = depth * 0.2;
    highp float bowl = (depth + rim) * t * t - depth;
    highp float flank = rim / max(t * t * t, 0.2);
    h += smin(bowl, flank, depth * mix(0.95, 0.25, fresh)) * (1.0 - smoothstep(1.2, 2.2, t));
  }
  return h / float(n);
}
/** Half-buried clods and stones: irregular facets, steep flanks, a little sunk into the soil. */
highp float clods(highp vec2 uv, int n, float chance, float rMin, float rMax, highp uint seed) {
  highp vec2 p = uv * float(n);
  highp ivec2 base = ivec2(floor(p));
  highp float h = 0.0;
  highp float chip = gradNoise(uv * float(n * 9), n * 9, seed + 5u);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    highp ivec2 c = base + ivec2(i, j);
    highp vec4 a = hash4(c, n, seed);
    if (a.w > chance) continue;
    highp vec4 b = hash4(c, n, seed + 29u);
    highp vec2 d = p - (vec2(c) + 0.25 + 0.5 * a.xy);
    highp float r = mix(rMin, rMax, a.z * a.z * a.z);
    highp float ang = b.x * 6.2832;
    highp vec2 q = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * d / r;
    q.x *= 1.0 + b.y * 0.7;
    // Intersection of a few half planes gives a broken-stone outline instead of a blob.
    highp float m = length(q) * 0.55;
    m = max(m, abs(q.x) * 0.80 + q.y * (b.z - 0.5) * 0.7);
    m = max(m, abs(q.y) * 0.85 + q.x * (b.w - 0.5) * 0.8);
    m = max(m, (q.x + q.y) * 0.66);
    m = max(m, (q.x * 0.5 - q.y) * 0.72);
    if (m > 1.0) continue;
    highp float dome = sqrt(max(0.0, 1.0 - m * m * m * m));
    highp float tilt = 1.0 + dot(q, b.zw - 0.5) * 0.9;
    h = max(h, r * dome * tilt * (mix(0.16, 0.62, b.y * b.z) + chip * 0.16));
  }
  return h / float(n);
}
/** Cell pattern: x = distance to the nearest crack, y = a random height per block, z = its tilt. */
highp vec3 blocks(highp vec2 uv, int n, highp uint seed) {
  highp vec2 p = uv * float(n);
  highp ivec2 base = ivec2(floor(p));
  highp float d1 = 9.0, d2 = 9.0;
  highp vec4 pick = vec4(0.0);
  highp vec2 off = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    highp ivec2 c = base + ivec2(i, j);
    highp vec4 a = hash4(c, n, seed);
    highp vec2 d = p - (vec2(c) + a.xy);
    highp float l = length(d);
    if (l < d1) { d2 = d1; d1 = l; pick = a; off = d; } else if (l < d2) { d2 = l; }
  }
  return vec3(d2 - d1, pick.z, dot(off, vec2(cos(pick.w * 6.2832), sin(pick.w * 6.2832))));
}
highp float fbm(highp vec2 uv, int n0, int octaves, float gain, highp uint seed) {
  highp float h = 0.0, a = 1.0;
  int n = n0;
  for (int i = 0; i < octaves; i++) {
    h += a * gradNoise(uv * float(n), n, seed + uint(i));
    n *= 2;
    a *= gain;
  }
  return h;
}
`;

/**
 * Pass 1: height, packed to 24 bits so it needs no float target.
 * GROUND is a ${GROUND_TILE} m patch of trodden-scale regolith, in metres.
 * FRACTAL is a scale-free patch of cratered soil used at every distance beyond it.
 */
export const DETAIL_HEIGHT_FRAG = /* glsl */`
precision highp float;
in highp vec2 vUv;
out highp vec4 outColor;
${FEATURES_GLSL}
void main() {
  highp vec2 uv = vUv;
#if defined(ROCK)
  // Breccia: fractured blocks, a few deep cracks, micrometeorite pits and a sandy crust.
  highp vec2 warp = 0.045 * vec2(gradNoise(uv * 5.0, 5, 3u), gradNoise(uv * 5.0, 5, 4u))
                  + 0.022 * vec2(gradNoise(uv * 13.0, 13, 5u), gradNoise(uv * 13.0, 13, 6u))
                  + 0.004 * vec2(gradNoise(uv * 41.0, 41, 7u), gradNoise(uv * 41.0, 41, 8u));
  highp vec3 big = blocks(uv + warp, 4, 101u), small = blocks(uv + warp * 1.3, 11, 102u);
  highp float h = fbm(uv + warp, 5, 7, 0.62, 111u) * 0.30;
  h += (big.y - 0.5) * 0.14 + big.z * 0.22 + (small.y - 0.5) * 0.05 + small.z * 0.09;
  h -= 0.24 * (1.0 - smoothstep(0.0, 0.035, big.x)) * smoothstep(0.02, 0.35, gradNoise(uv * 6.0, 6, 121u));
  h -= 0.08 * (1.0 - smoothstep(0.0, 0.05, small.x)) * smoothstep(0.08, 0.4, gradNoise(uv * 8.0, 8, 122u));
  h += (craterlets(uv, 31, 0.35, 0.10, 0.36, 131u) + craterlets(uv, 83, 0.4, 0.12, 0.4, 132u)) * 9.0;
  h = h + 0.56;
#elif defined(FOIL)
  // Crumpled film: straight creases at every scale between nearly flat facets.
  highp vec2 warp = 0.012 * vec2(gradNoise(uv * 7.0, 7, 5u), gradNoise(uv * 7.0, 7, 6u));
  highp float h = 0.5 + 0.12 * gradNoise(uv * 3.0, 3, 7u), a = 1.0;
  int n = 5;
  for (int i = 0; i < 4; i++) {
    highp vec3 b = blocks(uv + warp * float(i), n, 140u + uint(i));
    h += a * (b.z * 0.22 + 0.05 * (1.0 - smoothstep(0.0, 0.12, b.x)));
    a *= 0.36;
    n = n * 2 + 1;
  }
#elif defined(GROUND)
  highp float t = ${GROUND_TILE.toFixed(1)};
  highp vec2 warp = 0.004 * vec2(gradNoise(uv * 16.0, 16, 5u), gradNoise(uv * 16.0, 16, 6u));
  highp float h = fbm(uv + warp, 4, 5, 0.52, 11u) * 0.0095 + fbm(uv + warp, 128, 3, 0.7, 19u) * 0.0011;
  h += craterlets(uv + warp, 7, 0.45, 0.10, 0.42, 21u) * t;
  h += craterlets(uv + warp, 19, 0.5, 0.12, 0.42, 22u) * t;
  h += craterlets(uv + warp, 47, 0.45, 0.12, 0.42, 23u) * t * 0.9;
  highp float patchy = smoothstep(-0.25, 0.5, gradNoise(uv * 5.0, 5, 41u));
  h += clods(uv + warp, 13, 0.10, 0.05, 0.16, 31u) * t;
  h += clods(uv + warp, 37, 0.10 + 0.14 * patchy, 0.07, 0.27, 32u) * t;
  h += clods(uv, 83, 0.12 + 0.25 * patchy, 0.09, 0.32, 33u) * t;
  h += clods(uv, 171, 0.16 + 0.34 * patchy, 0.12, 0.38, 34u) * t;
  h = h / ${GROUND_SPAN.toFixed(3)} + ${GROUND_MEAN.toFixed(3)};
  if (h < 0.15) h = 0.15 * exp((h - 0.15) / 0.15);   // deep pits compress; clamping left flat discs
#else
  highp float h = fbm(uv, 12, 7, 0.5, 61u) * 0.0030;
  h += craterlets(uv, 11, 0.45, 0.10, 0.36, 71u);
  h += craterlets(uv, 23, 0.55, 0.10, 0.38, 72u);
  h += craterlets(uv, 49, 0.6, 0.11, 0.40, 73u);
  h += craterlets(uv, 101, 0.6, 0.14, 0.42, 74u);
  h += craterlets(uv, 197, 0.6, 0.18, 0.42, 75u);
  highp float patchy = smoothstep(0.0, 0.6, gradNoise(uv * 7.0, 7, 81u));
  h += clods(uv, 89, 0.02 + 0.10 * patchy, 0.07, 0.24, 91u);
  h += clods(uv, 211, 0.05 + 0.16 * patchy, 0.12, 0.34, 92u);
  h = h * 20.0 + 0.4;
#endif
  highp uint v = uint(clamp(h, 0.0, 1.0) * 16777215.0);
  outColor = vec4(uvec4(v >> 16u, (v >> 8u) & 255u, v & 255u, 255u)) / 255.0;
}
`;

/**
 * Pass 2: slopes plus the steepest angle towards the Sun (+X). Comparing that horizon with the
 * Sun's elevation gives every pebble a hard cast shadow for the price of one texture fetch.
 */
export const DETAIL_RESOLVE_FRAG = /* glsl */`
precision highp float;
uniform highp sampler2D uHeight;
uniform highp float uHeightToTexels;
in highp vec2 vUv;
out highp vec4 outColor;
highp float heightAt(ivec2 p) {
  highp vec3 t = floor(texelFetch(uHeight, p & (DETAIL_SIZE - 1), 0).rgb * 255.0 + 0.5);
  return (t.r * 65536.0 + t.g * 256.0 + t.b) / 16777215.0;
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  highp float h = heightAt(p);
  highp float sx = (heightAt(p + ivec2(1, 0)) - heightAt(p - ivec2(1, 0))) * 0.5 * uHeightToTexels;
  highp float sz = (heightAt(p + ivec2(0, 1)) - heightAt(p - ivec2(0, 1))) * 0.5 * uHeightToTexels;
  highp float horizon = 0.0;
  int d = 1;
  for (int i = 0; i < 56; i++) {
    horizon = max(horizon, (heightAt(p + ivec2(d, 0)) - h) * uHeightToTexels / float(d));
    d += 1 + i / 12;
  }
  outColor = vec4(clamp(vec2(sx, sz) / 4.0, -0.5, 0.5) + 0.50196, clamp(horizon * 0.5, 0.0, 1.0), h);
}
`;
