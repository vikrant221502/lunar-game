/**
 * Analytical occlusion. Crater bowls arrive as an exact open-sky fraction from the height
 * generator; this adds grain-scale cavities from the detail height, with no screen-space pass.
 */
export const CAVITY_AO_GLSL = /* glsl */`
float detailCavity(float height, float meanHeight, float horizon) {
  float pit = clamp((meanHeight - height) * 3.0, 0.0, 1.0);
  return (1.0 - 0.45 * pit) * (1.0 - 0.35 * clamp(horizon, 0.0, 1.0));
}
`;
