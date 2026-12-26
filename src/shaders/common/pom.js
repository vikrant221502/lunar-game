/**
 * Parallax occlusion mapping against the ground map's height channel. `view` points from the
 * surface to the eye, already sheared by the macro slope so y is height above the local plane.
 * Returns the displaced offset in metres.
 */
export const POM_GLSL = /* glsl */`
highp vec2 parallaxOffset(mediump sampler2D map, highp vec2 p, highp vec2 dx, highp vec2 dy,
                          highp float scale, vec3 view, float depth, float fade) {
  float up = max(view.y, 0.12);
  float steps = mix(float(POM_STEPS), 6.0, clamp(view.y * 1.1 - 0.1, 0.0, 1.0));
  highp vec2 stride = -view.xz / up * depth * fade / steps;
  float layer = 1.0 / steps;
  float ray = 1.0;
  highp vec2 at = p - stride * steps * TOP_FRACTION;
  // The march needs only height, so it skips anisotropic filtering: up to 8x fewer texel reads.
  highp float texel = sqrt(max(length(dx) * length(dy), 1e-12)) * float(textureSize(map, 0).x);
  highp float lod = max(log2(texel), 0.0);
  float height = textureLod(map, at * scale, lod).a;
  float lastGap = ray - height;
  for (int i = 0; i < POM_STEPS; i++) {
    if (height >= ray || float(i) >= steps) break;
    lastGap = ray - height;
    at += stride;
    ray -= layer;
    height = textureLod(map, at * scale, lod).a;
  }
  float overshoot = max(height - ray, 0.0);
  return at - stride * (overshoot / max(overshoot + lastGap, 1e-3)) - p;
}
`;
