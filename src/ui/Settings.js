import { el } from './dom.js';
import { Gyro } from '../controls/Gyro.js';

const KEY = 'lunar-settings';
const GEAR = 'M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7ZM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2';

export function savedSettings() {
  try { return JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { return {}; }
}

/** Modal panel (pauses the game) plus the optional FPS readout. */
export class Settings {
  constructor(root, { input, hud, sound, quality }) {
    this.open = false;
    this.hud = hud;
    const data = { sensitivity: 1, volume: 0.8, fps: false, ...savedSettings() };
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* private mode */ } };
    input.sensitivity = data.sensitivity;
    sound?.setVolume(data.volume);
    this.meter = el('output.fps-meter');
    this.meter.hidden = !data.fps;
    this.frames = this.time = 0;

    const row = (label, control) => el('label.set-row', {}, el('span', {}, label), control);
    const slider = (value, min, max, apply) => el('input', {
      type: 'range', min, max, step: 0.05, value, oninput: (e) => { apply(Number(e.target.value)); save(); },
    });
    const toggle = (on, click) => {
      const b = el('button.guide-toggle', { type: 'button' }, on ? 'On' : 'Off');
      b.onclick = async () => { b.textContent = (await click()) ? 'On' : 'Off'; };
      return b;
    };
    const preset = el('select', {}, ...['balanced', 'high', 'ultra'].map((n) => el('option', { value: n }, n[0].toUpperCase() + n.slice(1))));
    preset.value = quality.name;
    preset.onchange = () => {
      data.quality = preset.value;
      save();
      const url = new URL(location.href);
      url.searchParams.delete('quality');
      if (url.href === location.href) location.reload(); else location.replace(url);
    };

    const rows = [
      row('Quality (restarts mission)', preset),
      row('Look sensitivity', slider(data.sensitivity, 0.4, 2, (v) => { input.sensitivity = data.sensitivity = v; })),
      row('Volume', slider(data.volume, 0, 1, (v) => { data.volume = v; if (sound) sound.volume = v; })),
      row('FPS monitor', toggle(data.fps, () => { data.fps = !data.fps; this.meter.hidden = !data.fps; save(); return data.fps; })),
    ];
    if (Gyro.available()) {
      rows.push(row('Gyroscope aim', toggle(input.gyro.active, async () => {
        if (input.gyro.active) input.gyro.disable(); else await input.gyro.enable();
        hud.gyro?.setAttribute('aria-pressed', String(input.gyro.active));
        this.gyroButton.textContent = input.gyro.active ? 'On' : 'Off';
        return input.gyro.active;
      })));
      this.gyroButton = rows.at(-1).querySelector('button');
    }
    this.done = el('button.guide-done', { type: 'button', onclick: () => this.show(false) }, 'Resume');
    this.box = el('section.flight-guide.settings', { hidden: '', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Settings' },
      el('div.guide-card', {}, el('div.guide-head', {}, el('h2', {}, 'Settings')), ...rows, el('div.guide-foot', {}, this.done)));
    root.append(this.meter, this.box);

    this.button = hud.addCornerButton('Settings', GEAR, () => this.show(true));
    this.key = (e) => { if (this.open && e.code === 'Escape') this.show(false); };
    addEventListener('keydown', this.key);
  }

  show(open) {
    if (this.open === open) return;
    this.open = open;
    this.box.hidden = !open;
    if (this.gyroButton) this.gyroButton.textContent = this.hud.gyro?.getAttribute('aria-pressed') === 'true' ? 'On' : 'Off';
    (open ? this.done : this.button).focus({ preventScroll: true });
    this.onchange?.(open);
  }

  frame(ms, calls, scale) {
    if (this.meter.hidden) return;
    this.frames++;
    this.time += ms;
    if (this.time < 500) return;
    this.meter.textContent = `${Math.round(this.frames * 1000 / this.time)} FPS · ${calls} draws · ${Math.round(scale * 100)}%`;
    this.frames = this.time = 0;
  }

  dispose() {
    removeEventListener('keydown', this.key);
    this.box.remove();
    this.meter.remove();
  }
}
