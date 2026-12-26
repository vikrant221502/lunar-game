import { FINISH_GLSL, HARDWARE_GLSL, POSE_GLSL, RIG_GLSL } from './rover.js';
import { BRDF_GLSL } from './common/brdf.js';
import { CURVATURE_GLSL } from './common/curvature.js';
import { ENVIRONMENT_GLSL } from './common/environment.js';
import { LAMPS_GLSL } from './common/lamps.js';
import { OUTPUT_GLSL } from './common/output.js';
import { SPECULAR_AA_GLSL } from './common/specularAA.js';
import { CAMP_SHADOW_GLSL, SUN_SHADOW_GLSL } from './common/sunShadow.js';
import { TRIPLANAR_GLSL } from './common/triplanar.js';

/**
 * Manufactured things: painted metal, bare metal, film, cloth and lit lenses in one material, so a
 * whole machine is one draw. aBase = sqrt(colour), roughness. aSurface = metalness, crumple, glow,
 * open sky fraction.
 */
export const OBJECT_VERT = /* glsl */`
precision highp float;
uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
in vec3 position;
${RIG_GLSL}
#ifndef SHADOW_CASTER
uniform highp vec3 uEye;
uniform highp mat4 uShadowMatrix;
in vec3 normal;
in vec4 aBase;
in vec4 aSurface;
out highp vec3 vPos;
out highp vec3 vLocal;
out highp vec3 vShadow;
out vec3 vNormal;
out vec3 vLocalNormal;
out vec4 vBase;
out vec4 vSurface;
${CURVATURE_GLSL}
#endif
void main() {
  vec4 localPosition = vec4(position, 1.0);
#ifndef SHADOW_CASTER
  vec3 objectNormal = normal;
#endif
  ${POSE_GLSL}
  vec4 world = modelMatrix * localPosition;
#ifndef SHADOW_CASTER
  vPos = world.xyz;
  vLocal = localPosition.xyz;
  vLocalNormal = objectNormal;
  vNormal = mat3(modelMatrix) * objectNormal;
  vBase = vec4(aBase.rgb * aBase.rgb, aBase.a);
  vSurface = aSurface;
  vShadow = (uShadowMatrix * vec4(world.xyz + normalize(vNormal) * 0.02, 1.0)).xyz;
  world.y -= horizonDrop(world.xz - uEye.xz);
#endif
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

export const OBJECT_FRAG = /* glsl */`
precision mediump float;
uniform highp mat4 modelMatrix;
uniform mediump sampler2D uFoil;
uniform highp vec3 uEye;
uniform vec3 uSunDir;
uniform vec3 uSunRadiance;
uniform float uDust;                           // how far up the soil has climbed, metres
in highp vec3 vPos;
in highp vec3 vLocal;
in highp vec3 vShadow;
in vec3 vNormal;
in vec3 vLocalNormal;
in vec4 vBase;
in vec4 vSurface;
out vec4 outColor;
${HARDWARE_GLSL}
${BRDF_GLSL}
${SPECULAR_AA_GLSL}
${TRIPLANAR_GLSL}
${SUN_SHADOW_GLSL}
${CAMP_SHADOW_GLSL}
${LAMPS_GLSL}
${ENVIRONMENT_GLSL}
${OUTPUT_GLSL}
void main() {
  vec3 V = vec3(normalize(uEye - vPos));
  vec3 N = normalize(vNormal), local = normalize(vLocalNormal);
  float side = gl_FrontFacing ? 1.0 : -1.0;
  N *= side;
  // Creases are fixed to the object, so they turn with it.
  highp vec3 px = dFdx(vLocal), py = dFdy(vLocal);
  vec3 w = triplanarWeights(local);
  const float scale = 0.42;
  vec3 g = sideGradient(uFoil, vLocal, px, py, scale, w);
  vec2 top = decodeSlope(textureGrad(uFoil, vLocal.xz * scale, px.xz * scale, py.xz * scale));
  g += vec3(top.x, 0.0, top.y) * w.y;
  vec3 n = perturbNormal(N, mat3(modelMatrix) * g * (vSurface.y * 0.85 + 0.012));
  float nv = max(dot(n, V), 0.03);

  float metal = vSurface.x, open = vSurface.w;
  // Fines cling to whatever stands in the soil.
  float dust = uDust > 0.0 ? 0.8 * (1.0 - smoothstep(0.0, uDust, float(vLocal.y) + 0.12 * (g.x + g.y))) : 0.0;
  vec3 base = mix(vBase.rgb, vec3(0.19, 0.18, 0.165), dust);
  metal *= 1.0 - dust;
  float rough = mix(vBase.a, 0.95, dust);
  float emission = vSurface.z;
  ${FINISH_GLSL}
  vec3 diffuse = base * (1.0 - metal);
  vec3 f0 = mix(vec3(0.04), base, metal);
  float alpha2 = filteredAlpha2(max(rough, 0.09), n);

  vec3 color = vec3(0.0);
  float nl = dot(n, uSunDir);
  if (nl > 0.0 && dot(N, uSunDir) > -0.05) {
    float sun = sunShadow(vShadow) * campShadow(vPos + N * 0.035);
    if (sun > 0.0) {
      vec3 H = normalize(uSunDir + V);
      vec3 F = f0 + (1.0 - f0) * pow(1.0 - max(dot(H, V), 0.0), 5.0);
      vec3 spec = F * min(ggxSpecular(max(dot(n, H), 0.0), nv, nl, alpha2) * 3.14159, 60.0);
      color = (diffuse * (1.0 - F) + spec) * nl * sun * uSunRadiance;
    }
  }
  vec2 ab = envBrdf(rough, nv);
  vec3 mirror = reflect(-V, n);
  color += diffuse * environment(n, 1.0) * open;
  color += (f0 * ab.x + ab.y) * environment(mirror, rough) * mix(open, 1.0, 0.35);
  color += (diffuse + f0 * 0.3) * lampLight(vPos, n);
  color += vBase.rgb * emission * 26.0;
  outColor = vec4(encodeRadiance(color), 1.0);
}
`;
