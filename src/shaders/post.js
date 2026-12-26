import { VISOR_GLSL } from './visor.js';
import { OUTPUT_GLSL } from './common/output.js';

/** log2(exposure) is stored in 16 bits over this range so metering works on any RGBA8 target. */
const PACK = /* glsl */`
const highp float EV_MIN = -8.0;
const highp float EV_RANGE = 16.0;
highp float unpackEv(highp vec4 t) {
  return (t.r * 255.0 * 256.0 + t.g * 255.0) / 65535.0 * EV_RANGE + EV_MIN;
}
highp vec2 packEv(highp float ev) {
  highp float v = floor(clamp((ev - EV_MIN) / EV_RANGE, 0.0, 1.0) * 65535.0 + 0.5);
  highp float hi = floor(v / 256.0);
  return vec2(hi, v - hi * 256.0) / 255.0;
}
`;

/**
 * 1x1 light meter. Centre-weighted average of the frame, adapted over time the way a camera
 * operator would: quick to stop down, slow to open up. Also measures how much of the Sun's disc
 * is really visible, which drives the bloom without a CPU read-back.
 */
export const METER_FRAG = /* glsl */`
precision highp float;
uniform highp sampler2D uScene;
uniform highp sampler2D uPrevious;
uniform vec2 uUvScale;
uniform vec4 uSunScreen;      // uv, disc radius in uv.y, 1 if in front of the camera
uniform float uAspect;
uniform float uDt;
uniform float uKey;
uniform vec2 uEvLimits;
uniform float uHighlight;     // where the bright part of the frame may land
uniform float uSunThreshold;
in highp vec2 vUv;
out highp vec4 outColor;
${OUTPUT_GLSL}
${PACK}
float luminance(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
void main() {
  float sum = 0.0, weight = 0.0, bright = 0.0;
  for (int j = 0; j < 12; j++) for (int i = 0; i < 12; i++) {
    vec2 uv = (vec2(float(i), float(j)) + 0.5) / 12.0;
    vec2 c = uv - 0.5;
    float w = exp(-dot(c, c) * 4.0);
    float l = min(luminance(decodeRadiance(textureLod(uScene, uv * uUvScale, 0.0).rgb)), 1.5);
    sum += w * l;
    bright += w * l * l;
    weight += w;
  }
  // Expose for the average, but never at the price of the sunlit ground: black sky is not a shadow.
  float key = min(uKey / (sum / weight + 1e-4), uHighlight / (bright / (sum + 1e-4) + 1e-3));
  float target = clamp(log2(key), uEvLimits.x, uEvLimits.y);
  vec4 previous = texelFetch(uPrevious, ivec2(0), 0);
  float ev = unpackEv(previous);
  float rate = target < ev ? 3.2 : 0.9;
  ev = mix(ev, target, 1.0 - exp(-uDt * rate));

  float seen = 0.0;
  if (uSunScreen.w > 0.5) {
    for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
      vec2 uv = uSunScreen.xy + vec2(float(i) / uAspect, float(j)) * uSunScreen.z * 0.32;
      if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) continue;
      seen += step(uSunThreshold, luminance(decodeRadiance(textureLod(uScene, uv * uUvScale, 0.0).rgb)));
    }
  }
  seen = mix(previous.b, seen / 25.0, 1.0 - exp(-uDt * 14.0));
  outColor = vec4(packEv(ev), seen, 1.0);
}
`;

export const POST_VERT = /* glsl */`
precision highp float;
uniform highp sampler2D uMeter;
in vec3 position;
out highp vec2 vUv;
flat out mediump float vExposure;
flat out mediump float vSunSeen;
${PACK}
void main() {
  vec4 m = texelFetch(uMeter, ivec2(0), 0);
  vExposure = exp2(unpackEv(m));
  vSunSeen = m.b;
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/** The only full-screen pass: upscale, Sun bloom, exposure, vignette, ACES, sRGB, dither. */
export const POST_FRAG = /* glsl */`
precision mediump float;
uniform mediump sampler2D uScene;
uniform highp vec2 uUvScale;
uniform highp vec2 uUvMax;
uniform mediump vec4 uSunScreen;
uniform mediump float uAspect;
uniform mediump vec3 uBloomTint;
in highp vec2 vUv;
flat in mediump float vExposure;
flat in mediump float vSunSeen;
out vec4 outColor;
${OUTPUT_GLSL}
${VISOR_GLSL}
/** ACES RRT + ODT, Stephen Hill's fit. */
vec3 acesFilmic(vec3 c) {
  c = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * c;
  c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
  return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * c, 0.0, 1.0);
}
void main() {
  highp vec2 film = vUv;
  if (uVisor) {
    highp vec2 p = vUv * 2.0 - 1.0;
    film -= p * (0.0028 * smoothstep(0.5, 1.8, dot(p, p)));
  }
  highp vec2 uv = film * uUvScale;
  vec3 c = decodeRadiance(texture(uScene, min(uv, uUvMax)).rgb);

  // Light scattered in the lens by the Sun alone: a tight core and a wide faint veil.
  highp vec2 d = (film - uSunScreen.xy) * vec2(uAspect, 1.0);
  float r = float(length(d)) / max(uSunScreen.z, 0.001);
  float glow = 0.95 / (1.0 + r * r * 0.35) + 0.075 / (1.0 + r * 0.32);
  c = min(c * vExposure, vec3(200.0));
  c += uBloomTint * glow * vSunSeen * uSunScreen.w;
  if (uVisor) {
    vec2 toSun = (uSunScreen.xy - 0.5) * (2.0 * uViewSpan);
    float forward = 1.0 - smoothstep(0.45, 1.37, length(toSun));
    c = visorGlass(c, vUv, d, vSunSeen * forward * uSunScreen.w);
  }

  vec2 v = vec2(vUv) - 0.5;
  c *= 1.0 - 0.42 * dot(v, v);
  c = acesFilmic(c);
  c = mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-4)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  highp float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  outColor = vec4(c + (float(noise) - 0.5) / 255.0, 1.0);
}
`;
