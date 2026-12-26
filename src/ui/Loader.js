import { el, icon } from './dom.js';
import { enterFullscreen, exitFullscreen, fullscreenAvailable, isFullscreen } from './fullscreen.js';
import { CONTRACT, EXPAND, GAMEPAD } from './Guide.js';

const ARROW = 'M2.5 12h18M14 5.5l6.5 6.5-6.5 6.5';
const GRAVITY = 'M12 2.7v11M8 10l4 4 4-4M2 20c5.3-3.5 14.7-3.5 20 0';
const ROVER = 'M7.2 17.5a2.4 2.4 0 1 1-4.8 0 2.4 2.4 0 0 1 4.8 0Zm14.4 0a2.4 2.4 0 1 1-4.8 0 2.4 2.4 0 0 1 4.8 0ZM7.2 17.5h9.6M2.1 13.1h5.4l2.5 2.1h4l2-2.1h6M6 13V8.4M3 5c0 3.5 4.5 5 6.5 2.2L3 5Zm10.5 9.4L15 9M18 13V5';

/** Mission insignia, drawn on a 56 mm circular patch. */
function badge() {
  const holder = el('div.mission-badge', { 'aria-hidden': 'true' });
  holder.innerHTML = `<svg viewBox="0 0 60 56" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="29.5" cy="28.5" r="24.3" stroke="currentColor" stroke-width="1.5"/>
    <circle cx="29.5" cy="28.5" r="21" stroke="currentColor" stroke-opacity=".3" stroke-width=".65"/>
    <path fill="currentColor" fill-rule="evenodd" d="M10.8 37.4 18.7 28l2.4 1.4L30.3 13l15.6 26.9-12.8-3.6-8.2 1.6-5.4-2.1-8.7 1.6Zm19.6-16-6.3 12.5 6.3-3 7.3 3.6-7.3-13.1Z"/>
    <path d="m40 13 .8 2.8 2.7.8-2.7.7-.8 2.7-.8-2.7-2.7-.7 2.7-.8zM20 12l.5 1.7 1.7.5-1.7.5-.5 1.7-.5-1.7-1.7-.5 1.7-.5z" fill="currentColor"/>
    <path d="M7 32C-13 55 47 32 56 17c2-5-1-6-8-4" stroke="#ff7634" stroke-width="2.4" stroke-linecap="round"/>
    <circle cx="55" cy="18.3" r="2.4" fill="#ff7634"/>
    <path d="M23 44.5h13" stroke="currentColor" stroke-width="1" stroke-linecap="round"/>
  </svg>`;
  return holder;
}

/** Opening plate and live preflight checks. Only the real completion of warm-up enables launch. */
export class Loader {
  constructor(root, guide) {
    this.root = root;
    this.guide = guide;
    this.rows = new Map();
    this.bar = el('div.poll-bar');
    this.poll = el('div.poll-track', { role: 'progressbar', 'aria-label': 'Preflight', 'aria-valuemin': '0', 'aria-valuemax': '100' }, this.bar);
    this.status = el('span.poll-status', { role: 'status' }, 'Initializing');
    this.percent = el('span.percent', {}, '00%');
    this.launch = el('button.launch', { type: 'button', disabled: '' }, el('span', {}, 'LAUNCH MISSION'), icon(ARROW));
    this.full = el('input', { type: 'checkbox', id: 'moon-fullscreen' });
    this.full.checked = matchMedia('(pointer: coarse)').matches;
    this.option = el('label.option', { for: 'moon-fullscreen' }, this.full, icon('M4.5 12.5 10 18 20 6'), el('span', {}, 'Fullscreen on launch'));
    this.option.hidden = !fullscreenAvailable();
    const help = el('button.guide-open', { type: 'button', onclick: () => guide.show() }, icon(GAMEPAD), el('span', {}, 'Controls'));
    const list = el('nav.preflight-actions', { 'aria-label': 'Mission controls' }, help);
    if (fullscreenAvailable()) {
      const full = el('button.expand', { type: 'button', 'aria-label': 'Fullscreen', onclick: () => this.#fullscreen() }, icon(EXPAND));
      list.append(full);
      this.sync = () => {
        const expanded = isFullscreen();
        full.setAttribute('aria-label', expanded ? 'Exit fullscreen' : 'Fullscreen');
        full.querySelector('path').setAttribute('d', expanded ? CONTRACT : EXPAND);
        this.option.hidden = expanded;
      };
      document.addEventListener('fullscreenchange', this.sync);
      document.addEventListener('webkitfullscreenchange', this.sync);
    }
    const brand = el('div.program', {}, badge(), el('span.wordmark', {}, 'APOLLO'), el('span.divider'), el('span.program-type', {}, 'EVA SIMULATOR'));
    this.header = el('header.loader-header', {}, brand, list);
    this.footer = el('footer.mission-footer', {},
      el('div.flight-check', {}, el('span.light-dot'), this.status, this.percent),
      el('div.footer-rule'),
      el('div.mission-fact', {}, icon(ROVER), el('span.fact-label', {}, 'Vehicle'), el('span', {}, 'LRV-03')),
      el('div.mission-fact.gravity', {}, icon(GRAVITY), el('span.fact-label', {}, 'Gravity'), el('span', {}, '1.62 M/S²')));
    this.body = el('div.loader-body', {},
      el('p.loader-kicker', {}, el('span', {}, 'Mission 03'), el('i'), 'Rover expedition'),
      el('h1', {}, 'Lunar', el('br'), 'Surface'), this.launch, this.option);
    this.panel = el('section.loader', { 'aria-label': 'Mission start' },
      el('div.key-art', { 'aria-hidden': 'true' }),
      el('div.fiducials', { 'aria-hidden': 'true' }, el('i'), el('i'), el('i'), el('i')),
      this.header, this.body, this.footer, this.poll);
    root.append(this.panel);
    this.onKey = e => {
      if (e.code === 'Enter' && !this.launch.disabled && !guide.open && !e.target.closest?.('button, input')) this.launch.click();
    };
    window.addEventListener('keydown', this.onKey);
  }

  async #fullscreen() {
    if (isFullscreen()) await exitFullscreen();
    else if (!(await enterFullscreen(this.root))) this.panel.querySelector('.expand')?.remove();
  }

  setSteps(steps) {
    this.total = steps.reduce((sum, s) => sum + s.weight, 0);
    for (const { id, label, weight } of steps) this.rows.set(id, { label, weight, fraction: 0 });
  }

  progress(id, fraction) {
    const r = this.rows.get(id);
    r.fraction = Math.max(r.fraction, Math.min(1, fraction));
    let done = 0;
    for (const row of this.rows.values()) done += row.weight * row.fraction;
    const value = Math.floor(100 * done / this.total);
    if (this.status.textContent !== r.label) this.status.textContent = r.label;
    if (this.lastValue === value) return;
    this.lastValue = value;
    this.bar.style.transform = `scaleX(${done / this.total})`;
    this.percent.textContent = `${value}%`;
    this.poll.setAttribute('aria-valuenow', value);
  }

  ready() {
    this.status.textContent = 'All systems go';
    this.panel.classList.add('ready');
    this.launch.disabled = false;
    return new Promise((resolve) => {
      this.launch.addEventListener('click', () => {
        if (this.guide.open) this.guide.hide();
        const audio = unlockAudio();
        if (this.full.checked && !this.option.hidden && !isFullscreen()) void enterFullscreen(this.root);
        this.panel.classList.add('gone');
        this.panel.inert = true;
        this.#release();
        setTimeout(() => this.panel.remove(), 780);
        resolve({ audio });
      }, { once: true });
    });
  }

  #release() {
    window.removeEventListener('keydown', this.onKey);
    if (!this.sync) return;
    document.removeEventListener('fullscreenchange', this.sync);
    document.removeEventListener('webkitfullscreenchange', this.sync);
  }

  fail(title, detail) {
    this.panel.classList.remove('gone');
    this.panel.classList.add('failed');
    this.panel.inert = false;
    this.status.textContent = 'Preflight stopped';
    this.body.replaceChildren(el('p.loader-kicker', {}, 'Mission 03'), el('h2', {}, title), el('p.failure', {}, detail),
      el('button.launch', { type: 'button', onclick: () => location.reload() }, 'TRY AGAIN', icon(ARROW)));
    if (!this.panel.isConnected) this.root.append(this.panel);
  }

  dispose() { this.#release(); this.panel.remove(); }
}

/** iOS only starts a context that plays something during the gesture; one silent sample will do. */
function unlockAudio() {
  const Context = window.AudioContext ?? window.webkitAudioContext;
  if (!Context) return null;
  try {
    const context = new Context({ latencyHint: 'interactive' });
    const source = context.createBufferSource();
    source.buffer = context.createBuffer(1, 1, context.sampleRate);
    source.connect(context.destination);
    source.start();
    void context.resume().catch(() => {});
    return context;
  } catch { return null; }
}
