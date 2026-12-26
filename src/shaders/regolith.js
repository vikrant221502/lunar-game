import { CONTACT_GLSL } from './rover.js';
import { CURVATURE_GLSL } from './common/curvature.js';
import { NOISE_GLSL } from './common/noise.js';
import { BRDF_GLSL } from './common/brdf.js';
import { SPECULAR_AA_GLSL } from './common/specularAA.js';
import { TRIPLANAR_GLSL } from './common/triplanar.js';
import { POM_GLSL } from './common/pom.js';
import { CAVITY_AO_GLSL } from './common/cavityAO.js';
import { LAMPS_GLSL } from './common/lamps.js';
import { CAMP_SHADOW_GLSL, SUN_SHADOW_GLSL } from './common/sunShadow.js';
import { OUTPUT_GLSL } from './common/output.js';
import { GROUND_MEAN, GROUND_SPAN, GROUND_TILE } from './detailBake.js';

/**
 * One instance per chunk. aChunk = (render-space x, z, size, texture layer). Vertices slide onto
 * the parent LOD's surface before the switch distance, so LOD changes neither pop nor crack.
 */
export const TERRAIN_VERT = /* glsl */`
precision highp float;
precision highp sampler2DArray;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform highp sampler2DArray uHeights;
uniform highp vec3 uEye;
#ifndef SHADOW_CASTER
uniform highp mat4 uShadowMatrix;
out highp vec3 vPos;
out highp vec3 vTile;
out highp vec3 vShadow;
out float vMorph;
out float vOpen;
#endif
in vec4 aGrid;
in vec4 aChunk;
${CURVATURE_GLSL}
void main() {
  float size = aChunk.z;
  vec2 local = aGrid.xy / float(SEGMENTS);
  vec4 h = texelFetch(uHeights, ivec3(ivec2(aGrid.xy), int(aChunk.w + 0.5)), 0);
  vec2 xz = aChunk.xy + local * size;
  float d = distance(vec3(xz.x, h.x, xz.y), uEye);
  float morph = clamp((d / (size * SPLIT) - 1.45) / 0.5, 0.0, 1.0);
  float y = mix(h.x, h.y, morph);
#ifdef SHADOW_CASTER
  gl_Position = projectionMatrix * viewMatrix * vec4(xz.x, y - aGrid.z * size * 0.02, xz.y, 1.0);
#else
  vPos = vec3(xz.x, y, xz.y);
  vTile = vec3((local * float(SEGMENTS * 2) + float(APRON)) / float(TILE), aChunk.w);
  vMorph = morph;
  vOpen = h.z;
  vShadow = (uShadowMatrix * vec4(vPos + vec3(0.0, 0.012, 0.0), 1.0)).xyz;
  float drop = horizonDrop(xz - uEye.xz) + aGrid.z * size * 0.02;
  gl_Position = projectionMatrix * viewMatrix * vec4(xz.x, y - drop, xz.y, 1.0);
#endif
}
`;

/**
 * Precision: world positions, tile coordinates and derivatives are highp. Everything photometric
 * is mediump, so intermediate values are kept inside +-65504 and away from tiny denominators.
 */
export const REGOLITH_FRAG = /* glsl */`
precision mediump float;
precision mediump sampler2DArray;
uniform mediump sampler2DArray uShade;
uniform mediump sampler2D uGround;
uniform mediump sampler2D uFractal;
uniform highp mat4 uShadowMatrix;
uniform highp vec3 uEye;
uniform vec3 uSunDir;
uniform float uSunTan;
uniform vec3 uSunRadiance;
uniform vec3 uBounceRadiance;
uniform vec3 uEarthDir;
uniform vec3 uEarthRadiance;
uniform highp vec3 uCamp;                       // render-space x, z of the lander, radius it swept
in highp vec3 vPos;
in highp vec3 vTile;
in highp vec3 vShadow;
in float vMorph;
in float vOpen;
out vec4 outColor;
#define TOP_FRACTION ${(1 - GROUND_MEAN).toFixed(3)}
${NOISE_GLSL}
${BRDF_GLSL}
${SPECULAR_AA_GLSL}
${TRIPLANAR_GLSL}
${POM_GLSL}
${CAVITY_AO_GLSL}
${SUN_SHADOW_GLSL}
${CAMP_SHADOW_GLSL}
${LAMPS_GLSL}
${CONTACT_GLSL}
${OUTPUT_GLSL}

const float GROUND_SCALE = ${(1 / GROUND_TILE).toFixed(4)};

/** Two octaves of the scale-free map, chosen by distance and cross-faded: detail never runs out. */
vec4 fractalDetail(highp vec2 p, highp vec2 dx, highp vec2 dy, float dist, out highp float scale) {
  highp float octave = clamp(log2(dist * 1.3), 4.0, 12.0);
  highp float k = floor(octave);
  scale = exp2(-k);
  vec4 fine = textureGrad(uFractal, p * scale + 0.37, dx * scale, dy * scale);
  vec4 coarse = textureGrad(uFractal, p * scale * 0.5 + 0.11, dx * scale * 0.5, dy * scale * 0.5);
  float f = smoothstep(0.0, 1.0, octave - k);
  return mix(fine, coarse, f);
}

/** Sparse glass spherules: a random mirror facet per 2.5 mm cell, lit only when it lines up. */
float glassGlints(highp vec2 p, float footprint, vec3 h) {
  highp vec2 cell = floor(p * 400.0);
  highp uint a = hashU(uvec2(ivec2(cell) + 0x400000), 977u);
  if ((a & 63u) != 0u) return 0.0;
  vec3 facet = vec3(float((a >> 6u) & 1023u), 0.0, float((a >> 16u) & 1023u)) / 1023.0;
  facet = normalize(vec3(facet.x * 1.6 - 0.8, 1.0, facet.z * 1.6 - 0.8));
  float align = max(dot(facet, h), 0.0);
  highp vec2 q = fract(p * 400.0) - 0.5;
  float core = 1.0 - smoothstep(0.1, 0.5, length(q));
  return smoothstep(0.990, 0.9995, align) * core * (1.0 - smoothstep(0.5, 1.4, footprint * 400.0));
}

void main() {
  highp vec3 toEye = uEye - vPos;
  highp float distH = length(toEye);
  float dist = min(distH, 60000.0);
  vec3 V = vec3(toEye / distH);
  highp vec3 px = dFdx(vPos), py = dFdy(vPos);

  highp vec4 shade = texture(uShade, vTile, vMorph);
  vec2 macro = shade.xy;
  vec3 N = normalize(vec3(-macro.x, 1.0, -macro.y));
  vec3 weights = triplanarWeights(N);

  // ---- Detail relief -------------------------------------------------------------------------
  float nearWeight = 1.0 - smoothstep(8.0, 20.0, dist);
  float farWeight = smoothstep(5.0, 18.0, dist);
  float grainWeight = 1.0 - smoothstep(3.0, 10.0, dist);
  vec3 gradient = vec3(0.0);
  float horizon = 0.0;
  float cavity = 1.0;
  float relief = 0.0;
  highp vec2 ground = vPos.xz;

  if (nearWeight > 0.0) {
    highp vec2 dx = px.xz * GROUND_SCALE, dy = py.xz * GROUND_SCALE;
    float pomFade = 1.0 - smoothstep(6.0, 8.0, dist);
    if (pomFade > 0.0) {
      vec3 sheared = vec3(V.x, V.y - dot(macro, V.xz), V.z);
      ground += parallaxOffset(uGround, vPos.xz, dx, dy, GROUND_SCALE, sheared, ${GROUND_SPAN.toFixed(3)}, pomFade);
    }
    vec4 g = textureGrad(uGround, ground * GROUND_SCALE, dx, dy);
    vec2 s = decodeSlope(g);
    relief = (g.a - ${GROUND_MEAN.toFixed(3)}) * nearWeight;
    horizon = g.b * HORIZON_SCALE * nearWeight;
    cavity = mix(1.0, detailCavity(g.a, ${GROUND_MEAN.toFixed(3)}, g.b * HORIZON_SCALE), nearWeight);
    if (grainWeight > 0.0) {
      // Rotated and shrunk by an integer lattice matrix, so it still tiles across origin shifts.
      highp vec2 q = vec2(ground.x * 1.25 - ground.y * 0.75, ground.x * 0.75 + ground.y * 1.25);
      highp vec2 qx = vec2(px.x * 1.25 - px.z * 0.75, px.x * 0.75 + px.z * 1.25);
      highp vec2 qy = vec2(py.x * 1.25 - py.z * 0.75, py.x * 0.75 + py.z * 1.25);
      vec2 r = decodeSlope(textureGrad(uGround, q, qx, qy));
      s += vec2(r.x * 0.857 + r.y * 0.514, -r.x * 0.514 + r.y * 0.857) * 0.55 * grainWeight;
    }
    gradient += vec3(s.x, 0.0, s.y) * nearWeight * weights.y;
    if (weights.y < 0.99) {
      gradient += sideGradient(uGround, vPos, px, py, GROUND_SCALE, weights) * nearWeight;
    }
  }
  if (farWeight > 0.0) {
    highp float scale;
    vec4 f = fractalDetail(vPos.xz, px.xz, py.xz, dist, scale);
    gradient += vec3(decodeSlope(f).x, 0.0, decodeSlope(f).y) * farWeight * weights.y;
    horizon = max(horizon, f.b * HORIZON_SCALE * farWeight);
    cavity *= mix(1.0, detailCavity(f.a, 0.4, f.b * HORIZON_SCALE), farWeight);
    if (weights.y < 0.99) {
      gradient += sideGradient(uFractal, vPos, px, py, scale, weights) * farWeight;
    }
  }
  // The descent engine blew loose fines away: smoother, brighter soil with faint radial scour.
  highp vec2 fromCamp = vPos.xz - uCamp.xy;
  float swept = 0.0;
  if (dot(fromCamp, fromCamp) < uCamp.z * uCamp.z) {
    float r = float(length(fromCamp));
    highp float bearing = atan(fromCamp.y, fromCamp.x);
    float streak = 0.5 + 0.25 * sin(float(bearing) * 23.0 + 2.0 * sin(float(bearing) * 5.0)) + 0.25 * sin(float(bearing) * 57.0 + r * 0.3);
    swept = (1.0 - smoothstep(uCamp.z * 0.25, uCamp.z, r)) * mix(streak, 1.0, 0.45 * (1.0 - smoothstep(0.0, 4.0, r)));
    gradient *= 1.0 - 0.45 * swept;
    horizon *= 1.0 - 0.4 * swept;
  }
  vec3 n = perturbNormal(N, gradient);

  // ---- Sun visibility: crater-scale trace, near shadow map, then grain-scale horizon ----------
  float edge = clamp(fwidth(shade.z), 0.03, 1.5);
  float sun = smoothstep(-0.7 * edge, 0.7 * edge, shade.z);
  // Follow the parallax down the view ray, so cast shadows drape over gravel.
  highp float slide = length(ground - vPos.xz) / max(length(toEye.xz) / distH, 0.08);
  sun *= sunShadow(vShadow - mat3(uShadowMatrix) * (toEye / distH) * slide);
  sun *= campShadow(vPos);
  float footprint = float(max(length(px), length(py)));
  float sunSlope = uSunTan - macro.x;
  float soft = 0.025 + 0.22 * smoothstep(0.004, 0.012, footprint / max(dist, 1.0));
  float micro = 1.0 - smoothstep(-soft, soft, horizon - sunSlope);
  sun *= mix(1.0, micro, weights.y);

  // ---- Photometry ----------------------------------------------------------------------------
  vec3 albedo = vec3(0.345, 0.327, 0.302) * clamp(shade.w, 0.6, 1.6) * (1.0 + clamp(relief, -0.3, 0.6) * 0.35) * (1.0 + 0.16 * swept);
  float mu = max(dot(n, V), 0.04);
  float mu0 = dot(n, uSunDir);
  float open = clamp(vOpen, 0.0, 1.0);
  // Derivatives must be taken outside the branch.
  float alpha2 = filteredAlpha2(mix(0.92, 1.0, clamp(0.5 - relief, 0.0, 1.0)), n);
  vec3 color = vec3(0.0);
  if (mu0 > 0.0 && sun > 0.0) {
    color = hapkeRegolith(albedo, mu0, mu, dot(uSunDir, V)) * uSunRadiance;
    vec3 H = normalize(uSunDir + V);
    float fresnel = 0.04 + 0.96 * pow(1.0 - max(dot(H, V), 0.0), 5.0);
    float spec = ggxSpecular(max(dot(n, H), 0.0), mu, mu0, alpha2) * fresnel * mu0 * 0.12;
    if (dist < 7.0) spec += glassGlints(ground, footprint, H) * 0.22 * (1.0 - smoothstep(4.0, 7.0, dist));
    color += spec * uSunRadiance;
    color *= sun;
  }
  // Sunlit ground lights whatever faces it: undersides, and crater walls opposite the lit one.
  float facing = 0.5 - 0.5 * n.y;
  float towardLitWall = 0.5 - 0.5 * dot(n.xz, uSunDir.xz);
  vec3 indirect = uBounceRadiance * (0.30 + facing * 2.2 * (0.55 + 0.9 * towardLitWall) + (1.0 - open) * (0.35 + 0.65 * towardLitWall));
  indirect += uEarthRadiance * max(dot(n, uEarthDir), 0.0) * open;
  color += albedo * (indirect * cavity + lampLight(vPos, n));

  outColor = vec4(encodeRadiance(color * underWheels(vPos)), 1.0);
}
`;

export const DEPTH_ONLY_FRAG = /* glsl */`
precision mediump float;
out vec4 outColor;
void main() { outColor = vec4(1.0); }
`;
