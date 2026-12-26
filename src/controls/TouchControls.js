const RADIUS = 64;                             // px of stick travel
const DEAD = 0.1;
const WALK_EDGE = 0.62;                        // inside: walk, proportional. Outside: lope.
const LOOK = 0.0042;                           // radians per px at rest
const LOOK_BOOST = 0.75;                       // extra gain on fast swipes
const LOOK_DECAY = 7;

/**
 * Left half: a stick that appears under the thumb. Right half: drag to look. Each finger is owned
 * by its pointerId from down to up, so the two never disturb each other.
 */
export class TouchControls {
  constructor(surface) {
    this.surface = surface;
    this.enabled = false;
    this.moveX = 0; this.moveY = 0; this.sprint = false;
    this.steer = this.throttle = 0;
    this.lookYaw = 0; this.lookPitch = 0;
    this.stickId = -1;
    this.lookId = -1;
    this.baseX = 0; this.baseY = 0;
    this.lastX = 0; this.lastY = 0; this.lastTime = 0;
    this.spinYaw = 0; this.spinPitch = 0;      // rad/s carried after the finger lifts

    this.stick = document.createElement('div');
    this.stick.className = 'stick';
    this.stick.setAttribute('aria-hidden', 'true');
    this.ring = document.createElement('div');
    this.ring.className = 'stick-ring';
    this.knob = document.createElement('div');
    this.knob.className = 'stick-knob';
    this.stick.append(this.ring, this.knob);
    surface.append(this.stick);

    this.down = (e) => this.#down(e);
    this.move = (e) => this.#move(e);
    this.up = (e) => this.#up(e);
    surface.addEventListener('pointerdown', this.down);
    surface.addEventListener('pointermove', this.move);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) surface.addEventListener(type, this.up);
  }

  #down(e) {
    if (e.target.closest?.('button, input, .flight-guide')) return;
    if (!this.enabled || e.pointerType === 'mouse') return;
    const left = e.clientX < this.surface.clientWidth * 0.5;
    if (left && this.stickId === -1) {
      this.stickId = e.pointerId;
      this.baseX = e.clientX;
      this.baseY = e.clientY;
      this.stick.style.transform = `translate3d(${this.baseX}px, ${this.baseY}px, 0)`;
      this.knob.style.transform = 'translate3d(0, 0, 0)';
      this.stick.classList.add('on');
    } else if (!left && this.lookId === -1) {
      this.lookId = e.pointerId;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.lastTime = e.timeStamp;
      this.spinYaw = this.spinPitch = 0;
    } else {
      return;
    }
    // A finger can vanish between dispatch and capture; without capture the events still arrive here.
    try { this.surface.setPointerCapture(e.pointerId); } catch (error) {
      if (error.name !== 'NotFoundError') throw error;
    }
  }

  #move(e) {
    if (e.pointerId === this.stickId) this.#moveStick(e.clientX, e.clientY);
    else if (e.pointerId === this.lookId) this.#moveLook(e.clientX, e.clientY, e.timeStamp);
  }

  #moveStick(x, y) {
    let dx = x - this.baseX, dy = y - this.baseY;
    const length = Math.hypot(dx, dy);
    if (length > RADIUS) {
      dx *= RADIUS / length;
      dy *= RADIUS / length;
      if (length > RADIUS * 1.35) {            // the base trails a thumb that wanders off
        this.baseX = x - dx * 1.35;
        this.baseY = y - dy * 1.35;
        this.stick.style.transform = `translate3d(${this.baseX}px, ${this.baseY}px, 0)`;
      }
    }
    this.knob.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    const push = Math.min(1, length / RADIUS);
    if (push < DEAD) {
      this.moveX = this.moveY = this.steer = this.throttle = 0;
      this.sprint = false;
    } else {
      // Driving has no walk-to-lope step. Give steering its own small centre detent.
      const gain = (push - DEAD) / (1 - DEAD) / Math.hypot(dx, dy);
      const steer = dx * gain, gas = -dy * gain;
      this.steer = Math.sign(steer) * Math.max(0, Math.abs(steer) - 0.072) / 0.928;
      this.throttle = Math.sign(gas) * Math.max(0, Math.abs(gas) - 0.05) / 0.95;
      this.sprint = push > WALK_EDGE;
      const speed = this.sprint
        ? 0.55 + 0.45 * ((push - WALK_EDGE) / (1 - WALK_EDGE))
        : (push - DEAD) / (WALK_EDGE - DEAD);
      const norm = speed / Math.hypot(dx, dy);
      this.moveX = dx * norm;
      this.moveY = -dy * norm;
    }
    this.stick.classList.toggle('fast', this.sprint);
  }

  #moveLook(x, y, time) {
    const dx = x - this.lastX, dy = y - this.lastY;
    const dt = Math.max(1, time - this.lastTime);
    this.lastX = x;
    this.lastY = y;
    this.lastTime = time;
    const pace = Math.hypot(dx, dy) / dt;      // px per ms
    const gain = LOOK * (1 + LOOK_BOOST * Math.min(1, pace / 1.6));
    const yaw = -dx * gain, pitch = -dy * gain * 0.85;
    this.lookYaw += yaw;
    this.lookPitch += pitch;
    const blend = Math.min(1, dt / 40);
    this.spinYaw += ((yaw * 1000) / dt - this.spinYaw) * blend;
    this.spinPitch += ((pitch * 1000) / dt - this.spinPitch) * blend;
  }

  #up(e) {
    if (e.pointerId === this.stickId) this.#releaseStick();
    else if (e.pointerId === this.lookId) {
      this.lookId = -1;
      if (e.type !== 'pointerup' || e.timeStamp - this.lastTime > 60) this.spinYaw = this.spinPitch = 0;
    }
  }

  #releaseStick() {
    this.stickId = -1;
    this.moveX = this.moveY = this.steer = this.throttle = 0;
    this.sprint = false;
    this.stick.classList.remove('on', 'fast');
  }

  update(dt) {
    if (this.lookId !== -1) return;
    this.lookYaw += this.spinYaw * dt * 0.5;
    this.lookPitch += this.spinPitch * dt * 0.5;
    const keep = Math.exp(-dt * LOOK_DECAY);
    this.spinYaw *= keep;
    this.spinPitch *= keep;
  }

  reset() {
    this.#releaseStick();
    this.lookId = -1;
    this.spinYaw = this.spinPitch = this.lookYaw = this.lookPitch = 0;
  }

  dispose() {
    this.surface.removeEventListener('pointerdown', this.down);
    this.surface.removeEventListener('pointermove', this.move);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) this.surface.removeEventListener(type, this.up);
    this.stick.remove();
  }
}
