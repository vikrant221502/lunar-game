import { ENVIRONMENT_GLSL } from './common/environment.js';

/** Glass is a shallow asphere. The reflection uses the existing roughness-filtered sky/soil IBL;
 * no second camera, depth copy, or broad bright-pass bloom. */
export const VISOR_GLSL = /* glsl */`
uniform bool uVisor;
uniform mediump mat3 uHeadToWorld;
uniform mediump sampler2D uScuff;
uniform mediump vec2 uViewSpan;
${ENVIRONMENT_GLSL}

vec3 visorGlass(vec3 radiance, highp vec2 at, highp vec2 sunDelta, float strength) {
  vec2 p = vec2(at * 2.0 - 1.0);
  vec2 q = p * vec2(1.0, 0.969);
  float radial = dot(q * q, q * q);
  float rim = smoothstep(0.51, 1.60, radial);
  if (rim > 0.0) {
    vec3 ray = normalize(vec3(p * uViewSpan, -1.0));
    vec3 normal = normalize(vec3(-q * (0.38 + 0.24 * rim), 1.0));
    // Incidence relative to a tangent plane at the edge of the pressure bubble.
    float cosine = sqrt(max(0.0, 1.0 - min(1.0, radial * 0.68)));
    float fresnel = 0.038 + 0.962 * pow(1.0 - cosine, 5.0);
    vec3 reflection = environment(normalize(uHeadToWorld * reflect(ray, normal)), 0.13);
    vec3 coating = mix(vec3(0.12, 0.205, 0.23), vec3(0.46, 0.304, 0.15), rim);
    radiance *= 1.0 - rim * (0.094 + 0.46 * fresnel);
    radiance += (reflection * 0.215 + coating * 0.097) * rim * (0.102 + fresnel);
    float gasket = smoothstep(1.21, 1.53, radial);
    float line = 1.0 - smoothstep(0.0, 0.012, abs(radial - 1.188));
    radiance = mix(radiance + (0.021 + reflection * 0.09) * line, vec3(0.006, 0.007, 0.008), gasket * 0.89);
  }
  // The exposure meter already measures the *unobstructed* solar disc. Also gate by the
  // angle of the head so a filtered value cannot light scratches after turning away.
  if (strength > 0.0001) {
    highp vec2 glass = (at - 0.5) * vec2(1.0, min(1.0, 1.65 / uAspect));
    vec2 scatter = texture(uScuff, glass * (0.94 + 0.02 * radial) + 0.5).rg;
    float d2 = float(dot(sunDelta, sunDelta));
    float phase = 1.0 / (1.0 + 10.0 * d2);
    float halo = 1.0 / (1.0 + 61.0 * d2);
    vec3 warm = vec3(1.0, 0.824, 0.578);
    float streak = scatter.r * (0.119 + 0.61 * halo) + scatter.g * (0.21 + 0.73 * halo);
    radiance += warm * strength * (phase * (0.77 * streak + 0.0035) + 0.017 * halo);
  }
  return radiance;
}
`;
