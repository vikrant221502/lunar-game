import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter } from 'three';
import { METERS } from './layout.js';

/** Decals share one mipmapped sheet, including the actual dials read by the driver. */
export const PLATE = [0, 0, 1024, 512];
export const FLAG = [5, 518, 330, 177];
export const ID = [347, 518, 672, 176];
export const DANGER = [4, 708, 470, 113];
export const LABEL = [488, 707, 530, 114];
export const PACK = [4, 835, 600, 183];
export const MESH = [617, 835, 401, 183];
export const PLATE_WIDTH = 0.56;
export const DIAL_GAP = 0.19;

export function markings(anisotropy) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const g = canvas.getContext('2d');
  const rect = (x, y, w, h, color) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
  const text = (s, x, y, size, color = '#e6e8de', weight = 700) => {
    g.font = `${weight} ${size}px Archivo, Arial, sans-serif`;
    g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y);
  };
  const disc = (x, y, r, color) => { g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, 2 * Math.PI); g.fill(); };
  const ink = '#141619', pale = '#f4f4ea', chalk = '#d5d3c3';
  rect(0, 0, 1024, 1024, pale);
  rect(0, 0, 1024, 512, '#252a2d');
  for (let i = 0; i < 2; i++) {
    const x = 512 + (METERS[0] + i * DIAL_GAP) * 1024 / PLATE_WIDTH;
    const y = 256 - METERS[1] * 1024 / PLATE_WIDTH;
    disc(x, y, 159, '#111'); disc(x, y, 153, '#646568'); disc(x, y, 148, ink);
    disc(x, y, 141, '#292b30'); disc(x, y, 138, '#0e1114');
    g.save(); g.translate(x, y);
    const end = i ? 72 : 50;
    for (let k = 0; k <= end; k++) {
      const a = (i ? k * 5 : -130 + k * 5.2) * Math.PI / 180;
      const major = k % (i ? 9 : 5) === 0;
      g.save(); g.rotate(a);
      rect(major ? -3 : -1.3, -135, major ? 6 : 2.6, major ? 17 : 9, !i && k > 44 ? '#fc8753' : pale);
      g.restore();
      if (!major) continue;
      const number = i ? ['N', '45', 'E', '135', 'S', '225', 'W', '315', 'N'][k / 9] : String(k * 0.4);
      text(number, Math.sin(a) * 98, -Math.cos(a) * 98, i && number.length > 1 ? 17 : 28, chalk);
    }
    text(i ? 'AZ' : 'KM/H', 0, 43, 18);
    g.restore();
    text(i ? 'DIRECTION' : 'VELOCITY', x, 40, 24);
  }
  rect(24, 405, 975, 2, '#9a9b94');
  rect(769, 21, 2, 365, '#9a9b94');
  text('BATTERY', 878, 40, 22);
  for (let i = 0; i < 2; i++) {
    const y = 70 + 96 * i;
    rect(792, y, 179, 80, '#080809'); rect(796, y + 4, 171, 54, chalk);
    text(i ? '2' : '1', 815, y + 32, 22, ink);
    for (let k = 0; k < 15; k++) rect(833 + 9 * k, y + 6, 2, k % 7 ? 12 : 25, ink);
    rect(918 - i * 7, y + 8, 4, 47, '#bc4432');
    text('VOLTS', 878, y + 68, 14);
  }
  text('LRV – 03', 880, 311, 38);
  text('DRIVE CONTROL', 880, 354, 17);
  for (let i = 0; i < 6; i++) text(['STEER', 'DRIVE', 'POWER', 'AUX', 'NAV', 'LIGHTS'][i], 104 + i * 163, 432, 20);
  for (const x of [20, 1004]) for (const y of [20, 490]) {
    disc(x, y, 10, '#868887'); rect(x - 8, y - 1.5, 16, 3, '#191a1a');
  }
  // Sewn US flag patches and stowage stencils.
  for (let i = 0; i < 13; i += 2) rect(5, 518 + 13.62 * i, 330, 13.62, '#b4212d');
  rect(5, 518, 143, 95, '#162e5a');
  for (let j = 0; j < 9; j++) for (let k = 0; k < 6 - j % 2; k++) disc(16 + 24 * k + 12 * (j % 2), 526 + 10 * j, 3.25, '#f7f7f0');
  text('UNITED STATES', 683, 611, 77, '#2c2c2e', 760);
  rect(0, 704, 481, 121, '#ffad25');
  for (let k = 0; k < 18; k++) for (const y of [708, 800]) {
    g.save(); g.translate(28 * k, y); g.transform(1, 0, -0.4, 1, 0, 0); rect(0, 0, 13, 19, ink); g.restore();
  }
  text('NO STEP', 240, 766, 60, ink);
  rect(484, 704, 540, 120, '#1f2224'); text('LRV — 03', 756, 768, 86, chalk, 760);
  rect(0, 831, 608, 193, chalk); rect(12, 843, 574, 85, '#252a2c');
  text('PLSS     03', 293, 886, 61); text('PORTABLE LIFE SUPPORT', 296, 969, 37, ink);
  rect(614, 831, 410, 193, '#3a3c39');
  for (let i = -150; i < 550; i += 9) {
    g.save(); g.beginPath(); g.rect(617, 832, 410, 193); g.clip();
    g.translate(i + 617, 831); g.transform(1, 0, 0.6, 1, 0, 0); rect(0, 0, 2.6, 194, chalk);
    g.transform(1, 0, -1.2, 1, 0, 0); rect(0, 0, 2.6, 194, '#9d9d95'); g.restore();
  }
  const map = new CanvasTexture(canvas);
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.anisotropy = Math.min(anisotropy, 4);
  return map;
}
