/** Geometric specular anti-aliasing (Tokuyoshi & Kaplanyan): widen the lobe by normal variance. */
export const SPECULAR_AA_GLSL = /* glsl */`
float filteredAlpha2(float roughness, vec3 n) {
  vec3 dx = dFdx(n), dy = dFdy(n);
  float variance = 0.25 * (dot(dx, dx) + dot(dy, dy));
  float alpha = roughness * roughness;
  return clamp(alpha * alpha + min(2.0 * variance, 0.18), 0.0, 1.0);
}
`;
