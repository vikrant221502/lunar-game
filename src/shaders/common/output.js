/**
 * Scene radiance encoding. With half-float targets this is the identity. Without them the scene
 * goes to RGBA8 with a square-root curve over [0, LDR_RANGE], which keeps shadows usable.
 */
export const LDR_RANGE = 12;
export const OUTPUT_GLSL = /* glsl */`
#ifdef LDR_TARGET
vec3 encodeRadiance(vec3 c) { return sqrt(clamp(c / ${LDR_RANGE.toFixed(1)}, 0.0, 1.0)); }
vec3 decodeRadiance(vec3 c) { return c * c * ${LDR_RANGE.toFixed(1)}; }
#else
vec3 encodeRadiance(vec3 c) { return min(c, vec3(4096.0)); }
vec3 decodeRadiance(vec3 c) { return c; }
#endif
`;
