import { BRDF_GLSL } from './common/brdf.js';
import { CURVATURE_GLSL } from './common/curvature.js';
import { ENVIRONMENT_GLSL } from './common/environment.js';
import { LAMPS_GLSL } from './common/lamps.js';
import { OUTPUT_GLSL } from './common/output.js';
import { CAMP_SHADOW_GLSL, SUN_SHADOW_GLSL } from './common/sunShadow.js';
import { TRIPLANAR_GLSL } from './common/triplanar.js';

/** aPlace = render-space centre, radius. aPose = yaw, height squash, shape, terrain shadow height. */
export const BOULDER_VERT = /* glsl */`
precision highp float;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform highp sampler2D uShapes;               // two rows per shape: position, normal
in float aVertex;
in vec4 aPlace;
in vec4 aPose;
#ifndef SHADOW_CASTER
uniform highp vec3 uEye;
uniform highp mat4 uShadowMatrix;
out highp vec3 vPos;
out highp vec3 vShadow;
out highp vec3 vLocal;
out vec3 vNormal;
out vec3 vLocalNormal;
out vec2 vTurn;
out float vSeed;
out float vBury;
out float vLit;
${CURVATURE_GLSL}
#endif
void main() {
  int row = int(aPose.z + 0.5) * 2, column = int(aVertex + 0.5);
  vec3 p = texelFetch(uShapes, ivec2(column, row), 0).xyz;
  float c = cos(aPose.x), s = sin(aPose.x);
  p.y *= aPose.y;
  vec3 r = vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x);
  vec3 world = aPlace.xyz + r * aPlace.w;
#ifndef SHADOW_CASTER
  vec3 n = texelFetch(uShapes, ivec2(column, row + 1), 0).xyz;
  n = normalize(vec3(n.x, n.y / aPose.y, n.z));
  vPos = world;
  vLocal = p * aPlace.w;
  vLocalNormal = n;
  vNormal = vec3(c * n.x + s * n.z, n.y, c * n.z - s * n.x);
  vTurn = vec2(c, s);
  vSeed = fract(aPose.x * 7.13) * 8.0;
  vBury = r.y * aPlace.w + aPlace.w * aPose.y * 0.42;   // metres above the soil line
  vLit = world.y - (aPlace.y + aPose.w);
  vShadow = (uShadowMatrix * vec4(world + vNormal * (0.034 + 0.012 * aPlace.w), 1.0)).xyz;
  world.y -= horizonDrop(world.xz - uEye.xz);
#endif
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`;

export const BOULDER_FRAG = /* glsl */`
precision mediump float;
uniform mediump sampler2D uRock;
uniform highp vec3 uEye;
uniform vec3 uSunDir;
uniform vec3 uSunRadiance;
uniform vec3 uBounceRadiance;
in highp vec3 vPos;
in highp vec3 vShadow;
in highp vec3 vLocal;
in vec3 vNormal;
in vec3 vLocalNormal;
in vec2 vTurn;
in float vSeed;
in float vBury;
in float vLit;
out vec4 outColor;
${BRDF_GLSL}
${TRIPLANAR_GLSL}
${SUN_SHADOW_GLSL}
${CAMP_SHADOW_GLSL}
${LAMPS_GLSL}
${ENVIRONMENT_GLSL}
${OUTPUT_GLSL}
void main() {
  vec3 V = vec3(normalize(uEye - vPos));
  vec3 N = normalize(vNormal), local = normalize(vLocalNormal);
  highp vec3 q = vLocal + vSeed;
  highp vec3 px = dFdx(vLocal), py = dFdy(vLocal);
  vec3 w = triplanarWeights(local);
  // Two scales: fractures across the block, and crystalline tooth close up.
  const float broad = 0.55, fine = 2.9;
  vec4 a = textureGrad(uRock, q.zy * broad, px.zy * broad, py.zy * broad);
  vec4 b = textureGrad(uRock, q.xz * broad, px.xz * broad, py.xz * broad);
  vec4 c = textureGrad(uRock, q.xy * broad, px.xy * broad, py.xy * broad);
  vec2 sa = decodeSlope(a), sb = decodeSlope(b), sc = decodeSlope(c);
  float height = dot(vec3(a.a, b.a, c.a), w);
  vec3 g = w.x * vec3(0.0, sa.y, sa.x) + w.y * vec3(sb.x, 0.0, sb.y) + w.z * vec3(sc, 0.0);
  sa = decodeSlope(textureGrad(uRock, q.zy * fine, px.zy * fine, py.zy * fine));
  sb = decodeSlope(textureGrad(uRock, q.xz * fine, px.xz * fine, py.xz * fine));
  sc = decodeSlope(textureGrad(uRock, q.xy * fine, px.xy * fine, py.xy * fine));
  g += 0.55 * (w.x * vec3(0.0, sa.y, sa.x) + w.y * vec3(sb.x, 0.0, sb.y) + w.z * vec3(sc, 0.0));
  vec3 turned = vec3(vTurn.x * g.x + vTurn.y * g.z, g.y, vTurn.x * g.z - vTurn.y * g.x);

  // Soil lies on ledges and is banked against the foot.
  float soil = max(smoothstep(0.72, 0.95, N.y) * smoothstep(0.62, 0.42, height), 1.0 - smoothstep(0.0, 0.07, vBury + 0.06 * (height - 0.5)));
  vec3 n = perturbNormal(N, turned * (0.9 - 0.6 * soil));
  float crack = smoothstep(0.40, 0.18, height);
  vec3 albedo = mix(vec3(0.43, 0.415, 0.39) * (0.72 + 0.56 * height), vec3(0.345, 0.327, 0.302), soil);
  float ao = (1.0 - 0.65 * crack) * (0.4 + 0.6 * smoothstep(0.0, 0.35, vBury));

  float mu0 = dot(n, uSunDir);
  vec3 color = vec3(0.0);
  if (mu0 > 0.0 && dot(N, uSunDir) > -0.03) {
    float sun = sunShadow(vShadow) * campShadow(vPos) * smoothstep(-0.04, 0.04, vLit) * (1.0 - 0.4 * crack);
    color = hapkeRegolith(albedo, mu0, max(dot(n, V), 0.05), dot(uSunDir, V)) * uSunRadiance * sun;
  }
  vec3 around = environment(n, 1.0) * (vLit > -0.1 ? 1.0 : 0.45) + uBounceRadiance * 0.18;
  color += albedo * (around * ao + lampLight(vPos, n));
  outColor = vec4(encodeRadiance(color), 1.0);
}
`;
