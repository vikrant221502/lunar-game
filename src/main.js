import { GLSL3, Matrix4, PerspectiveCamera, RawShaderMaterial, Scene } from 'three';
import { BaseCamp } from './base/BaseCamp.js';
import { DynamicResolution } from './core/DynamicResolution.js';
import { FloatingOrigin } from './core/FloatingOrigin.js';
import { detectQuality } from './core/Quality.js';
import { Renderer } from './core/Renderer.js';
import { Dust } from './effects/Dust.js';
import { Footwork } from './effects/Footwork.js';
import { Prints } from './effects/Prints.js';
import { AstronautCaster } from './lighting/AstronautCaster.js';
import { CampShadow } from './lighting/CampShadow.js';
import { EnvironmentMap } from './lighting/EnvironmentMap.js';
import { Headlamp } from './lighting/Headlamp.js';
import { Lamps } from './lighting/Lamps.js';
import { LunarLight } from './lighting/LunarLight.js';
import { SunShadow } from './lighting/SunShadow.js';
import { InputManager } from './controls/InputManager.js';
import { AstronautController } from './physics/AstronautController.js';
import { Solids } from './physics/Solids.js';
import { TerrainCollider } from './physics/TerrainCollider.js';
import { SuitTelemetry } from './physics/SuitTelemetry.js';
import { HelmetVisor } from './post/HelmetVisor.js';
import { LunarRover } from './rover/LunarRover.js';
import { PARKING } from './rover/layout.js';
import { Guide } from './ui/Guide.js';
import { PostPipeline } from './post/PostPipeline.js';
import { DEPTH_ONLY_FRAG, REGOLITH_FRAG, TERRAIN_VERT } from './shaders/regolith.js';
import { Sky } from './sky/Sky.js';
import { Boulders } from './terrain/Boulders.js';
import { APRON, SEGMENTS, TILE } from './terrain/ChunkGenerator.js';
import { DetailTextures } from './terrain/DetailTextures.js';
import { TerrainManager } from './terrain/TerrainManager.js';
import { SuitAudio } from './audio/SuitAudio.js';
import { Settings } from './ui/Settings.js';
import { Hud } from './ui/Hud.js';
import { Loader } from './ui/Loader.js';

const SPAWN = { x: -8.25, z: 16.85, pitch: -0.124 };
const LANDING = { x: -27, z: -13 };             // planned; the base settles on the flattest ground near it
const NEAR = 0.1;
const FAR = 24000;
const MAX_FRAME = 0.1;                         // seconds simulated after a stall

const pause = () => new Promise((resolve) => setTimeout(resolve, 0));

export class MoonGame {
  /**
   * @param {HTMLElement} root
   * @param {{ createWorker: () => Worker }} options
   */
  constructor(root, { createWorker }) {
    this.root = root;
    root.classList.add('moon-root');
    this.createWorker = createWorker;
    this.guide = new Guide(root);
    this.loader = new Loader(root, this.guide);
    this.running = false;
    this.lost = false;
    this.lastTime = 0;
    this.frameInfo = { calls: 0, triangles: 0 };
    this.tick = (time) => this.#frame(time);
  }

  async start() {
    if (!Renderer.supported()) {
      this.loader.fail('WebGL 2 is unavailable', 'This browser or device cannot run the simulation. Try a current Chrome or Safari.');
      return;
    }
    try {
      // Let the mission plate paint before compiling the world; dial stencils use this font too.
      await pause();
      await document.fonts?.load('700 24px Archivo');
      this.#build();
      await this.#prepare();
    } catch (error) {
      console.error(error);
      this.loader.fail('Start-up stopped', `The graphics system reported: ${error.message}`);
      return;
    }
    const { audio } = await this.loader.ready();
    this.audio = audio;
    this.hud.show();
    if (audio) this.sound = new SuitAudio(audio);
    this.settings = new Settings(this.root, { input: this.input, hud: this.hud, sound: this.sound, quality: this.quality });
    this.hud.update(this.telemetry, this.rover, this.player, this.visor.enabled, this.headlamp.on);
    const modal = open => {
      this.sound?.mute(open);
      this.input.enable(!open);
      this.hud.layer.inert = open;
      this.lastTime = 0;
      if (open && this.input.desktop.locked) document.exitPointerLock();
      else if (!open && !this.hud.touch) this.input.desktop.requestLock();
    };
    this.guide.onchange = open => {
      if (open) this.settings.show(false);
      modal(open);
    };
    this.settings.onchange = modal;
    this.input.enable();
    this.input.desktop.onLockRefused = () => this.hud.say('Hold the mouse button and drag to look.');
    if (!this.quality.touch) this.input.desktop.requestLock();
    this.running = true;
    this.lastTime = 0;
    requestAnimationFrame(this.tick);
  }

  #build() {
    this.quality = detectQuality();
    this.renderer = new Renderer(this.root, this.quality);
    const defines = this.renderer.halfFloat ? {} : { LDR_TARGET: 1 };
    this.light = new LunarLight();
    this.origin = new FloatingOrigin();
    this.scene = new Scene();
    this.camera = new PerspectiveCamera(60, 1, NEAR, FAR);
    this.camera.rotation.order = 'YXZ';
    this.viewProjection = new Matrix4();
    this.detail = new DetailTextures(this.quality.anisotropy);
    this.shadow = new SunShadow(this.light, this.quality.shadowSize);

    const grid = { SEGMENTS, TILE, APRON, SPLIT: this.quality.split.toFixed(3) };
    const eye = { value: this.camera.position };
    this.lamps = new Lamps(defines);
    this.headlamp = new Headlamp();
    this.environment = new EnvironmentMap(this.light);
    this.terrainUniforms = {
      ...this.light.uniforms, ...this.shadow.uniforms,
      uEye: eye, uHeights: { value: null }, uShade: { value: null },
      uGround: { value: this.detail.ground }, uFractal: { value: this.detail.fractal },
    };
    const material = new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader: TERRAIN_VERT, fragmentShader: REGOLITH_FRAG,
      defines: { ...defines, ...grid, POM_STEPS: this.quality.pomSteps }, uniforms: this.terrainUniforms,
    });
    const shadowMaterial = new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader: TERRAIN_VERT, fragmentShader: DEPTH_ONLY_FRAG,
      defines: { ...grid, SHADOW_CASTER: 1 }, uniforms: { uEye: eye, uHeights: this.terrainUniforms.uHeights },
      polygonOffset: true, polygonOffsetFactor: 2.5, polygonOffsetUnits: 8,
    });
    this.terrain = new TerrainManager({
      renderer: this.renderer.gl, material, shadowMaterial, sunTan: this.light.sunTan, quality: this.quality,
      createWorker: this.createWorker,
    });
    this.terrainUniforms.uHeights.value = this.terrain.pool.heightTexture;
    this.terrainUniforms.uShade.value = this.terrain.pool.shadeTexture;

    // Uniform objects are shared by reference, so one write per frame reaches every material.
    const lit = {
      ...this.light.uniforms, ...this.shadow.uniforms, ...this.lamps.uniforms, ...this.environment.uniforms,
      uEye: eye, uFoil: { value: this.detail.foil }, uRock: { value: this.detail.rock },
    };
    this.camp = new BaseCamp({ terrain: this.terrain, light: this.light, uniforms: lit, defines, near: LANDING });
    this.campShadow = new CampShadow(this.light, this.camp, this.quality.shadowSize);
    for (const target of [this.terrainUniforms, this.camp.mesh.material.uniforms, lit]) {
      Object.assign(target, this.campShadow.uniforms);
    }
    Object.assign(this.terrainUniforms, this.lamps.uniforms, this.camp.uniforms);
    const marks = { uEye: eye, ...this.light.uniforms, ...this.shadow.uniforms, ...this.campShadow.uniforms };
    this.boulders = new Boulders({
      terrain: this.terrain, sunTan: this.light.sunTan, uniforms: lit, decalUniforms: marks, defines,
      clearings: [{ x: this.camp.x, z: this.camp.z, r: 12 }, { x: SPAWN.x, z: SPAWN.z, r: 3 },
        { x: PARKING.x, z: PARKING.z, r: 2.5 }],
    });
    this.prints = new Prints({ uniforms: marks, defines, capacity: 1280, anisotropy: this.quality.anisotropy });
    this.dust = new Dust({ uniforms: marks, defines, capacity: 1024 });

    this.astronaut = new AstronautCaster();
    this.shadow.scene.add(this.terrain.shadowMesh, this.astronaut.mesh, this.boulders.nearCasters.mesh, this.boulders.farCasters.mesh);
    this.shadow.onCascade = (cascade) => this.terrain.limitCasters(cascade === this.shadow.near);
    this.scene.add(
      this.terrain.mesh, this.camp.mesh, this.boulders.near.mesh, this.boulders.far.mesh, this.boulders.shadows.mesh,
      this.prints.mesh, this.dust.mesh, this.lamps.mesh,
    );
    this.sky = new Sky(this.scene, this.light, defines);
    this.visor = new HelmetVisor(this.environment);
    this.post = new PostPipeline(this.renderer, defines, this.visor);
    this.rover = new LunarRover({
      terrain: this.terrain, boulders: this.boulders, fixed: this.camp.solids, prints: this.prints, dust: this.dust,
      scene: this.scene, shadow: this.shadow, uniforms: lit, terrainUniforms: this.terrainUniforms,
      defines, anisotropy: this.quality.anisotropy,
    });
    this.telemetry = new SuitTelemetry(this.camp);
    this.resolution = new DynamicResolution(this.quality.minScale);
    this.collider = new TerrainCollider(this.terrain);
    this.collider.solids = new Solids(this.boulders, this.camp.solids.concat(this.rover.contacts.parked));
    this.player = new AstronautController(this.collider);
    this.footwork = new Footwork(this.player, this.terrain, this.prints, this.dust);
    this.input = new InputManager(this.root);
    this.hud = new Hud(this.root, this.input, this.guide);
    this.#resize();

    const { canvas } = this.renderer;
    this.onLost = (e) => { e.preventDefault(); this.lost = true; this.input.reset(); this.hud.say('Graphics link lost. Reacquiring.', 60); };
    this.onRestored = () => this.#restore();
    this.onVisibility = () => this.#visibility();
    canvas.addEventListener('webglcontextlost', this.onLost);
    canvas.addEventListener('webglcontextrestored', this.onRestored);
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  /** Everything slow happens here, behind the loader: bakes, shader compiles, first terrain. */
  async #prepare() {
    const { loader } = this;
    const gl = this.renderer.gl;
    loader.setSteps([
      { id: 'detail', label: 'Regolith mapping', weight: 1 },
      { id: 'earth', label: 'Earth and stars', weight: 1 },
      { id: 'camp', label: 'Base deployment', weight: 1 },
      { id: 'shaders', label: 'Visor calibration', weight: 2 },
      { id: 'terrain', label: 'Site survey', weight: 5 },
      { id: 'rover', label: 'Rover check', weight: 1 },
    ]);
    await pause();
    loader.progress('detail', 0.1);
    await pause();
    this.detail.bake(gl);
    loader.progress('detail', 1);
    loader.progress('earth', 0.1);
    await pause();
    this.sky.bake(gl);
    loader.progress('earth', 1);
    this.environment.bake(gl);
    loader.progress('camp', 0.3);
    await pause();
    while (!this.boulders.settled) {
      this.boulders.stream(SPAWN.x, SPAWN.z, 40);
      await pause();
    }
    loader.progress('camp', 1);
    loader.progress('shaders', 0.1);
    await pause();
    // Everything that could appear later is compiled now, visible or not.
    for (const child of [...this.scene.children, ...this.shadow.scene.children]) child.visible = true;
    // Compile off-thread where the driver can; otherwise block here rather than mid-game.
    const parallel = gl.extensions.has('KHR_parallel_shader_compile');
    for (const [scene, camera] of [
      [this.scene, this.camera], [this.campShadow.scene, this.campShadow.camera], [this.shadow.scene, this.shadow.near.camera],
      [this.post.pass.scene, this.post.pass.camera], [this.post.exposure.pass.scene, this.post.exposure.pass.camera],
    ]) {
      if (parallel) await gl.compileAsync(scene, camera);
      else gl.compile(scene, camera);
      await pause();
    }
    loader.progress('shaders', 0.9);

    this.#spawn();
    await this.#streamAll((f) => loader.progress('terrain', f));
    this.#spawn();
    loader.progress('rover', 0.15);
    this.rover.place();
    this.telemetry.update(0, this.player, this.rover, this.view, false);
    this.post.exposure.reset();
    this.#render(0);                           // drivers finish compiling on first real use
    this.#render(0);
    loader.progress('shaders', 1);
    loader.progress('terrain', 1);
    loader.progress('rover', 1);
  }

  /** Centre the LRV in portrait; in landscape include the lander to its right. */
  #spawn() {
    this.#resize();
    const roverYaw = Math.atan2(SPAWN.x - PARKING.x, SPAWN.z - PARKING.z);
    const campYaw = Math.atan2(SPAWN.x - this.camp.x, SPAWN.z - this.camp.z);
    const frame = Math.min(0.48, Math.max(0, (this.renderer.aspect - 0.44) * 0.69));
    this.player.place(SPAWN.x, SPAWN.z, roverYaw + frame * (campYaw - roverYaw), SPAWN.pitch);
  }

  /** Run the terrain streamer to completion around the player, off the frame clock. */
  async #streamAll(report) {
    let peak = 1;
    for (;;) {
      this.#placeCamera();
      this.terrain.update(this.player.eye.x, this.player.eye.y, this.player.eye.z, this.origin.x, this.origin.z, this.viewProjection);
      if (this.terrain.settled) return;
      const done = this.terrain.stats.generated;
      peak = Math.max(peak, done + this.terrain.missing);
      report?.(Math.min(0.99, done / Math.max(peak, 215)));
      await new Promise((resolve) => setTimeout(resolve, 4));
    }
  }

  #resize() {
    if (!this.renderer.resize()) return;
    const { aspect } = this.renderer;
    this.camera.aspect = aspect;
    this.baseFov = aspect >= 1.2 ? 64 : Math.min(88, 64 + (1.2 - aspect) * 31);
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
    this.post.resize();
    this.resolution.reset();
  }

  /** Chase cameras may be several metres away from the physics body. Stream for the eye,
   * centre the shadow cascades and obstacle window on the occupant. */
  get view() { return this.rover.occupied ? this.rover.camera : this.player; }
  get actor() { return this.rover.occupied ? this.rover.body : this.player; }

  #placeCamera() {
    const { eye, yaw, pitch } = this.view;
    const fov = this.rover.occupied && this.rover.camera.cockpit ? this.baseFov + 7 : this.baseFov;
    if (this.camera.fov !== fov) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.origin.update(eye.x, eye.z);
    this.camera.position.set(eye.x - this.origin.x, eye.y, eye.z - this.origin.z);
    this.camera.rotation.set(pitch, yaw, eye.roll);
    this.camera.updateMatrixWorld(true);
    this.viewProjection.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
  }

  #frame(time) {
    if (!this.running) return;
    requestAnimationFrame(this.tick);
    if (this.lost || this.guide.open || this.settings.open || document.hidden) return;
    const ms = this.lastTime === 0 ? 1000 / 60 : time - this.lastTime;
    this.lastTime = time;
    const dt = Math.min(MAX_FRAME, ms / 1000);
    this.#resize();
    this.resolution.update(ms);
    this.#simulate(dt);
    this.#render(dt);
    this.sound?.update(this.player, this.rover);
    this.settings.frame(ms, this.frameInfo.calls, this.resolution.scale);
  }

  #simulate(dt) {
    const input = this.input.poll(dt);
    const { rover, player, visor, headlamp } = this;
    if (input.visor) {
      visor.enabled = !visor.enabled;
      if (rover.occupied && !rover.camera.cockpit && !input.camera) this.hud.say(`Cockpit visor ${visor.enabled ? 'on' : 'off'}`, 1.4);
    }
    if (input.light) {
      if (rover.occupied) rover.lights = !rover.lights;
      else headlamp.on = !headlamp.on;
    }
    if (input.transfer) {
      const refusal = rover.transfer(player);
      if (refusal) this.hud.say(refusal);
      else {
        this.input.touch.stick.classList.toggle('vehicle', rover.occupied);
        this.input.reset();
        this.post.exposure.reset();
        this.footwork.wasGrounded = true;
      }
    }
    if (rover.occupied) rover.update(dt, input, this.renderer.aspect);
    else {
      player.look(input.lookYaw, input.lookPitch);
      player.update(dt, input);
      this.footwork.update();
    }
    this.telemetry.update(dt, player, rover, this.view, headlamp.on);
    this.hud.update(this.telemetry, rover, player, visor.enabled, headlamp.on);
  }

  #render(dt) {
    const gl = this.renderer.gl;
    const { eye, yaw } = this.view;
    const actor = this.actor;
    gl.info.reset();
    this.#placeCamera();
    this.terrain.update(eye.x, eye.y, eye.z, this.origin.x, this.origin.z, this.viewProjection);
    this.shadow.update(actor.x, actor.y, actor.z, yaw, this.origin);
    this.terrain.updateShadowCasters(this.shadow, this.origin.x, this.origin.z);
    this.astronaut.mesh.visible = !this.rover.occupied;
    if (!this.rover.occupied) this.astronaut.update(this.player, this.origin);
    this.post.setScale(this.resolution.scale);
    const pixelsPerRadian = this.post.renderHeight * 0.5 * this.camera.projectionMatrix.elements[5];
    this.#updateWorld(dt, pixelsPerRadian);
    this.sky.update(pixelsPerRadian, this.renderer.pixelRatio * this.resolution.scale);
    this.campShadow.render(gl);
    this.shadow.render(gl);
    this.post.render(this.scene, this.camera, this.light.sunDirection, dt, !this.rover.occupied || this.rover.camera.cockpit);
    this.frameInfo.calls = gl.info.render.calls;
    this.frameInfo.triangles = gl.info.render.triangles;
  }

  /** Everything standing on, thrown from or pressed into the ground. */
  #updateWorld(dt, pixelsPerRadian) {
    const { origin, actor, view, rover } = this;
    this.boulders.stream(actor.x, actor.z);
    this.boulders.update(view.eye, origin, this.terrain.frustum);
    this.lamps.begin();
    this.camp.update(dt, origin, this.lamps);
    rover.model.update(rover, origin, this.lamps, view.eye);
    this.headlamp.update(this.camera, this.lamps, rover.occupied);
    this.lamps.end();
    this.campShadow.update(origin);
    this.prints.update(origin);
    this.dust.update(dt, origin, pixelsPerRadian);
  }

  #restore() {
    // Three re-uploads what it owns; baked and streamed textures are ours to rebuild.
    const gl = this.renderer.gl;
    this.terrain.handleContextRestored();
    this.detail.bake(gl);
    this.sky.bake(gl);
    this.environment.bake(gl);
    this.campShadow.stale = true;
    this.post.exposure.reset();
    this.lastTime = 0;
    this.lost = false;
    this.hud.say('Graphics link restored.', 2);
  }

  #visibility() {
    this.lastTime = 0;
    this.resolution?.reset();
    if (!this.audio) return;
    if (document.hidden) void this.audio.suspend();
    else void this.audio.resume();
  }

  dispose() {
    this.running = false;
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.renderer.canvas.removeEventListener('webglcontextlost', this.onLost);
    this.renderer.canvas.removeEventListener('webglcontextrestored', this.onRestored);
    this.loader.dispose();
    this.guide.dispose();
    this.settings?.dispose();
    this.sound?.dispose();
    this.input.dispose();
    this.rover.dispose();
    this.hud.dispose();
    this.terrain.dispose();
    this.astronaut.dispose();
    for (const part of [this.camp, this.campShadow, this.boulders, this.prints, this.dust, this.lamps, this.environment]) part.dispose();
    this.shadow.dispose();
    this.sky.dispose();
    this.detail.dispose();
    this.post.dispose();
    void this.audio?.close();
    this.renderer.gl.dispose();
    this.renderer.canvas.remove();
  }
}
