import { DesktopControls } from './DesktopControls.js';
import { Gyro } from './Gyro.js';
import { TouchControls } from './TouchControls.js';

const ACTIONS = ['hop', 'light', 'transfer', 'camera', 'visor'];
const BLOCK = ['touchstart', 'touchmove', 'gesturestart', 'gesturechange', 'contextmenu', 'selectstart', 'dragstart'];

/** Merges every device into one reused state object. Both schemes stay live on hybrid devices. */
export class InputManager {
  constructor(surface) {
    this.surface = surface;
    this.state = {
      moveX: 0, moveY: 0, sprint: false, lookYaw: 0, lookPitch: 0, looking: false,
      throttle: 0, steer: 0, brake: false, hop: false, transfer: false, camera: false, visor: false, light: false,
    };
    this.pending = {};
    this.touch = new TouchControls(surface);
    this.desktop = new DesktopControls(surface, (name) => this.queue(name));
    this.gyro = new Gyro();
    this.enabled = false;
    this.sensitivity = 1;
    this.brakeId = -1;
    this.block = (e) => {
      if (e.target.closest?.('button, label, input, .flight-guide')) return;
      if (e.cancelable) e.preventDefault();
    };
    for (const type of BLOCK) surface.addEventListener(type, this.block, { passive: false });
    this.release = () => this.reset();
    window.addEventListener('blur', this.release);
    window.addEventListener('orientationchange', this.release);
    document.addEventListener('visibilitychange', this.release);
  }

  enable(enabled = true) {
    this.enabled = this.touch.enabled = this.desktop.enabled = enabled;
    this.reset();
  }

  queue(name) { if (this.enabled) this.pending[name] = true; }

  /** Drop held keys, fingers and one-shot actions on blur, rotation, guide and tab switches. */
  reset() {
    this.touch.reset();
    this.desktop.reset();
    this.gyro.recentre();
    this.gyro.lookPitch = this.gyro.lookYaw = 0;
    this.brakeId = -1;
    const s = this.state;
    s.lookYaw = s.lookPitch = s.moveX = s.moveY = s.throttle = s.steer = 0;
    s.brake = s.sprint = s.looking = false;
    for (const a of ACTIONS) s[a] = this.pending[a] = false;
  }

  poll(dt) {
    const s = this.state, t = this.touch, d = this.desktop;
    t.update(dt);
    const keyboard = d.moveX !== 0 || d.moveY !== 0;
    s.moveX = keyboard ? d.moveX : t.moveX;
    s.moveY = keyboard ? d.moveY : t.moveY;
    s.sprint = keyboard ? d.sprint : t.sprint;
    s.steer = keyboard ? Number(d.held.right) - Number(d.held.left) : t.steer;
    s.throttle = keyboard ? Number(d.held.forward) - Number(d.held.back) : t.throttle;
    s.brake = d.held.brake || this.brakeId !== -1;
    for (let i = 0; i < ACTIONS.length; i++) {
      const a = ACTIONS[i];
      s[a] = this.pending[a] === true;
      this.pending[a] = false;
    }
    s.hop ||= d.hop;
    s.looking = t.lookId !== -1 || d.dragging;
    s.lookYaw = (t.lookYaw + d.lookYaw) * this.sensitivity + this.gyro.lookYaw;
    s.lookPitch = (t.lookPitch + d.lookPitch) * this.sensitivity + this.gyro.lookPitch;
    t.lookYaw = t.lookPitch = d.lookYaw = d.lookPitch = 0;
    this.gyro.lookYaw = this.gyro.lookPitch = 0;
    d.hop = false;
    return s;
  }

  dispose() {
    this.touch.dispose();
    this.desktop.dispose();
    this.gyro.disable();
    for (const type of BLOCK) this.surface.removeEventListener(type, this.block);
    window.removeEventListener('blur', this.release);
    window.removeEventListener('orientationchange', this.release);
    document.removeEventListener('visibilitychange', this.release);
  }
}
