import { Gyro } from '../controls/Gyro.js';
import { angleError } from '../physics/SuitTelemetry.js';
import { TOP_SPEED } from '../rover/layout.js';
import { el, icon } from './dom.js';
import { CONTRACT, EXPAND, GAMEPAD } from './Guide.js';
import { enterFullscreen, exitFullscreen, fullscreenAvailable, isFullscreen } from './fullscreen.js';

const ICON = {
  gyro: 'M12 3a9 9 0 1 0 9 9M12 7a5 5 0 1 0 5 5M12 12h.01M17 3l4 4-4 1z',
  lamp: 'M11 5C23 5 23 19 11 19c-1.4-3-1.4-11 0-14ZM7 6 2 8M7 10l-5 2M7 14l-5 2M7 18l-5 2',
  visor: 'M2.7 15v-4C2.7 5.8 6 4 12 4s9.3 1.8 9.3 7v4c0 3-2.6 4.4-5.1 3.5l-3.1-1.4c-.7-.3-1.5-.3-2.2 0l-3.1 1.4C5.3 19.4 2.7 18 2.7 15ZM6 11c0-2.8 1.7-3.8 5-3.8',
  hop: 'M12 17V4M6 10l6-6 6 6M5 21h14',
  camera: 'M3 7h4l1.6-2.5h6.8L17 7h4c.6 0 1 .5 1 1v10c0 .6-.4 1-1 1H3c-.6 0-1-.4-1-1V8c0-.5.4-1 1-1Zm13 5.6a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z',
  brake: 'M18.8 12a6.8 6.8 0 1 1-13.6 0 6.8 6.8 0 1 1 13.6 0ZM4.2 5.6C1.4 8 1 15.4 4.2 18.4m15.6 0c3.2-3 2.8-10.4 0-12.8M12 9v3.5m0 2.2v.22',
  rover: 'M7.2 17.5a2.4 2.4 0 1 1-4.8 0 2.4 2.4 0 0 1 4.8 0Zm14.4 0a2.4 2.4 0 1 1-4.8 0 2.4 2.4 0 0 1 4.8 0ZM7.2 17.5h9.6M2.1 13.1h5.4l2.5 2.1h4l2-2.1h6M6 13V8.4M3 5c0 3.5 4.5 5 6.5 2.2L3 5Zm10.5 9.4L15 9M18 13V5',
  exit: 'M11 3H4v18h7M9 12h12m-5-5 5 5-5 5',
  course: 'M12 4 5 20l7-4 7 4z',
  oxygen: 'M7 5V2h10v3M6 11q0-5 6-5t6 5v9l-2 2H8l-2-2v-9ZM9 17h6M9 14h6',
  temp: 'M14.3 13V5a2.3 2.3 0 0 0-4.6 0v8a4.4 4.4 0 1 0 4.6 0ZM12 10v7m5-10h2m-2 3h2',
  alt: 'm2 18 7.2-12 4.1 6.1L16 8l6 10ZM6.5 10.4l2.2 1.5 2.8-2.4',
};
const CARDINAL = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const pad2 = n => String(n).padStart(2, '0');
const pad3 = n => String(n).padStart(3, '0');
const distance = m => m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(2)} km`;
const text = (node, s) => { if (node.textContent !== s) node.textContent = s; };
const press = (button, state) => {
  const value = String(state);
  if (button.getAttribute('aria-pressed') !== value) button.setAttribute('aria-pressed', value);
};
const shown = (element, on) => { if (element.hidden === on) element.hidden = !on; };

/** A moving, wrap-safe 5-degree tape. The centre index is also a digital azimuth. */
class Compass {
  constructor() {
    this.tape = el('div.az-tape');
    this.value = el('strong.az-value');
    this.letters = [];
    for (let i = -15; i <= 15; i++) {
      const tick = el('span.tick');
      tick.style.left = `${(i / 24 + 0.5) * 100}%`;
      this.tape.append(tick);
      this.letters.push(tick);
    }
    this.face = el('div.compass', { 'aria-label': 'Heading' }, this.value, el('div.az-window', {}, this.tape));
    this.index = NaN;
  }

  update(heading) {
    const index = Math.round(heading / 5);
    if (this.index !== index) {
      for (let i = 0; i < this.letters.length; i++) {
        const tick = this.letters[i], d = (index - 15 + i + 72) % 72;
        tick.className = `tick${d % 9 === 0 ? ' cardinal' : d % 3 === 0 ? ' major' : ''}`;
        text(tick, d % 9 === 0 ? CARDINAL[d / 9] : d % 3 === 0 ? pad3(d * 5) : '');
      }
      this.index = index;
    }
    text(this.value, `${pad3(Math.round(heading) % 360)}°`);
    this.tape.style.transform = `translateX(${((index * 5 - heading) / 1.2).toFixed(3)}%)`;
  }
}

function readout(spec, label, path) {
  const value = el('strong');
  const symbol = icon(path);
  const row = el(spec, {}, symbol, el('span.tag', {}, label), value);
  return { row, symbol, value };
}

/** Action buttons stop their own pointer, not other fingers. Updating a readout never rebuilds it. */
export class Hud {
  constructor(root, input, guide) {
    this.root = root;
    this.input = input;
    this.touch = matchMedia('(any-pointer: coarse)').matches;
    this.layer = el(`div.hud.${this.touch ? 'coarse' : 'fine'}`, { hidden: '' });
    this.note = el('p.hud-note', { role: 'status' });
    this.noteTimer = 0;
    this.corner = el('div.hud-corner');
    this.actions = el('div.hud-actions');
    this.compass = new Compass();
    this.o2 = readout('div.air', 'O₂', ICON.oxygen);
    this.temp = readout('div.temp', 'Suit', ICON.temp);
    this.timer = el('time.eva-time');
    this.reserve = el('i.reserve');
    this.o2.row.append(el('div.air-bar', {}, this.reserve));
    this.suit = el('div.suit', {}, el('div.mode-line', {}, el('i'), el('span', {}, 'EVA'), this.timer), this.o2.row, this.temp.row);
    this.alt = readout('div.alt', 'Elev', ICON.alt);
    this.base = readout('div.loc', 'Base', ICON.course);
    this.beacon = readout('div.loc', 'LRV', ICON.course);
    this.nav = el('div.nav', {}, this.base.row, this.alt.row, this.beacon.row);
    this.telemetry = el('div.telemetry', {}, this.compass.face, this.suit, this.nav);
    this.gear = el('span.gear');
    this.speed = el('strong.velocity');
    this.trip = el('span.odometer');
    this.bar = el('i.speed-bar');
    this.state = el('span.drive-state');
    this.drive = el('div.drive', { hidden: '' },
      el('div.driveline', {}, this.gear, this.speed, el('span.speed-unit', {}, 'km/h'), this.state),
      el('div.scale', {}, this.bar), el('div.trip', {}, el('span', {}, 'LRV-03'), this.trip));
    this.layer.append(this.corner, this.telemetry, this.drive, this.actions, this.note);

    this.lamp = this.#action('light', 'Lamp', 'F', ICON.lamp);
    this.visor = this.#action('visor', 'Visor', 'V', ICON.visor);
    this.camera = this.#action('camera', 'Camera', 'C', ICON.camera);
    this.camera.hidden = true;
    this.transfer = this.#action('transfer', 'Board rover', 'E', ICON.rover);
    this.layer.append(this.transfer);
    this.transfer.hidden = true;
    this.brake = this.#action('brake', 'Brake', 'Space', ICON.brake);
    this.brake.hidden = true;
    this.hop = this.#action('hop', 'Hop', 'Space', ICON.hop);
    this.#heldBrake();
    if (Gyro.available()) {
      this.gyro = this.#cornerButton('Gyroscope aim', ICON.gyro, () => this.#toggleGyro());
      press(this.gyro, false);
    }
    this.help = this.#cornerButton('Controls (H)', GAMEPAD, () => guide.show());
    if (fullscreenAvailable()) {
      this.full = this.#cornerButton('Fullscreen', EXPAND, () => this.#toggleFullscreen());
      this.sync = () => {
        this.full.querySelector('path').setAttribute('d', isFullscreen() ? CONTRACT : EXPAND);
        this.full.setAttribute('aria-label', isFullscreen() ? 'Exit fullscreen' : 'Fullscreen');
      };
      document.addEventListener('fullscreenchange', this.sync);
      document.addEventListener('webkitfullscreenchange', this.sync);
    }
    for (const b of this.layer.querySelectorAll('button')) {
      b.addEventListener('pointerdown', (e) => e.stopPropagation());
      b.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
    }
    // On convertibles a touchscreen may appear after the page loaded.
    this.detectTouch = (e) => {
      if (e.pointerType !== 'touch' || this.touch) return;
      this.touch = true;
      this.layer.classList.replace('fine', 'coarse');
      this.mode = undefined;
    };
    root.addEventListener('pointerdown', this.detectTouch, true);
    root.append(this.layer);
    this.next = 0;
    this.lastAzimuth = NaN;
    this.mode = undefined;
  }

  addCornerButton(label, path, onclick) {
    const button = this.#cornerButton(label, path, onclick);
    button.addEventListener('pointerdown', (e) => e.stopPropagation());
    return button;
  }

  #cornerButton(label, path, onclick) {
    const button = el('button.hud-button', { type: 'button', 'aria-label': label, title: label, onclick }, icon(path));
    this.corner.append(button);
    return button;
  }

  #action(action, label, key, path) {
    const b = el(`button.hud-button.${action}`, { type: 'button', 'aria-label': label, 'aria-keyshortcuts': key },
      el('kbd', {}, key), icon(path), el('span', {}, label));
    if (action !== 'brake') {
      let lastPointer = -Infinity;
      // Taps must work even as second/third touches (mobile won't emit a click in that case).
      b.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' || e.button !== 0) return;
        e.preventDefault(); lastPointer = performance.now(); this.input.queue(action);
      });
      b.addEventListener('click', (e) => {
        if (e.pointerType === 'touch' || e.pointerType === 'pen' || e.sourceCapabilities?.firesTouchEvents) return;
        if (!e.pointerType && e.detail && performance.now() - lastPointer < 710) return;
        this.input.queue(action);
      });
    }
    this.actions.append(b);
    return b;
  }

  #heldBrake() {
    const b = this.brake;
    b.addEventListener('pointerdown', e => {
      if (e.button !== 0 || this.input.brakeId !== -1) return;
      e.preventDefault(); this.input.brakeId = e.pointerId;
      if (b.hasPointerCapture?.(e.pointerId) === false) {
        try { b.setPointerCapture(e.pointerId); } catch { /* cancelled before capture */ }
      }
    });
    const end = e => { if (e.pointerId === this.input.brakeId) this.input.brakeId = -1; };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(type, end);
    b.addEventListener('keydown', e => { if (e.code === 'Enter') this.input.brakeId = -2; });
    for (const type of ['keyup', 'blur']) b.addEventListener(type, () => {
      if (this.input.brakeId === -2) this.input.brakeId = -1;
    });
  }

  show() { this.layer.hidden = false; this.sync?.(); }

  say(message, seconds = 2.7) {
    clearTimeout(this.noteTimer);
    this.note.textContent = message;
    this.note.classList.add('on');
    this.noteTimer = setTimeout(() => this.note.classList.remove('on'), seconds * 1000);
  }

  update(t, rover, player, visor, lamp) {
    const driving = rover.occupied, p = rover.body;
    const nearby = rover.canBoard(player);
    if (driving !== this.mode) {
      this.mode = driving;
      this.transfer.removeAttribute('title');
      this.layer.classList.toggle('driving', driving);
      this.transfer.querySelector('path').setAttribute('d', driving ? ICON.exit : ICON.rover);
      const name = driving ? 'Exit rover' : 'Board rover';
      text(this.transfer.querySelector('span'), name);
      this.transfer.setAttribute('aria-label', name);
      this.lamp.setAttribute('aria-label', driving ? 'Headlights' : 'Headlamp');
      text(this.lamp.querySelector('span'), driving ? 'Lights' : 'Lamp');
      this.hop.hidden = driving;
      this.camera.hidden = this.brake.hidden = this.drive.hidden = !driving;
      this.note.classList.remove('on');
      this.next = 0;
    }
    shown(this.transfer, driving || nearby);
    shown(this.beacon.row, !driving && !nearby);
    const external = driving && !rover.camera.cockpit;
    shown(this.telemetry, visor && !external);
    press(this.visor, visor);
    press(this.lamp, driving ? rover.lights : lamp);
    if (driving) {
      this.layer.classList.toggle('chase', external);
      press(this.camera, rover.camera.external);
      press(this.brake, this.input.state.brake);
      const name = rover.camera.external ? 'Cockpit' : 'Chase';
      text(this.camera.querySelector('span'), name);
      const slowing = p.speed > 0.32;
      this.transfer.classList.toggle('moving', slowing);
      const tooltip = slowing ? 'Stop to exit' : 'Exit rover';
      if (this.transfer.title !== tooltip) this.transfer.title = tooltip;
    }
    if (t.heading !== this.lastAzimuth && !this.telemetry.hidden) {
      this.compass.update(t.heading);
      this.lastAzimuth = t.heading;
    }
    // Numeric DOM writes are limited to ten samples/sec and only when a digit changes.
    if (t.seconds < this.next) return;
    this.next = t.seconds + 0.095;
    if (!this.telemetry.hidden) {
      text(this.timer, `${pad2(Math.floor(t.seconds / 3600))}:${pad2(Math.floor(t.seconds / 60) % 60)}:${pad2(Math.floor(t.seconds) % 60)}`);
      text(this.o2.value, `${t.oxygen.toFixed(1)}%`);
      this.reserve.style.transform = `scaleX(${(t.oxygen * 0.01).toFixed(3)})`;
      text(this.temp.value, `${t.temperature.toFixed(1)}°C`);
      text(this.alt.value, `${t.elevation > 0 ? '+' : ''}${t.elevation.toFixed(1)} m`);
      text(this.base.value, distance(t.range));
      text(this.beacon.value, distance(t.roverRange));
      this.base.symbol.style.transform = `rotate(${angleError(t.heading, t.bearing).toFixed(1)}deg)`;
      this.beacon.symbol.style.transform = `rotate(${angleError(t.heading, t.roverBearing).toFixed(1)}deg)`;
    }
    if (driving) {
      const reverse = p.forwardSpeed < -0.04;
      text(this.gear, reverse ? 'R' : p.speed < 0.04 ? 'N' : 'D');
      text(this.speed, t.speed.toFixed(1));
      text(this.trip, `Trip  ${distance(t.trip)}`);
      text(this.state, p.braking ? 'Brake' : p.contacts < 1 ? 'Air' : external ? 'Chase' : 'Cockpit');
      this.drive.classList.toggle('braking', p.braking);
      this.bar.style.transform = `scaleX(${Math.min(1, p.speed / TOP_SPEED).toFixed(3)})`;
    }
  }

  async #toggleGyro() {
    const { gyro } = this.input;
    if (gyro.active) gyro.disable();
    else if (!(await gyro.enable())) this.say('Motion access is off. Drag to look instead.');
    press(this.gyro, gyro.active);
  }

  async #toggleFullscreen() {
    if (isFullscreen()) await exitFullscreen();
    else if (!(await enterFullscreen(this.root))) this.say('Fullscreen is not allowed here.');
  }

  dispose() {
    clearTimeout(this.noteTimer);
    this.root.removeEventListener('pointerdown', this.detectTouch, true);
    if (this.sync) {
      document.removeEventListener('fullscreenchange', this.sync);
      document.removeEventListener('webkitfullscreenchange', this.sync);
    }
    this.layer.remove();
  }
}
