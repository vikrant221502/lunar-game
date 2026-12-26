const DEG = Math.PI / 180;

/**
 * Optional gyroscope aim. Orientation is turned into a view direction and only its changes are
 * applied, so it adds to touch look instead of fighting it, in any screen rotation.
 */
export class Gyro {
  constructor() {
    this.active = false;
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.lastYaw = NaN;
    this.lastPitch = NaN;
    this.handler = (e) => this.#orient(e);
  }

  static available() {
    return 'DeviceOrientationEvent' in window && matchMedia('(pointer: coarse)').matches;
  }

  /** Must run inside a tap: iOS shows its permission prompt here. Resolves false if refused. */
  async enable() {
    const request = window.DeviceOrientationEvent?.requestPermission;
    if (request) {
      try {
        if ((await request.call(window.DeviceOrientationEvent)) !== 'granted') return false;
      } catch {
        return false;                          // iOS rejects when an embedding page withholds motion access
      }
    }
    this.recentre();
    window.addEventListener('deviceorientation', this.handler);
    // Desktop-class browsers expose the event but never fire it.
    const alive = await new Promise((resolve) => {
      const timer = setTimeout(() => finish(false), 900);
      const finish = (ok) => { clearTimeout(timer); window.removeEventListener('deviceorientation', seen); resolve(ok); };
      const seen = (e) => { if (e.beta !== null) finish(true); };
      window.addEventListener('deviceorientation', seen);
    });
    if (!alive) this.disable();
    this.active = alive;
    return alive;
  }

  disable() {
    window.removeEventListener('deviceorientation', this.handler);
    this.active = false;
  }

  recentre() { this.lastYaw = NaN; }

  #orient(e) {
    if (e.beta === null) return;
    // Third column of the Z-X'-Y'' device rotation: the direction out of the back of the phone.
    const a = e.alpha * DEG, b = e.beta * DEG, g = e.gamma * DEG;
    const x = -(Math.cos(a) * Math.sin(g) + Math.sin(a) * Math.sin(b) * Math.cos(g));
    const y = -(Math.sin(a) * Math.sin(g) - Math.cos(a) * Math.sin(b) * Math.cos(g));
    const z = -Math.cos(b) * Math.cos(g);
    const pitch = Math.asin(Math.min(1, Math.max(-1, z)));
    if (Math.abs(pitch) > 1.45) { this.lastYaw = NaN; return; }  // heading is undefined near vertical
    const yaw = Math.atan2(-x, y);
    if (!Number.isNaN(this.lastYaw)) {
      let d = yaw - this.lastYaw;
      if (d > Math.PI) d -= 2 * Math.PI;
      if (d < -Math.PI) d += 2 * Math.PI;
      this.lookYaw += d;
      this.lookPitch += pitch - this.lastPitch;
    }
    this.lastYaw = yaw;
    this.lastPitch = pitch;
  }
}
