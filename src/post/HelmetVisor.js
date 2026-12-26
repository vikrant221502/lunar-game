import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, Matrix3, Vector2 } from 'three';

/** A deterministic scatter mask in glass coordinates. Never rebuilt on rotation, DPR or DRS. */
function abrasionMap() {
  const n = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = n;
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, n, n);
  let state = 317;
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  // Fine scratches tend to cluster along a single scuff. Red is the directional part.
  ctx.lineCap = 'round';
  for (let j = 0; j < 288; j++) {
    const x = random() * n, y = random() * n, a = random() * Math.PI;
    const cx = Math.cos(a), cy = Math.sin(a), count = 1 + Math.floor(random() ** 3 * 7);
    for (let i = 0; i < count; i++) {
      const len = 3 + 91 * random() ** 3, bend = (random() - 0.5) * len * 0.15;
      const px = x + (random() - 0.5) * 11, py = y + (random() - 0.5) * 9;
      ctx.strokeStyle = `rgba(255,0,0,${0.11 + 0.65 * random()})`;
      ctx.lineWidth = 0.25 + 0.93 * random() ** 2;
      ctx.beginPath(); ctx.moveTo(px, py);
      ctx.quadraticCurveTo(px + cx * 0.5 * len - cy * bend, py + cy * 0.5 * len + cx * bend, px + cx * len, py + cy * len);
      ctx.stroke();
    }
  }
  // Dust grains and a very small number of soft impact halos. Green scatters isotropically.
  for (let i = 0; i < 4300; i++) {
    const r = 0.28 + random() ** 4 * 1.48, x = random() * n, y = random() * n;
    ctx.fillStyle = `rgba(0,255,0,${0.08 + random() ** 3 * 0.78})`;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.fill();
    if (i % 15 === 0) {
      ctx.strokeStyle = 'rgba(0,100,0,0.14)'; ctx.lineWidth = 1.7;
      ctx.beginPath(); ctx.arc(x, y, r * 3, 0, 2 * Math.PI); ctx.stroke();
    }
  }
  const map = new CanvasTexture(canvas);
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  return map;
}

/** The optics run inside the final composite, never as a second full-screen render. */
export class HelmetVisor {
  constructor(environment) {
    this.enabled = true;
    this.scratches = abrasionMap();
    this.uniforms = {
      ...environment.uniforms, uScuff: { value: this.scratches }, uVisor: { value: true },
      uHeadToWorld: { value: new Matrix3() }, uViewSpan: { value: new Vector2() },
    };
  }

  update(camera, inHelmet) {
    const u = this.uniforms, m = camera.projectionMatrix.elements;
    u.uVisor.value = this.enabled && inHelmet;
    u.uHeadToWorld.value.setFromMatrix4(camera.matrixWorld);
    u.uViewSpan.value.set(1 / m[0], 1 / m[5]);
  }

  dispose() { this.scratches.dispose(); }
}
