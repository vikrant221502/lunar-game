/** Mean lunar radius in metres. */
export const MOON_RADIUS = 1737400;

/** How far the surface falls away below the tangent plane at horizontal distance d. */
export const CURVATURE_GLSL = /* glsl */`
highp float horizonDrop(highp vec2 fromCamera) {
  return dot(fromCamera, fromCamera) * ${(0.5 / MOON_RADIUS).toExponential(9)};
}
`;
