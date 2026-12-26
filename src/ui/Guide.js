import { el, icon } from './dom.js';

export const GAMEPAD = 'M8 6H6.8C4 6 3 9 2.4 12.8c-1 6.1.5 8.5 3.7 5.4l2.3-2.4h7.2l2.3 2.4c3.2 3.1 4.7.7 3.7-5.4C21 9 20 6 17.2 6H16l-1.8.6H9.8L8 6Zm-2.7 5h4.2M7.4 8.9v4.2M15 12h.15M17.5 9.8h.15';
export const EXPAND = 'M3.5 9V4h5M20.5 9V4h-5M3.5 15v5h5M20.5 15v5h-5';
export const CONTRACT = 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5';
const CLOSE = 'M5 5l14 14M5 19 19 5';
const KEYBOARD = [
  ['Move / drive', 'W A S D'], ['Look / orbit', 'Mouse'], ['Lope', 'Shift'], ['Hop / brake', 'Space'],
  ['Enter / exit rover', 'E'], ['Change camera', 'C'], ['Lamp / headlights', 'F'], ['Visor display', 'V'],
];
const TOUCH = [
  ['Move / drive', 'Left thumb'], ['Look / orbit', 'Right thumb'], ['Lope', 'Push farther'], ['Hop / brake', 'Hop / hold Brake'],
  ['Enter / exit rover', 'Board / Exit'], ['Change camera', 'Camera'], ['Lamp / headlights', 'Lamp'], ['Visor display', 'Visor'],
];

/** One control legend used at launch and in flight. A modal guide pauses the frame clock. */
export class Guide {
  constructor(root) {
    this.root = root;
    this.open = false;
    this.touch = matchMedia('(any-pointer: coarse)').matches;
    const close = () => this.hide();
    this.controls = el('dl.guide-list');
    this.hint = el('p.guide-hint');
    this.toggle = el('button.guide-toggle', { type: 'button', onclick: () => this.#scheme(!this.touch) });
    this.done = el('button.guide-done', { type: 'button', onclick: close });
    this.box = el('section.flight-guide', { hidden: '', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Controls' },
      el('div.guide-card', {},
        el('div.guide-head', {}, icon(GAMEPAD), el('h2', {}, 'Controls'),
          el('button.guide-close', { type: 'button', onclick: close, 'aria-label': 'Close controls' }, icon(CLOSE))),
        this.controls, this.hint, el('div.guide-foot', {}, this.toggle, this.done)));
    root.append(this.box);
    this.box.addEventListener('click', (e) => { if (e.target === this.box) close(); });
    this.key = e => {
      if (e.code === 'Tab' && this.open) {
        const first = this.box.querySelector('.guide-close');
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); this.done.focus(); }
        else if (!e.shiftKey && document.activeElement === this.done) { e.preventDefault(); first.focus(); }
      }
      if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
      if (this.open && (e.code === 'Escape' || e.code === 'KeyH')) this.hide();
      else if (e.code === 'KeyH' && !this.open) this.show();
    };
    window.addEventListener('keydown', this.key);
    this.#scheme(this.touch);
  }

  #scheme(isTouch) {
    this.touch = isTouch;
    this.controls.replaceChildren();
    for (const [task, key] of isTouch ? TOUCH : KEYBOARD) {
      const value = el('dd');
      for (const k of isTouch ? [key] : key.split(' ')) value.append(el('kbd', {}, k));
      this.controls.append(el('div', {}, el('dt', {}, task), value));
    }
    this.hint.textContent = isTouch
      ? 'Touch anywhere on the left to steer. Push up to accelerate or down to reverse. Stop on level ground to exit.'
      : 'Brake to a stop before exiting. Hold S to reverse. Press Esc to release the mouse, or drag to look. H reopens this guide.';
    this.toggle.textContent = isTouch ? 'Keyboard controls' : 'Touch controls';
  }

  show() {
    if (this.open) return;
    this.open = true;
    this.lastFocus = document.activeElement;
    this.onchange?.(true);
    this.box.hidden = false;
    this.done.textContent = this.onchange ? 'Resume' : 'Back';
    this.done.focus({ preventScroll: true });
  }

  hide() {
    if (!this.open) return;
    this.open = false;
    this.box.hidden = true;
    this.lastFocus?.focus?.({ preventScroll: true });
    this.onchange?.(false);
  }

  dispose() {
    window.removeEventListener('keydown', this.key);
    this.box.remove();
  }
}
