/** Integer hashing: identical on every GPU, unlike fract(sin(x)). All lattices wrap, so results tile. */
export const NOISE_GLSL = /* glsl */`
highp uint hashU(highp uvec2 p, highp uint seed) {
  highp uint h = (p.x * 0x27d4eb2du) ^ (p.y * 0x165667b1u) ^ (seed * 0x9e3779b9u);
  h = (h ^ (h >> 15u)) * 0x85ebca6bu;
  h = (h ^ (h >> 13u)) * 0xc2b2ae35u;
  return h ^ (h >> 16u);
}
highp vec4 hash4(highp ivec2 cell, int wrap, highp uint seed) {
  highp ivec2 c = ((cell % wrap) + wrap) % wrap;
  highp uint a = hashU(uvec2(c), seed);
  highp uint b = hashU(uvec2(c), seed + 71u);
  return vec4(float(a & 0xffffu), float(a >> 16u), float(b & 0xffffu), float(b >> 16u)) / 65535.0;
}
highp float gradNoise(highp vec2 p, int wrap, highp uint seed) {
  highp vec2 i = floor(p);
  highp vec2 f = p - i;
  highp vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  highp ivec2 c = ivec2(i);
  highp vec4 a = hash4(c, wrap, seed), b = hash4(c + ivec2(1, 0), wrap, seed);
  highp vec4 d = hash4(c + ivec2(0, 1), wrap, seed), e = hash4(c + ivec2(1, 1), wrap, seed);
  highp float na = dot(a.xy * 2.0 - 1.0, f);
  highp float nb = dot(b.xy * 2.0 - 1.0, f - vec2(1.0, 0.0));
  highp float nd = dot(d.xy * 2.0 - 1.0, f - vec2(0.0, 1.0));
  highp float ne = dot(e.xy * 2.0 - 1.0, f - vec2(1.0, 1.0));
  return mix(mix(na, nb, u.x), mix(nd, ne, u.x), u.y) * 1.3;
}
`;
