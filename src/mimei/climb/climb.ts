import { Scene, Vector3 } from 'three';
import type { Driven } from '../beast/pup';
import { GLOW, Glow } from '../beast/glow';
import { clamp, mix } from '../core/director';
import type { View } from '../core/rig';
import type { Realm, Stage } from '../stage';
import { Bloom } from './bloom';
import { Course, DEW, PACE, REINS, ROOT, wrap, type Drop, type Happening, type Pad } from './course';
import { Dew } from './dew';
import { Pads } from './pads';
import { Wood, lantern } from './wood';

const { sin, cos, hypot, exp, floor, max, min, abs, random, atan2, PI } = Math;
const any = (n: number) => 1 + floor(random() * n);
/** Every step upwards is the next note; every turn begins the row again a little higher. */
const SCALE = [50, 53, 57, 58, 62, 65, 69, 70, 74, 77, 81];
export const clock = (t: number) => (t < 60 ? t.toFixed(1) : `${floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`);

/**
 * A tree in the middle of the sea that grows while it is climbed. The small dog
 * is always two places ahead and shows the way; at the top the tree blossoms,
 * the fuller the more dew was gathered.
 */
export class Climb implements Realm {
  scene = new Scene();
  outside = true;
  floors: Course['floors'] = [];
  colliders: Course['colliders'] = [];
  framing = { distance: 8, pitch: 0.2, rise: 1.8, fov: 48 };
  pace = PACE;
  eyes = { eye: new Vector3(0, 6, 16), at: new Vector3(0, 2, 0), fov: 48 } satisfies View;
  private course = new Course();
  private pads: Pads | null = null;
  private wood: Wood | null = null;
  private bloom: Bloom | null = null;
  private glow = new Glow(80);
  private dew = new Dew();
  private phase: 'wait' | 'play' | 'end' = 'wait';
  private ended = false;
  private told = false;
  private since = 0;
  private stem = 0;
  private morning = 0;
  private goal = 0;
  private wants = false;
  private note = '';
  /** Angle from which the tree is seen; it follows the visitor softly. */
  private turn = 0;
  private high = 0;
  /** The dog: on which place it is, and its leap to the next. */
  private dog = { at: 0, hop: null as { from: Vector3; to: Pad; t: number; long: number } | null, x: 0, y: 0, z: 0, heading: 0, wait: 0 };
  private driven: Driven = { x: 0, y: 0, z: 0, heading: 0, speed: 0, turning: 0, air: false, rise: 0, dazed: 0 };

  constructor(private s: Stage) {
    this.renew();
  }

  async prepare() {
    const { s, scene } = this;
    const { mobile } = s.quality;
    const wait = () => new Promise((r) => setTimeout(r, 0));
    const { pads, top } = this.course;
    this.wood = new Wood(pads, top, mobile);
    await wait();
    this.pads = new Pads(pads, mobile);
    await wait();
    this.bloom = new Bloom(this.wood.tips, pads, top, mobile);
    scene.add(this.wood.group, this.pads.group, this.bloom.group, this.glow.points, this.dew.mesh);
    s.engine.notMirrored.push(this.bloom.group, this.glow.points);
    s.sound.preload('rise', 'leap', 'bloom', 'returned', 'splash', 'flame', 'crack1', 'crack2');
    s.sound.preloadInstrument('pluck', 'bell', 'glass');
    await s.engine.gl.compileAsync(scene, s.engine.camera, s.engine.scene).catch(() => {});
  }

  /** The floors of a new climb take the place of the old ones; the arrays stay, because the ground holds on to them. */
  private renew() {
    this.course = new Course();
    this.floors.splice(0, Infinity, ...this.course.floors);
    this.colliders.splice(0, Infinity, ...this.course.colliders);
  }

  /* ----------------------------------------------------- coming and going */

  async enter() {
    const { s } = this;
    await s.director.scene(async () => {
      s.input.release();
      s.ui.say('', 0);
      s.ui.hint(null);
      await s.fade(0, 0.7);
      this.told = this.ended = false;
      this.reset();
      s.cross(this);
      s.player.reins = REINS;
      s.ui.day(false);
      s.score.race(false);
      this.home();
      void s.sound.load('climb');
      await s.fade(1, 1.2);
    });
    if (s.realm === this) s.ui.label(s.text.climb.work);
  }

  /** A seedling again, and night. */
  private reset() {
    this.renew();
    this.phase = 'wait';
    this.since = 0;
    this.stem = 1.7;
    this.morning = this.goal = 0;
    this.note = '';
    this.wants = false;
    this.s.dawn(0);
    if (this.bloom) {
      this.bloom.uniforms.uBloom.value = -1;
      this.bloom.uniforms.uMany.value = 0.16;
    }
    if (this.wood) this.wood.uniforms.uCrown.value = 0;
  }
  private home() {
    this.stand(this.course.knots[0]);
    this.seat(0);
  }
  /** The visitor stands on this knot, and the eyes with them. */
  private stand(k: Pad) {
    const { s } = this;
    const a = atan2(k.x, k.z);
    s.stand(k.x, k.z, a + PI / 2, k.y);
    s.rig.give = 0.16;
    this.turn = a;
    this.high = k.y;
    this.look(1, 0);
    s.rig.view = this.eyes;
    s.rig.cut();
  }

  left() {
    const { s } = this;
    this.phase = 'wait';
    s.player.reins = { hold: 2.6, loose: 0.35 };
    if (s.companion) {
      s.companion.driven = null;
      s.companion.held = null;
    }
    s.rig.view = null;
    s.rig.give = 1;
    s.rig.shake = 0;
    s.rig.blendTime = 2.2;
    s.sound.duck('music', 1, 0.5);
    s.dawn(1);
    s.ui.clock(null);
    s.ui.cry(null);
    s.ui.ask(null);
    s.ui.label(null);
    s.ui.hint(null);
    s.ui.day(true);
    s.score.day(1.5);
  }

  private async back() {
    const { s } = this;
    await s.director.scene(async () => {
      await s.fade(0, 0.6);
      const home = s.arena?.home;
      s.arena?.leave();
      if (home) s.stand(...home);
      s.companion?.come();
      s.persist();
      await s.fade(1, 0.9);
    });
  }

  private async begin() {
    const { s } = this;
    if (this.ended) {
      await s.director.scene(async () => {
        await s.fade(0, 0.4);
        if (s.realm !== this) return;
        s.ui.day(false);
        this.reset();
        this.home();
        await s.fade(1, 0.6);
      });
      if (s.realm !== this) return;
    }
    this.ended = false;
    s.ui.label(null);
    s.ui.say('', 0);
    s.input.release();
    this.phase = 'play';
    s.score.race(true, 'climb');
    this.course.grow(0);
    if (!this.told) {
      s.ui.hint(s.input.touch || document.body.dataset.touch ? s.text.climb.touch1 : s.text.climb.keys);
      setTimeout(() => s.realm === this && s.ui.hint(null), 7000);
    }
    this.told = true;
  }

  /* -------------------------------------------------------- every frame */

  tread(what: 'step' | 'jump' | 'land', hard: number) {
    const { s, course } = this;
    const { x, y, z } = s.player;
    const at = { x, y, z };
    const kind = course.pads[course.touched].kind;
    const soft = kind === 'leaf' || kind === 'down' || kind === 'bud';
    if (what === 'jump') {
      s.sound.play(`cloth${any(4)}`, { gain: 0.3, rate: 0.9, at, echo: 0.3 });
      return;
    }
    const gain = what === 'land' ? 0.34 + 0.2 * hard : 0.2;
    if (soft) s.sound.play(`cloth${any(4)}`, { gain, rate: 0.7 + random() * 0.15, at, reach: 9, echo: 0.3 });
    else s.sound.play(`stone${any(8)}`, { gain: gain * 0.8, rate: 0.62 + random() * 0.1, at, reach: 9, echo: 0.4 });
  }

  /** Into the sea: the tree brings one back by itself. */
  sink() {
    this.s.splash();
    return true;
  }

  frame(real: number) {
    const { s, course } = this;
    // The plan lies open: the tree waits.
    const dt = document.querySelector('dialog[open]') ? 0 : real;
    const { player } = s;
    this.since += dt;
    if (this.phase === 'wait' && !s.director.playing && s.walking && !s.ui.asking) {
      const { climb } = s.text;
      s.ui.ask([[this.ended ? climb.again : climb.start, () => void this.begin()], [climb.back, () => void this.back()]]);
    }
    if (this.phase === 'play') {
      for (let rest = min(dt, 0.1); rest > 1e-6; rest -= 1 / 60) course.step(min(rest, 1 / 60), player);
      for (const e of course.news.splice(0)) this.happens(e);
      if (this.phase === 'play') s.ui.clock(clock(course.time), this.note);
      this.goal = 0.58 * clamp((course.pads[course.at].rest - ROOT.y) / (course.top - ROOT.y)) ** 1.2;
    } else if (this.phase === 'end') course.step(min(dt, 0.05), player);
    const next = this.morning + (this.goal - this.morning) * (1 - exp(-dt * 0.7));
    if (abs(next - this.morning) > 1e-6) {
      if (this.morning < 0.42 && next >= 0.42) s.ui.day(true);
      s.dawn((this.morning = next));
    }
    this.follow(dt);
    this.look(1 - exp(-real * 5), real);
    this.draw(dt);
  }

  private happens(e: Happening) {
    const { s } = this;
    const { sound, spray, player } = s;
    const { climb } = s.text;
    switch (e.is) {
      case 'turn':
        s.ui.cry(...climb.turns[e.n]);
        sound.play('rise', { gain: 0.4, rate: 1.25, at: { x: 0, y: player.y + 3, z: 0 }, reach: 30, echo: 0.6 });
        if (this.wood) this.wood.uniforms.uSap.value = player.y - 3;
        break;
      case 'grow':
        sound.note('pluck', SCALE[(e.pad.id + e.pad.turn) % SCALE.length] + 12, { gain: 0.07, at: e.pad, reach: 18, echo: 0.8 });
        break;
      case 'land':
        sound.note('pluck', this.pitch(e.pad), { gain: 0.24, at: e.pad, reach: 14, echo: 0.7 });
        spray.burst({ x: player.x, y: player.y + 0.06, z: player.z }, { count: 12, out: 1.3, up: 0.7, wide: 0.3, size: 0.025, glow: 1, life: 0.7, weight: 0.3 });
        break;
      case 'bounce':
        sound.note('bell', this.pitch(e.pad), { gain: 0.24, at: e.pad, reach: 14, echo: 0.8 });
        sound.play('leap', { gain: 0.26, rate: 1.15, at: e.pad, echo: 0.4 });
        spray.burst({ x: e.pad.x, y: e.pad.y + 0.1, z: e.pad.z }, { count: 40, out: 2.4, up: 2.6, wide: 0.6, size: 0.035, glow: 1, life: 1, weight: 0.4 });
        break;
      case 'shake':
        sound.play(`cloth${any(4)}`, { gain: 0.42, rate: 1.4, at: e.pad, echo: 0.3 });
        break;
      case 'drop':
        sound.play(`cloth${any(4)}`, { gain: 0.5, rate: 0.55, at: e.pad, echo: 0.4 });
        break;
      case 'back':
        break;
      case 'warn':
        sound.play('rise', { gain: 0.2, rate: 1.9, echo: 0.3 });
        break;
      case 'gust':
        sound.play(`rush${any(2)}`, { gain: 0.34, rate: 0.8, echo: 0.4 });
        break;
      case 'dew':
        sound.note('glass', [74, 77, 81, 82, 86][e.n % 5], { gain: 0.22, at: e.drop, echo: 1 });
        spray.burst(e.drop, { count: 34, out: 1.4, up: 1, wide: 0.1, size: 0.03, glow: 1, life: 1, weight: 0.2 });
        this.note = climb.dew(e.n);
        s.ui.tell(climb.dew(e.n));
        break;
      case 'knot':
        sound.play('flame', { gain: 0.5, at: e.pad });
        [62, 69, 74].forEach((n, i) => sound.note('bell', n, { gain: 0.2, when: sound.now + i * 0.11, at: e.pad, echo: 1 }));
        spray.burst({ x: e.pad.x, y: e.pad.y + 0.9, z: e.pad.z }, { count: 70, out: 1.6, up: 2.2, wide: 0.3, size: 0.03, glow: 1, life: 1.6, weight: 0.12 });
        break;
      case 'fall':
        void this.catch();
        break;
      case 'top':
        void this.finish();
        break;
    }
  }
  private pitch(p: Pad) {
    const first = this.course.pads.findIndex((q) => q.turn === p.turn);
    return SCALE[min(SCALE.length - 1, p.id - first + floor(p.turn / 2))] + (p.turn > 3 ? 12 : 0);
  }

  /** Nobody falls far: a breath of petals, and one stands on the last knot again. */
  private async catch() {
    const { s } = this;
    s.sound.play('sigh', { gain: 0.22, rate: 1.2, echo: 0.6 });
    await s.director.scene(async () => {
      s.input.release();
      await s.fade(0, 0.22);
      if (s.realm !== this) return;
      const k = this.course.again();
      this.stand(k);
      // The dog has seen it, and comes back as well.
      if (this.dog.at > k.id + 2) this.seat(k.id);
      await s.fade(1, 0.3);
    });
  }

  /* ----------------------------------------------------------------- end */

  private async finish() {
    const { s, course } = this;
    const { climb } = s.text;
    const { time, taken } = course;
    this.phase = 'end';
    this.ended = true;
    this.since = 0;
    s.input.release();
    const old = s.save.climb;
    s.save.climb = { best: min(time, old?.best ?? Infinity), dew: max(taken, old?.dew ?? 0), runs: (old?.runs ?? 0) + 1 };
    s.persist();
    s.ui.cry(null);
    s.ui.clock(clock(time), this.note);
    s.score.race(false);
    s.sound.play('returned', { gain: 0.38, bus: 'music', echo: 0.8 });
    s.sound.play('rise', { gain: 0.5, rate: 0.9, echo: 0.6 });
    this.goal = 0.96;
    const { bloom, wood } = this;
    if (bloom) bloom.uniforms.uRich.value = 0.42 + 0.58 * (taken / DEW);
    if (wood) wood.uniforms.uSap.value = course.top - 6;
    // First the boughs, over the head of whoever stands there; then the flowers; then the whole tree.
    await s.director.wait(2.6);
    if (s.realm !== this) return;
    s.sound.play('bloom', { gain: 0.5, echo: 0.9 });
    [62, 69, 74, 77, 81, 86].forEach((n, i) => s.sound.note('pluck', n, { gain: 0.26, when: s.sound.now + i * 0.12, echo: 1 }));
    await s.director.wait(3.4);
    if (s.realm !== this) return;
    this.wants = true;
    await s.director.wait(3);
    if (s.realm !== this) return;
    s.ui.say(climb.done(time, taken, DEW), 5);
    await s.director.wait(5.2);
    if (s.realm !== this) return;
    s.ui.say(!old ? climb.first : time < old.best ? climb.better : taken > old.dew ? climb.fuller : taken < DEW ? climb.more : climb.behind(time - old.best), 5);
    await s.director.wait(2.4);
    if (s.realm !== this) return;
    s.ui.clock(null);
    this.phase = 'wait';
  }

  /* ------------------------------------------------------------- the dog */

  private seat(id: number) {
    this.dog.at = id;
    this.dog.hop = null;
    this.dog.wait = 0;
    const p = this.spot(this.course.pads[id], v0);
    Object.assign(this.dog, { x: p.x, y: p.y, z: p.z, heading: this.course.pads[id].a - PI / 2 });
  }
  /** Beside the way, so that nobody lands on it. */
  private spot(p: Pad, out: Vector3) {
    const far = p.kind === 'bough' ? 0 : p.kind === 'knot' ? 0.62 : 0.5;
    const on = p.kind === 'bough' ? 0.7 : p.kind === 'knot' ? 0.35 : 0.25;
    return out.set(p.x + sin(p.a) * p.wide * far * (p.id ? 1 : -0.4) + cos(p.a) * p.wide * on, p.y, p.z + cos(p.a) * p.wide * far * (p.id ? 1 : -0.4) - sin(p.a) * p.wide * on);
  }

  private follow(dt: number) {
    const { s, course, dog, driven } = this;
    const c = s.companion;
    if (!c || !dt) return;
    const { pads } = course;
    const last = course.knots[min(course.knots.length - 1, course.knot + 1)].id;
    let want = this.phase === 'play' || this.phase === 'end' ? min(last, course.touched + 2) : dog.at;
    // It does not sit down on what throws one up or drifts away.
    while (want < last && (pads[want].kind === 'bud' || pads[want].kind === 'down')) want++;
    dog.wait -= dt;
    if (!dog.hop && dog.at < want && dog.wait < 0 && pads[dog.at + 1].grown > 0.95) {
      const to = pads[dog.at + 1];
      const from = this.spot(pads[dog.at], new Vector3());
      const d = hypot(to.x - from.x, to.z - from.z);
      dog.hop = { from, to, t: 0, long: 0.3 + d * 0.055 + max(0, to.rest - from.y) * 0.09 };
      if (random() < 0.25) s.sound.play(`yap${any(3)}`, { gain: 0.3, at: from, reach: 8, echo: 0.6 });
    }
    if (dog.hop) {
      const h = dog.hop;
      h.t = min(1, h.t + dt / h.long);
      const to = this.spot(h.to, v0);
      const up = max(0.5, to.y - h.from.y + 0.7);
      const [x, z] = [mix(h.from.x, to.x, h.t), mix(h.from.z, to.z, h.t)];
      const y = mix(h.from.y, to.y, h.t) + 4 * up * 0.55 * h.t * (1 - h.t);
      const rise = (y - dog.y) / dt;
      Object.assign(driven, { x, y, z, heading: atan2(to.x - h.from.x, to.z - h.from.z), speed: 5, air: true, rise: clamp(rise, -6, 6) });
      Object.assign(dog, { x, y, z, heading: driven.heading });
      c.driven = driven;
      c.held = null;
      if (h.t >= 1) {
        dog.at = h.to.id;
        dog.hop = null;
        dog.wait = 0.1;
      }
      return;
    }
    c.driven = null;
    const p = this.spot(pads[dog.at], v0);
    const to = atan2(s.player.x - p.x, s.player.z - p.z);
    dog.heading += wrap(to - dog.heading) * (1 - exp(-dt * 6));
    // Where a leaf has given way it stays in the air for a moment, as small dogs do.
    Object.assign(dog, { x: p.x, z: p.z, y: pads[dog.at].gone >= 0 ? dog.y : p.y });
    c.held = dog;
  }

  /* ---------------------------------------------------------- the picture */

  /** From outside, towards the trunk: the way always leads to the right and upwards. */
  private look(k: number, dt: number) {
    const { s, eyes: view, course } = this;
    const { player } = s;
    const { aspect } = s.engine.camera;
    const tall = clamp((1.25 - aspect) / 0.75);
    const a = atan2(player.x, player.z);
    this.turn += wrap(a - this.turn) * (dt ? 1 - exp(-dt * 4.5) : 1);
    // Upwards the eyes follow what one stands on, and a jump only a little.
    const stand = player.air ? max(course.pads[course.touched].y, player.y - 1.3) : player.y;
    const y = min(stand, player.y + 0.4);
    this.high += (y - this.high) * (dt ? 1 - exp(-dt * (player.y < this.high - 1 ? 7 : 3.4)) : 1);
    const [eye, at] = [v1, v2];
    let fov = mix(48, 52, tall);
    if (this.wants) {
      // The whole tree against the morning; it goes round it very slowly.
      const g = PI * 0.76 + (s.settings.calm ? 0 : 0.012 * this.since);
      const far = mix(50, 78, tall);
      eye.set(sin(g) * far, mix(course.top - 17, course.top - 20, tall), cos(g) * far);
      at.set(0, course.top - mix(1, 4, tall), 0);
      fov = mix(50, 54, tall);
      const slow = 1 - exp(-dt * 0.75);
      view.eye.lerp(eye, slow);
      // Round the tree, not through it.
      const r = hypot(view.eye.x, view.eye.z);
      const least = min(far, 9 + this.since);
      if (r < least) view.eye.multiply(v0.set(least / r, 1, least / r));
      view.at.lerp(at, slow);
      view.fov = mix(view.fov, fov, slow);
      return;
    }
    const lead = mix(0.13, 0.15, tall);
    const g = this.turn + (this.phase === 'wait' ? 0 : lead);
    const r = hypot(player.x, player.z);
    const back = this.phase === 'end' ? mix(6.5, 8, tall) : mix(8.4, 12.4, tall);
    eye.set(sin(g - lead * 0.6) * (r + back), this.high + (this.phase === 'end' ? 0.5 : mix(4.1, 5.2, tall)), cos(g - lead * 0.6) * (r + back));
    at.set(sin(g) * (r - 2.2), this.high + (this.phase === 'end' ? 3.6 : mix(1.7, 2.0, tall)), cos(g) * (r - 2.2));
    view.eye.lerp(eye, k);
    view.at.lerp(at, k);
    view.fov = mix(view.fov, fov, k);
  }

  private draw(dt: number) {
    const { s, course, glow, pads, wood, bloom } = this;
    if (!pads || !wood || !bloom) return;
    const { player, time } = s;
    // The trunk is always a few metres ahead of what grows from it.
    const next = course.knots[min(course.knots.length - 1, course.knot + (this.phase === 'play' ? 1 : 0))];
    const want = this.phase === 'end' || this.wants ? wood.height : this.phase === 'play' ? next.rest + 7 : 1.7;
    this.stem += (want - this.stem) * (1 - exp(-dt * 1.3));
    const u = wood.uniforms;
    u.uGrow.value = this.stem;
    u.uSap.value += dt * 7;
    u.uCarry.value += ((this.phase === 'play' || this.phase === 'end' ? 1 : 0.25) - u.uCarry.value) * (1 - exp(-dt * 2));
    if (this.ended) {
      u.uCrown.value = min(1, u.uCrown.value + dt / 3.4);
      const b = bloom.uniforms;
      if (u.uCrown.value > 0.62) b.uBloom.value = b.uBloom.value < 0 ? 0 : b.uBloom.value + dt;
      b.uMany.value += (1 - b.uMany.value) * (1 - exp(-dt * 0.35));
    } else bloom.uniforms.uMany.value += ((course.turn === 4 ? 0.75 : 0.1 + 0.04 * course.turn) - bloom.uniforms.uMany.value) * (1 - exp(-dt));
    bloom.update(dt, atan2(player.x, player.z), course.gust + 0.18 * course.omen * (1 - course.gust));
    wood.update(course.pads);
    pads.uniforms.uUnder.value.set(player.x, player.y, player.z, this.phase === 'play' && player.air ? 1 : 0);
    pads.update(course);

    glow.begin();
    for (const k of course.knots) {
      if (k.grown < 0.95) continue;
      const lit = course.knots.indexOf(k) <= course.knot;
      const at = lantern(k);
      glow.add(at, 1.6, lit ? 1.4 : 0.35, GLOW.light, k.id);
      glow.add(at, 0.55, lit ? 2 : 0.6, GLOW.light, k.id + 1);
    }
    const seen = this.phase === 'play' ? course.pads.find((q) => q.turn === course.turn && q.kind === 'knot' && q.id) : null;
    const shown = (d: Drop) => !d.taken && !!seen && d.turn <= course.turn && (d.turn < course.turn || seen.grown > 0.3);
    this.dew.show(course.drops, time, shown);
    for (const d of course.drops) if (shown(d)) glow.add(d, 1.5, 0.24 + 0.08 * sin(time * 3 + d.id), GLOW.light, d.id);
    glow.end();
  }
}
const [v0, v1, v2] = [new Vector3(), new Vector3(), new Vector3()];
