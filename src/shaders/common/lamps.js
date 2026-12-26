/** Camp pair 0–1, LRV pair 2–3, independent EVA lamp 4. */
export const MAX_LAMPS = 5;

/** Man-made lights. No air means no visible beams: only the surfaces they strike light up. */
export const LAMPS_GLSL = /* glsl */`
uniform highp vec4 uLampPos[${MAX_LAMPS}];     // render-space position, reach in metres (0 = off)
uniform vec4 uLampDir[${MAX_LAMPS}];           // direction, cosine of the cone's edge
uniform vec3 uLampColor[${MAX_LAMPS}];
vec3 lampLight(highp vec3 p, vec3 n) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < ${MAX_LAMPS}; i++) {
    highp vec4 lamp = uLampPos[i];
    highp vec3 to = lamp.xyz - p;
    highp float d2 = dot(to, to);
    if (d2 >= lamp.w * lamp.w) continue;
    vec3 l = vec3(to * inversesqrt(max(d2, 1e-4)));
    float edge = uLampDir[i].w;
    float cone = smoothstep(edge, mix(edge, 1.0, 0.45), dot(-l, uLampDir[i].xyz));
    float window = 1.0 - float(d2 / (lamp.w * lamp.w));
    sum += uLampColor[i] * (cone * max(dot(n, l), 0.0) * window * window / (float(d2) + 0.35));
  }
  return sum;
}
`;
