import { Matrix4, Vector2, Vector3, Vector4, type Texture } from 'three';
import { Director, clamp, ease, easeInOut, mix } from './core/director';
import { Engine, type Quality } from './core/engine';
import { Ground } from './core/ground';
import { Input } from './core/input';
import { noiseTexture } from './core/noise';
import { Player } from './core/player';
import { Rig, type Framing } from './core/rig';
import { Score } from './core/score';
import { shared } from './core/shared';
import { Sound } from './core/sound';
import { Trace, blank, store, type Save, type Settings } from './core/state';
import type { Ui } from './ui/ui';
import type { Text } from './ui/text';
import { createDust } from './world/dust';
import { Figure } from './world/figure';
import { Flora } from './world/flora';
import { Islet } from './world/islet';
import { Lamp, createFlames } from './world/lamp';
import { SUN } from './world/light';
import { HIBIKI, ISLET, MOE, NAGARE, axisAngle, buildWorld, onAxis } from './world/plan';
import { RingStones } from './world/ring';
import { createSea, createSky } from './world/sky';
import { createStone } from './world/stone';
import type { Work } from './works/work';

export interface Place {
  k: number;
  /** Position on the axis the visitor is closest to. */
  lx: number;
  lz: number;
  spot: 'causeway' | 'plaza' | 'centre' | 'path' | 'work' | 'islet';
}

/** Where each work begins on its axis. */
export const THRESHOLD = [0, 52, 52, 40.4, 49.4, 48.5, 53.2];

export function locate(x: number, z: number): Place {
  const r = Math.hypot(x, z);
  const k = ((Math.round(Math.atan2(x, z) / axisAngle(1)) % 7) + 7) % 7;
  const a = axisAngle(k);
  const lx = x * Math.cos(a) - z * Math.sin(a);
  const lz = x * Math.sin(a) + z * Math.cos(a);
  if (Math.hypot(x - ISLET.x, z - ISLET.z) < 5.5) return { k: 0, lx, lz, spot: 'islet' };
  if (r < 4.6) return { k, lx, lz, spot: 'centre' };
  if (r < 28.6) return { k, lx, lz, spot: 'plaza' };
  if (k === 0) return { k, lx, lz, spot: 'causeway' };
  return { k, lx, lz, spot: lz > THRESHOLD[k] ? 'work' : 'path' };
}

const FRAMES: Record<Place['spot'], Framing> = {
  causeway: { distance: 6.6, pitch: 0.05, rise: 1.75, fov: 46 },
  plaza: { distance: 7.4, pitch: 0.09, rise: 1.8, fov: 46 },
  centre: { distance: 6.6, pitch: 0.22, rise: 1.6, fov: 44 },
  path: { distance: 6.2, pitch: 0.06, rise: 1.8, fov: 46 },
  work: { distance: 5.4, pitch: 0.14, rise: 1.6, fov: 46 },
  islet: { distance: 5.2, pitch: 0.12, rise: 1.3, fov: 42 },
};
/** Sky light that reaches the visitor inside each work. */
const SHADE = [1, 0.22, 0.05, 0.7, 1, 1, 0.8];

export class Stage {
  engine: Engine;
  world = buildWorld();
  stone: ReturnType<typeof createStone>;
  sky: ReturnType<typeof createSky>;
  sea = createSea();
  ring = new RingStones();
  figure = new Figure();
  lamp = new Lamp();
  dust: ReturnType<typeof createDust>;
  ground: Ground;
  flora: Flora;
  player: Player;
  rig: Rig;
  input: Input;
  director = new Director();
  sound = new Sound();
  score = new Score(this.sound);
  save: Save;
  trace: Trace;
  works: Work[] = [];
  /** Whatever is under the visitor's hands right now. */
  active: Work | null = null;
  place: Place = { k: 0, lx: 0, lz: 103, spot: 'causeway' };
  time = 0;
  ambient = 1;
  wind = 0;
  /** Amount of each property that has returned, by axis. */
  given = [0, 0, 0, 0, 0, 0, 0];
  walking = false;
  /** Extra light in the ring while it closes. */
  ringLight = 0;
  private gate = 0;
  private perch = new Vector3();
  private saved = 0;
  private halfway = new Vector2();
  onStep: ((x: number, z: number, wet: boolean) => void)[] = [];
  onFrame: ((dt: number) => void)[] = [];

  constructor(
    canvas: HTMLCanvasElement,
    public quality: Quality,
    lightA: Texture,
    public ui: Ui,
    public text: Text,
    public settings: Settings,
    save: Save | null,
  ) {
    this.engine = new Engine(canvas, quality);
    shared.uNoise.value = noiseTexture();
    this.stone = createStone(this.world.kit, lightA);
    const u = this.stone.uniforms;
    u.uSpectrumFrame.value = new Matrix4();
    u.uBobFrame.value = new Matrix4();
    u.uBobRow.value = new Vector2(0, 1);
    u.uBobs.value = Array.from({ length: 37 }, () => new Vector4());
    this.sky = createSky(quality.stars);
    this.dust = createDust(quality.dust);
    this.sea.uniforms.uMirror.value = this.engine.mirror.texture;
    this.sea.uniforms.uMirrorMatrix.value = this.engine.mirrorMatrix;
    const flames = createFlames(this.world.lanterns);
    this.engine.scene.add(
      this.stone.mesh, this.sky.dome, this.sky.stars, this.sea.mesh, this.ring.group,
      this.figure.group, this.lamp.points, flames, this.dust.points,
    );
    this.engine.notMirrored.push(this.sea.mesh, this.dust.points);
    this.engine.beforeMirror = () => {
      this.stone.mesh.material = this.stone.mirror;
      this.halfway.copy(shared.uResolution.value);
      shared.uResolution.value.set(this.engine.mirror.width, this.engine.mirror.height);
      for (const w of this.works) w.mirror?.(true);
    };
    this.engine.afterMirror = () => {
      this.stone.mesh.material = this.stone.material;
      shared.uResolution.value.copy(this.halfway);
      for (const w of this.works) w.mirror?.(false);
    };
    this.ground = new Ground(this.world.kit.floors, this.world.kit.colliders);
    this.flora = new Flora(quality.mobile ? 1200 : 4200, this.ground, (x, z) => {
      const p = locate(x, z);
      return p.spot === 'work' ? SHADE[p.k] : 1;
    }, quality.mobile ? 7 : 12);
    this.flora.from(...onAxis(6, 0, MOE.z));
    this.engine.scene.add(this.flora.mesh, new Islet(this).group);
    this.engine.notMirrored.push(this.flora.mesh);
    this.player = new Player(this.ground);
    this.rig = new Rig(this.engine.camera, this.ground);
    this.input = new Input(canvas);
    this.save = save ?? blank();
    this.trace = new Trace(this.save.path);
    this.input.claims = (x, y, corner) => !this.director.playing && !!this.active && (this.active.firm || !corner) && this.active.claims(x, y);
    this.input.onTap = (x, y) => this.tap(x, y);
    this.input.onKey = (code) => {
      if (this.director.playing && (code === 'Space' || code === 'Enter' || code === 'Escape')) this.director.skip();
    };
    this.input.onStick = (s) => this.ui.stick(s);
    this.player.onStep = (s) => {
      this.save.steps++;
      this.sound.echo = this.given[1];
      this.footstep(s.wet, s.left, s.pace);
      if (this.given[6] >= 1 && !s.wet) for (let i = 0; i < 2; i++) this.flora.step(s.x, s.z, s.y, this.time);
      for (const f of this.onStep) f(s.x, s.z, s.wet);
    };
    this.settle();
  }

  /** Put the world into the state the save describes. */
  settle() {
    const [x, z, heading, y] = this.save.at;
    this.player.place(x, z, heading, y);
    this.rig.snap(this.player, heading + Math.PI);
    for (let k = 1; k < 7; k++) this.given[k] = this.save.awake.includes(k) ? 1 : 0;
    for (const f of this.ring.fragments) f.t = this.given[f.k];
    this.gate = this.save.path.length ? Math.max(0, ...this.gateOf(this.nearestSouth())) : 0;
    this.figure.perch(this.player, this.perch);
    this.lamp.jump(this.perch);
    if (this.given[6]) this.flora.sow(this.trace.points);
    this.walkedBefore = this.save.metres;
    this.player.distance = 0;
    if (this.save.done) {
      this.dawn(1);
      this.score.day();
      this.ui.day(true);
    }
    this.apply();
  }

  private nearestSouth() {
    let z = 103;
    for (let i = 1; i < this.save.path.length; i += 3) z = Math.min(z, this.save.path[i]);
    return z;
  }
  private gateOf(z: number) {
    return [95, 81, 61, 47].map((q, i) => (z < q ? i + 1 : 0));
  }

  /** Bring the works in; called once, after their own set-up. */
  addWorks(works: Work[]) {
    this.works = works;
    for (const w of works) {
      w.awake = this.save.awake.includes(w.k);
      this.engine.scene.add(w.group);
    }
  }
  work(k: number) {
    return this.works.find((w) => w.k === k)!;
  }

  /* ------------------------------------------------------------ pointing */

  /** Ray through a point of the screen. */
  ray(x: number, y: number) {
    const o = this.engine.camera.position.clone();
    const d = new Vector3(x, y, 0.5).unproject(this.engine.camera).sub(o).normalize();
    return { o, d };
  }
  /** Where that ray meets the horizontal plane at height h. */
  onPlane(x: number, y: number, h: number): Vector3 | null {
    const { o, d } = this.ray(x, y);
    const t = (h - o.y) / d.y;
    return t > 0 && t < 400 ? o.addScaledVector(d, t) : null;
  }

  private tap(x: number, y: number) {
    if (this.director.playing) {
      this.director.skip();
      return;
    }
    if (!this.walking) return;
    if (this.active?.tap?.(x, y)) return;
    const { o, d } = this.ray(x, y);
    const p = new Vector3();
    for (let t = 1; t < 70; t += 0.2) {
      p.copy(o).addScaledVector(d, t);
      const f = this.ground.height(p.x, p.z, p.y + 0.05, 0.12, 0.25);
      if (f) {
        this.player.goal = { x: p.x, z: p.z, since: 0 };
        this.goalAt.set(p.x, f.y + 0.45, p.z);
        return;
      }
      if (p.y < 0) return;
    }
  }

  private damp = 0;
  private goalAt = new Vector3();
  private footstep(wet: boolean, left: boolean, pace: number) {
    const v = 1 + Math.floor(Math.random() * (wet ? 5 : 8));
    const at = { x: this.player.x, y: this.player.y, z: this.player.z };
    const gain = (wet ? 0.5 : 0.42) * (0.55 + 0.45 * clamp(pace / 4.5));
    this.sound.play(wet ? `water${v}` : `stone${v}`, { gain, rate: 0.94 + Math.random() * 0.12 + (left ? 0.015 : 0), at, reach: 9, echo: 0.8 });
    if (wet) this.damp = 14;
    else if (this.damp > 0) {
      // The hem goes on dripping for a while.
      if (Math.random() < this.damp / 12) this.sound.play(`drip${1 + Math.floor(Math.random() * 3)}`, { gain: 0.02 * this.damp, rate: 0.85 + Math.random() * 0.4, at, when: this.sound.now + 0.08 + Math.random() * 0.3, echo: 0.8 });
      this.damp--;
    }
    if (!wet && pace > 1.5 && Math.random() < 0.5) this.sound.play(`cloth${1 + Math.floor(Math.random() * 4)}`, { gain: 0.12, rate: 0.9 + Math.random() * 0.2, at, echo: 0.2 });
  }

  /* ----------------------------------------------------------- the world */

  /** Copy the state of the world into the shared uniforms. */
  apply() {
    const g = this.given;
    shared.uChroma.value.w = Math.max(shared.uChroma.value.w, g[2] >= 1 ? 1 : 0);
    shared.uStars.value = g[3];
    shared.uFlow.value = g[4];
    shared.uWord.value = g[5];
    shared.uLife.value = g[6];
    this.sound.echo = g[1];
    const warm = clamp(g[2] * 1.2);
    this.lamp.color.setRGB(1, mix(1, 0.8, warm), mix(1, 0.56, warm));
    const w = (v: number, n: number) => new Vector3(v, v * mix(1, 0.77, warm), v * mix(1, 0.5, warm)).multiplyScalar(n);
    const day = 1 - 0.85 * shared.uDawn.value;
    const local = shared.uLocal.value;
    local[0].copy(w(0.34, day));
    const count = g.reduce((a, b) => a + b, 0);
    local[1].copy(w(0.05 + 0.28 * clamp(count / 6), day));
    for (let k = 1; k < 7; k++) local[8 + k].copy(w(0.34 * g[k], day));
    for (const { k, light, hue } of this.works) {
      if (!k) continue;
      if (hue) local[1 + k].set(...hue).multiplyScalar(light * day);
      else local[1 + k].copy(w(0.34 * light, day));
    }
    const q = this.gate;
    shared.uGate.value.set(clamp(q), clamp(q - 1), clamp(q - 2), clamp(q - 3));
  }

  /** Sun height from below the horizon (0) to where it stays (1). */
  dawn(t: number) {
    const d = shared.uDawn;
    d.value = clamp(t * 1.6);
    const h = mix(-3.2, SUN[2].height, t ** 1.25);
    const turn = mix(0, SUN[2].turn, t);
    const [e, a] = [(h * Math.PI) / 180, (turn * Math.PI) / 180];
    shared.uSunDir.value.set(-Math.sin(a) * Math.cos(e), Math.max(-0.05, Math.sin(e)), Math.cos(a) * Math.cos(e));
    // Blend the three baked suns by height.
    const [l, m, u] = SUN.map((s) => s.height);
    const up = clamp((h + 0.9) / 1.9);
    const hh = clamp(h, l, u);
    const low = hh < m ? 1 - (hh - l) / (m - l) : 0;
    const high = hh > m ? (hh - m) / (u - m) : 0;
    shared.uSunMix.value.set(low * up, (1 - low - high) * up, high * up);
    this.engine.exposure = mix(1.3, 0.74, ease(clamp(t * 1.9)));
    this.engine.contrast = mix(0.42, 0.2, clamp(t * 2));
  }

  frame(dt: number) {
    const { player, rig, input } = this;
    this.time += dt;
    shared.uTime.value = this.time;
    shared.uFlowTime.value += dt * this.given[3];
    this.director.update(dt);
    input.sample();
    input.watching = this.director.playing;

    const p = (this.place = locate(player.x, player.z));
    const here = (p.spot === 'work' ? this.work(p.k) : p.spot === 'centre' ? this.work(0) : null) ?? null;
    if (here !== this.active) {
      this.active?.leave?.();
      this.active = here;
      here?.enter?.();
      if (here && this.walking && !this.director.playing) this.ui.label(here.label());
      else if (!here) this.ui.label(null);
    }

    // Walking is relative to where the camera looks.
    let wx = 0;
    let wz = 0;
    if (this.walking && !this.director.playing) {
      let fx = rig.at.x - rig.eye.x;
      let fz = rig.at.z - rig.eye.z;
      const l = Math.hypot(fx, fz) || 1;
      fx /= l;
      fz /= l;
      wx = fx * input.move.y - fz * input.move.x;
      wz = fz * input.move.y + fx * input.move.x;
    } else player.goal = null;
    player.limit = here?.pace ?? 9;
    player.update(dt, wx, wz, input.run);
    if (this.walking) {
      this.save.seconds += dt;
      this.trace.add(player.x, player.z, this.save.seconds);
    }

    // Causeway lanterns catch light one pair after another.
    if (this.walking) {
      const target = p.k === 0 || p.spot === 'plaza' ? Math.max(0, ...this.gateOf(player.z)) : this.gate;
      if (target > this.gate) {
        if (Math.floor(this.gate) < target && this.gate === Math.floor(this.gate)) this.sound.play('flame', { gain: 0.35, at: { x: 0, y: 1.5, z: [92, 78, 58, 44][Math.min(3, Math.floor(this.gate))] } });
        this.gate = Math.min(target, this.gate + dt * 0.9);
      }
    }

    // The lamp flies ahead to the place the visitor pointed at, and waits there.
    this.lamp.target = player.goal && Math.hypot(player.goal.x - player.x, player.goal.z - player.z) > 1.6 ? this.goalAt : null;
    this.lamp.press = Math.max(0, this.lamp.press - dt * 4);
    this.wind += ((this.given[4] * 0.35 + this.given[6] * 0.15) - this.wind) * (1 - Math.exp(-dt));
    const shade = p.spot === 'work' ? SHADE[p.k] : 1;
    this.ambient += (shade - this.ambient) * (1 - Math.exp(-dt * 1.4));
    this.lamp.power += ((here?.glow ?? mix(1.1, 1.8, 1 - this.ambient)) * (1 - 0.6 * shared.uDawn.value) - this.lamp.power) * (1 - Math.exp(-dt * 2));
    rig.framing = here?.framing ?? FRAMES[p.spot];
    rig.confine = here?.confine ? (eye) => here.confine!(eye) : null;
    if (!this.director.playing && this.walking) rig.view = null;
    this.figure.perch(player, this.perch);
    for (const w of this.works) w.update(dt, w === here);
    for (const f of this.onFrame) f(dt);
    this.apply();
    this.lamp.update(dt, this.time, this.perch);
    this.figure.update(dt, this.time, player, this.wind, this.ambient);
    this.ring.sway = this.given[3];
    this.ring.glow = (0.55 * clamp(this.given.reduce((a, b) => a + b, 0) / 6) + 0.25) * (1 - 0.6 * shared.uDawn.value) + this.ringLight * 2.2;
    this.score.update(dt, this.given);
    this.ring.update(dt, this.time);

    rig.breathe = this.settings.calm ? 0 : 1;
    rig.update(dt, this.time, player, input);
    this.figure.show(clamp((rig.eye.distanceTo(new Vector3(player.x, player.y + 1.2, player.z)) - 0.75) / 0.6));
    const du = this.dust.uniforms;
    du.uAmbient.value = this.ambient;
    const [hx, hz] = onAxis(1, 0, HIBIKI.z);
    du.uBeam.value.set(hx, hz, HIBIKI.oculus * 1.02, Math.hypot(player.x - hx, player.z - hz) < 14 ? shared.uShaft.value : 0);
    shared.uPlane.value = this.active?.k === 4 ? NAGARE.water : 0;

    const yaw = Math.atan2(rig.at.x - rig.eye.x, rig.at.z - rig.eye.z) + Math.PI;
    this.sound.listen(rig.eye.clone().lerp(new Vector3(player.x, player.y + 1.6, player.z), 0.6), yaw);
    input.flush();
    this.engine.render();

    this.saved += dt;
    if (this.walking && this.saved > 5) this.persist();
  }

  persist() {
    this.saved = 0;
    const s = this.save;
    s.at = [this.player.x, this.player.z, this.player.heading, this.player.y];
    s.path = this.trace.points;
    s.metres = this.walked;
    for (const w of this.works) w.remember?.(s);
    store(s);
  }
  private walkedBefore = 0;
  /** Metres walked in the whole visit. */
  get walked() {
    return this.walkedBefore + this.player.distance;
  }

  /** Move to the entrance of a work without walking there. */
  async travel(k: number) {
    await this.director.scene(async () => {
      await this.fade(0, 0.5);
      const [x, z, heading] = k === 0 ? [0, 11.5, Math.PI] : this.entrance(k);
      this.player.place(x, z, heading, 1.2);
      this.rig.view = null;
      this.rig.snap(this.player, heading + Math.PI);
      this.figure.perch(this.player, this.perch);
      this.lamp.jump(this.perch);
      await this.fade(1, 0.8);
    });
  }
  entrance(k: number): [number, number, number] {
    const a = axisAngle(k);
    const [x, z] = onAxis(k, 0, THRESHOLD[k] - 3.4);
    return [x, z, a];
  }
  fade(to: number, seconds: number) {
    const from = this.engine.fade;
    return this.director.to(seconds, (t) => {
      this.engine.fade = mix(from, to, ease(t));
    });
  }

  /* ------------------------------------------------------------ waking */

  /** A work has woken: give its property back and lift its stone. */
  async awaken(k: number) {
    if (this.save.awake.includes(k)) return;
    this.save.awake.push(k);
    this.save.when.push(this.save.seconds);
    this.work(k).awake = true;
    this.persist();
    const f = this.ring.at(k);
    if (k === 6) this.flora.sow(this.trace.points);
    await this.director.scene(async () => {
      this.ui.label(null);
      this.ui.skippable(true);
      this.input.release();
      const give = this.director.to(k === 2 ? 11 : 7, (t) => {
        this.given[k] = k === 2 ? clamp(t * 2.5) : ease(t);
        if (k === 2) {
          const c = shared.uChroma.value;
          const [x, z] = onAxis(2, 0, 64);
          c.set(x, z, 30 + 520 * t ** 2.2, t >= 1 ? 1 : 0);
        }
      });
      this.sound.play('returned', { gain: 0.42, bus: 'music', echo: 0.8 });
      await this.director.wait(k === 2 ? 1.2 : 0.6);

      // From low over the water, watch the stone leave the sea before its own work.
      const [turn, far, low, lead] = VIEW[k];
      const a = axisAngle(k - 0.5) + turn;
      const look = () => new Vector3(f.centre.x, Math.max(1.5, f.centre.y * lead + 0.6), f.centre.z);
      const view = { eye: new Vector3(Math.sin(a) * far, low, Math.cos(a) * far), at: look(), fov: 46 };
      await this.fade(0, 0.35);
      this.rig.view = view;
      this.rig.cut();
      const back = this.fade(1, 0.7);
      this.ui.say(this.text.works[k].returned, 5);
      this.sound.play('rise', { gain: 0.62, at: f.centre, reach: 40, echo: 0.6 });
      this.ring.pour(k);
      await this.director.to(8.2, (t) => {
        f.t = t;
        view.at.copy(look());
        view.eye.y = low + easeInOut(t) * 1.4;
      });
      f.t = 1;
      this.sound.play('lock', { gain: 0.72, at: f.centre, reach: 50, echo: 1 });
      await back;
      await this.director.wait(1.1);
      await this.fade(0, 0.4);
      this.rig.view = null;
      this.rig.cut();
      await this.fade(1, 0.7);
      this.ui.skippable(false);
      await give;
      if (this.save.awake.length === 6) {
        this.ui.say(this.text.allAwake, 4.5);
        void this.director.wait(4.8).then(() => this.ui.say(this.text.toTable, 6));
      }
    });
    this.persist();
  }

  begin() {
    // Someone who left inside a work comes back inside it: enter it again, now that it can be heard.
    this.active?.leave?.();
    this.active = null;
    this.walking = true;
    this.input.enabled = true;
  }
}

/** Cameras for the six stones: offset from their own angle, distance, height, and how far the gaze follows them up. */
const VIEW: [number, number, number, number][] = [
  [0, 0, 0, 0], [-0.36, 58, 2.4, 0.8], [-0.24, 46, 2, 0.72], [-0.42, 44, 2, 0.72], [0.44, 40, 2, 0.72], [-0.42, 44, 2, 0.72], [-0.4, 40, 2, 0.72],
];
