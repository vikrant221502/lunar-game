/**
 * Detail maps store (dh/du, dh/dv, sun horizon, height). Projections are combined as surface
 * gradients (Mikkelsen), which stays correct at any slope and never stretches. The top
 * projection carries the Sun-aligned horizon channel; side projections are fetched only where
 * the ground is steep enough to need them.
 */
export const TRIPLANAR_GLSL = /* glsl */`
const float SLOPE_SCALE = 4.0;
const float HORIZON_SCALE = 2.0;

vec2 decodeSlope(vec4 t) { return (t.xy - 0.50196) * SLOPE_SCALE; }

vec3 triplanarWeights(vec3 n) {
  vec3 w = max(abs(n) - 0.35, 0.0);
  w = w * w * w;
  return w / (w.x + w.y + w.z);
}
/** Gradient contributed by the two side projections. */
vec3 sideGradient(mediump sampler2D map, highp vec3 p, highp vec3 px, highp vec3 py, highp float scale, vec3 w) {
  vec3 g = vec3(0.0);
  if (w.x > 0.01) {
    vec2 s = decodeSlope(textureGrad(map, p.zy * scale, px.zy * scale, py.zy * scale));
    g += w.x * vec3(0.0, s.y, s.x);
  }
  if (w.z > 0.01) {
    vec2 s = decodeSlope(textureGrad(map, p.xy * scale, px.xy * scale, py.xy * scale));
    g += w.z * vec3(s.x, s.y, 0.0);
  }
  return g;
}
vec3 perturbNormal(vec3 n, vec3 gradient) {
  return normalize(n - (gradient - n * dot(gradient, n)));
}
`;
