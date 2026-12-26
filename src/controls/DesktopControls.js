const LOOK = 0.0021;                           // radians per px
const ACTIONS = { KeyE: 'transfer', KeyC: 'camera', KeyV: 'visor', KeyF: 'light' };
const KEYS = {
  KeyW: 'forward', ArrowUp: 'forward', KeyS: 'back', ArrowDown: 'back', KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right', ShiftLeft: 'sprint', ShiftRight: 'sprint',
};

/** WASD, Shift, Space and mouse. Where pointer lock is refused, holding a button and dragging looks. */
export class DesktopControls {
  constructor(surface, action) {
    this.action = action;
    this.surface = surface;
    this.enabled = false;
    this.held = { forward: false, back: false, left: false, right: false, sprint: false, brake: false };
    this.moveX = 0; this.moveY = 0; this.sprint = false; this.hop = false;
    this.lookYaw = 0; this.lookPitch = 0;
    this.dragging = false;
    this.lockAvailable = typeof surface.requestPointerLock === 'function';
    /** Called when the browser or an embedding page refuses pointer lock. */
    this.onLockRefused = null;

    this.keydown = (e) => this.#key(e, true);
    this.keyup = (e) => this.#key(e, false);
    this.mousedown = (e) => this.#mouseDown(e);
    this.mousemove = (e) => this.#mouseMove(e);
    this.mouseup = () => { this.dragging = false; };
    this.lockError = () => this.#refused();
    window.addEventListener('keydown', this.keydown);
    window.addEventListener('keyup', this.keyup);
    surface.addEventListener('mousedown', this.mousedown);
    window.addEventListener('mousemove', this.mousemove);
    window.addEventListener('mouseup', this.mouseup);
    document.addEventListener('pointerlockerror', this.lockError);
  }

  get locked() { return document.pointerLockElement === this.surface; }

  #key(e, down) {
    if (!this.enabled || (down && (e.ctrlKey || e.metaKey || e.altKey))) return;
    const action = ACTIONS[e.code];
    if (action) {
      e.preventDefault();
      if (down && !e.repeat) this.action(action);
      return;
    }
    if (e.code === 'Space') {
      this.held.brake = down;
      e.preventDefault();
      if (down && !e.repeat) this.hop = true;
      return;
    }
    const name = KEYS[e.code];
    if (!name) return;
    e.preventDefault();
    this.held[name] = down;
    this.#resolve();
  }

  #resolve() {
    const k = this.held;
    const x = Number(k.right) - Number(k.left), y = Number(k.forward) - Number(k.back);
    const norm = x !== 0 && y !== 0 ? Math.SQRT1_2 : 1;
    this.moveX = x * norm;
    this.moveY = y * norm;
    this.sprint = k.sprint;
  }

  #mouseDown(e) {
    if (!this.enabled || e.button !== 0 || e.target.closest('button') || e.sourceCapabilities?.firesTouchEvents) return;
    this.dragging = true;
    this.requestLock();
  }

  requestLock() {
    if (!this.lockAvailable || this.locked) return;
    // Older engines return undefined and report failure through pointerlockerror instead.
    try {
      this.surface.requestPointerLock()?.catch?.((error) => {
        if (error.name !== 'AbortError') this.#refused();
      });
    } catch { this.#refused(); }
  }

  #refused() {
    if (!this.lockAvailable) return;
    this.lockAvailable = false;
    this.onLockRefused?.();
  }

  #mouseMove(e) {
    if (!this.enabled || !(this.locked || this.dragging)) return;
    // Some browsers emit one wild delta as the lock engages.
    if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
    this.lookYaw -= e.movementX * LOOK;
    this.lookPitch -= e.movementY * LOOK;
  }

  reset() {
    for (const k in this.held) this.held[k] = false;
    this.dragging = false;
    this.hop = false;
    this.lookYaw = this.lookPitch = 0;
    this.#resolve();
  }

  dispose() {
    window.removeEventListener('keydown', this.keydown);
    window.removeEventListener('keyup', this.keyup);
    this.surface.removeEventListener('mousedown', this.mousedown);
    window.removeEventListener('mousemove', this.mousemove);
    window.removeEventListener('mouseup', this.mouseup);
    document.removeEventListener('pointerlockerror', this.lockError);
    if (this.locked) document.exitPointerLock();
  }
}
