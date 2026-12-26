/** Vacuum soundscape: only what reaches the ear through the suit, the boots or the radio. */
export class SuitAudio {
  constructor(ctx) {
    this.ctx = ctx;
    this.volume = 0.8;
    this.master = this.#gain(0, ctx.destination);
    const muffle = this.#filter('lowpass', 1400, this.master);
    this.out = muffle;

    const n = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, n, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < n; i++) data[i] = Math.random() * 2 - 1;

    this.#osc('sine', 58, this.#gain(0.035, muffle));
    this.#osc('sine', 117, this.#gain(0.012, muffle));
    this.#loop(this.#filter('lowpass', 420, this.#gain(0.022, muffle)));       // suit fan
    this.breath = this.#gain(0, muffle);
    this.breathTone = this.#filter('bandpass', 600, this.breath, 0.9);
    this.#loop(this.breathTone);

    this.motor = this.#gain(0, muffle);
    const body = this.#filter('lowpass', 320, this.motor);
    this.drive = this.#osc('sawtooth', 40, body);
    this.whine = this.#osc('triangle', 80, body);
    this.rumble = this.#gain(0, muffle);
    this.#loop(this.#filter('lowpass', 130, this.rumble));

    this.nextBreath = this.nextRadio = this.nextRover = 0;
    this.stride = 0; this.grounded = true; this.seated = false;
    // iOS can interrupt a context (calls, lock screen); any later touch revives it.
    this.wake = () => { if (ctx.state !== 'running' && !document.hidden) ctx.resume().catch(() => {}); };
    addEventListener('pointerdown', this.wake, true);
    addEventListener('keydown', this.wake, true);
    this.mute(false);
  }

  #gain(value, to) { const g = this.ctx.createGain(); g.gain.value = value; g.connect(to); return g; }
  #filter(type, hz, to, q = 0.7) {
    const f = this.ctx.createBiquadFilter();
    f.type = type; f.frequency.value = hz; f.Q.value = q; f.connect(to);
    return f;
  }
  #osc(type, hz, to) {
    const o = this.ctx.createOscillator();
    o.type = type; o.frequency.value = hz; o.connect(to); o.start();
    return o;
  }
  #loop(to) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise; s.loop = true; s.connect(to); s.start();
  }
  #ramp(param, value, t = 0.08) { param.setTargetAtTime(value, this.ctx.currentTime, t); }

  mute(paused) { this.paused = paused; this.#ramp(this.master.gain, paused ? 0 : this.volume); }
  setVolume(v) { this.volume = v; this.mute(this.paused); }

  /** One-shot with a fast attack and exponential tail; nodes free themselves when done. */
  #hit(source, level, length, to, when = 0) {
    const t = this.ctx.currentTime + when, g = this.#gain(0, to);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t + length);
    source.connect(g);
    source.onended = () => { source.disconnect(); g.disconnect(); };
    source.start(t);
    source.stop(t + length + 0.02);
  }

  #boot(force) {
    const thud = this.ctx.createOscillator();
    thud.frequency.value = 62 + Math.random() * 16;
    this.#hit(thud, 0.22 * force, 0.16, this.out);
    const grit = this.ctx.createBufferSource();
    grit.buffer = this.noise;
    grit.playbackRate.value = 0.22 + Math.random() * 0.08;
    this.#hit(grit, 0.3 * force, 0.13, this.out);
  }

  #beep(hz, when) {
    const o = this.ctx.createOscillator();
    o.frequency.value = hz;
    this.#hit(o, 0.025, 0.09, this.master, when);
  }

  update(player, rover) {
    if (this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime, seated = rover.occupied;
    if (seated !== this.seated) { this.seated = seated; this.#beep(2525, 0); this.#beep(2475, 0.16); }

    const stride = Math.floor(player.phase / Math.PI + 0.5);
    if (!seated) {
      if (player.grounded && !this.grounded) this.#boot(Math.min(1.8, 0.6 + player.lastImpact * 0.6));
      else if (!player.grounded && this.grounded) this.#boot(0.5);
      else if (player.grounded && stride !== this.stride && player.speed > 0.15) this.#boot(0.8);
    }
    this.stride = stride; this.grounded = player.grounded;

    // Breathing quickens with exertion: inhale, then a softer, lower exhale.
    if (now >= this.nextBreath) {
      const effort = seated ? 0 : Math.min(1, player.speed / 3);
      const cycle = 4.6 - 2 * effort, g = this.breath.gain, f = this.breathTone.frequency;
      f.setTargetAtTime(850, now, 0.1);
      g.setTargetAtTime(0.045 + effort * 0.03, now, cycle * 0.1);
      g.setTargetAtTime(0, now + cycle * 0.32, 0.12);
      f.setTargetAtTime(480, now + cycle * 0.46, 0.1);
      g.setTargetAtTime(0.03 + effort * 0.02, now + cycle * 0.46, cycle * 0.08);
      g.setTargetAtTime(0, now + cycle * 0.74, 0.18);
      this.nextBreath = now + cycle;
    }
    if (!this.nextRadio) this.nextRadio = now + 12;
    if (now >= this.nextRadio) {
      this.#beep(2525, 0); this.#beep(1800, 0.11);
      this.nextRadio = now + 18 + Math.random() * 30;
    }
    if (now >= this.nextRover) {               // 20 Hz is plenty and keeps automation light
      this.nextRover = now + 0.05;
      const { speed, throttle, contacts } = rover.body;
      const load = Math.abs(throttle);
      this.#ramp(this.motor.gain, seated ? 0.025 + load * 0.05 + Math.min(0.04, speed * 0.012) : 0);
      this.#ramp(this.drive.frequency, 38 + speed * 16 + load * 10);
      this.#ramp(this.whine.frequency, 76 + speed * 52);
      this.#ramp(this.rumble.gain, seated && contacts ? Math.min(0.22, speed * 0.05) : 0);
    }
  }

  dispose() {
    removeEventListener('pointerdown', this.wake, true);
    removeEventListener('keydown', this.wake, true);
  }
}
