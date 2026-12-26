import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, UnsignedByteType } from 'three';

const W = 256, H = 256;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const noise = (x, y) => Math.sin(x * 211 + Math.sin(y * 173) * 2.1) * Math.sin(y * 263 + Math.sin(x * 149) * 1.7);

/** Overshoe print, metres: x across +-0.125, y towards the toe +-0.23. Returns height, coverage. */
function boot(x, y) {
  // Outline: broad round toe, slightly waisted arch, round heel. Left foot; the right is mirrored.
  const bend = 0.010 * Math.sin((y + 0.02) * 9);
  const toe = y > 0, end = toe ? 0.165 : 0.158, cap = toe ? 0.085 : 0.07;
  const waist = toe ? 0.066 + 0.012 * smooth(0, 0.07, y) : 0.066 - 0.004 * smooth(0, -0.09, y);
  const past = (Math.abs(y) - (end - cap)) / cap;
  // Metres outside the sole: straight sides, elliptical ends, continuous where they join.
  const across = Math.abs(x - bend);
  const d = past <= 0 ? across - waist : (Math.hypot(across / waist, past) - 1) * waist;
  const wobble = 0.0018 * noise(x * 3, y * 3);
  const inside = 1 - smooth(-0.007, 0.004, d + wobble);
  // Raised bars left by the grooves of the sole, inside a flat border.
  const field = 1 - smooth(-0.016, -0.011, d);
  const bar = smooth(0.2, 0.6, Math.abs(((y * 1000) / 19.5) % 1 + (y < 0 ? 1 : 0) - 0.5) * 2);
  const sole = -0.0135 + field * bar * 0.0045 + 0.0012 * noise(x, y) + 0.0008 * noise(x * 3.1, y * 2.7);
  const lip = 0.0048 * Math.exp(-(((d - 0.009) / 0.0085) ** 2)) * (1 + 0.7 * noise(x * 1.3 + 0.2, y * 1.3));
  return [inside * sole + (1 - inside) * lip, 1 - smooth(0.022, 0.036, d)];
}

/** Woven-wire tyre with chevron cleats: x across +-0.17, y along +-0.26, overlapping end to end. */
function wheel(x, y) {
  const d = Math.abs(x) - 0.115, wobble = 0.002 * noise(x * 2, y * 2);
  const inside = 1 - smooth(-0.006, 0.004, d + wobble);
  const s = ((y + Math.abs(x) * 0.75) / 0.065) % 1, cleat = smooth(0.3, 0.42, Math.abs((s < 0 ? s + 1 : s) - 0.5) * 2 * 0.9);
  const weave = 0.0008 * Math.sin((x + y) * 900) * Math.sin((x - y) * 900);
  const floor = -0.0125 + cleat * 0.006 + weave + 0.001 * noise(x, y);
  const lip = 0.0055 * Math.exp(-(((d - 0.012) / 0.011) ** 2)) * (1 + 0.6 * noise(x, y * 1.7));
  return [inside * floor + (1 - inside) * lip, (1 - smooth(0.028, 0.05, d)) * (1 - smooth(0.20, 0.26, Math.abs(y)))];
}

/** Left half boot, right half wheel. Stores slope across, slope along, height (+-20 mm), coverage. */
export function treadTexture(anisotropy) {
  const height = new Float32Array(W * H), cover = new Float32Array(W * H), half = W / 2;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const u = ((i % half) + 0.5) / half - 0.5, v = (j + 0.5) / H - 0.5;
    const [h, c] = i < half ? boot(u * 0.25, v * 0.46) : wheel(u * 0.34, v * 0.52);
    height[j * W + i] = h;
    cover[j * W + i] = c;
  }
  const data = new Uint8Array(W * H * 4);
  const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const side = i < half ? 0 : half, l = Math.max(side, i - 1), r = Math.min(side + half - 1, i + 1);
    const b = Math.max(0, j - 1), t = Math.min(H - 1, j + 1);
    const mx = (side ? 0.34 : 0.25) / half, my = (side ? 0.52 : 0.46) / H;
    const o = (j * W + i) * 4;
    data[o] = byte((height[j * W + r] - height[j * W + l]) / ((r - l) * mx) / 3 + 0.50196);
    data[o + 1] = byte((height[t * W + i] - height[b * W + i]) / ((t - b) * my) / 3 + 0.50196);
    data[o + 2] = byte(height[j * W + i] / 0.04 + 0.5);
    data[o + 3] = byte(cover[j * W + i]);
  }
  const texture = new DataTexture(data, W, H, RGBAFormat, UnsignedByteType);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  return texture;
}
