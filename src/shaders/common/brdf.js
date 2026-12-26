/**
 * Hapke photometry for a dark, porous powder.
 *
 *   r = (w / 4) * mu0 / (mu0 + mu) * [ (1 + B(g)) P(g) + H(mu0) H(mu) - 1 ]
 *
 * Lommel-Seeliger geometry is what keeps lunar soil flat and matte with no limb darkening, P is
 * its strong backscatter, and B is the opposition surge seen around an astronaut's own shadow.
 */
export const BRDF_GLSL = /* glsl */`
float hapkeH(float mu, float gamma) {
  return (1.0 + 2.0 * mu) / (1.0 + 2.0 * mu * gamma);
}
/** cosPhase is 1 when the Sun is exactly behind the viewer. Includes the cosine term. */
vec3 hapkeRegolith(vec3 w, float mu0, float mu, float cosPhase) {
  const float b = 0.27;
  const float surge = 0.85;
  const float surgeWidth = 0.055;
  float p = (1.0 - b * b) / pow(1.0 - 2.0 * b * cosPhase + b * b, 1.5);
  float tanHalf = sqrt(max(0.0, 1.0 - cosPhase) / max(0.004, 1.0 + cosPhase));
  float B = surge / (1.0 + tanHalf / surgeWidth);
  vec3 gamma = sqrt(1.0 - w);
  vec3 multiple = vec3(
    hapkeH(mu0, gamma.r) * hapkeH(mu, gamma.r),
    hapkeH(mu0, gamma.g) * hapkeH(mu, gamma.g),
    hapkeH(mu0, gamma.b) * hapkeH(mu, gamma.b)) - 1.0;
  return w * 0.25 * (mu0 / max(0.02, mu0 + mu)) * ((1.0 + B) * p + multiple);
}
/** GGX lobe for the faint sheen of glassy agglutinates. alpha2 is roughness^4. */
float ggxSpecular(float nh, float nv, float nl, float alpha2) {
  float d = nh * nh * (alpha2 - 1.0) + 1.0;
  float vis = 0.5 / max(0.02, mix(2.0 * nl * nv, nl + nv, sqrt(alpha2)));
  return alpha2 / (3.14159 * d * d) * vis;
}
`;
