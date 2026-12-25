import { Scene, Vector3 } from 'three';
import { bow, chase as tail, crouch, dig, face, lie, pant, rest, roll, shudder, sit, skid, sniff } from '../beast/acts';
import type { Body } from '../beast/body';
import { GLOW, Glow } from '../beast/glow';
import type { Driven, Pup } from '../beast/pup';
import { clamp, mix } from '../core/director';
import type { View } from '../core/rig';
import { shared } from '../core/shared';
import type { Realm, Stage } from '../stage';
import { build } from './land';
import { HOME, LAND, LOGS, ROUND, SLAB, START, colliders, floors, land, under, wet } from './place';
import { Play, type News } from './play';
import { APART, Touch, WISHES } from './touch';

const { sin, cos, atan2, hypot, exp, min, max, abs, floor, random, PI } = Math;
const any = (n: number) => 1 + floor(random() * n);
const wrap = (a: number) => atan2(sin(a), cos(a));
/** Rules run in steps of this length. */
const STEP = 1 / 60;
/** How near and how far the eyes like to be for each posture, and how high above the dog. */
const LEASH: Partial<Record<Play['hold'], [number, number, number]>> = {
  go: [3.0, 5.4, 0.85], skid: [3.0, 5.0, 0.7], bow: [2.3, 3.2, 0.5], sniff: [2.0, 2.9, 0.5], crouch: [2.4, 3.4, 0.45], dig: [2.0, 2.7, 0.7], roll: [1.9, 2.5, 0.85],
  lie: [1.9, 2.5, 0.35], sit: [2.0, 2.8, 0.4], shake: [2.2, 3.2, 0.5], tail: [2.2, 3.0, 0.75], pant: [2.0, 2.8, 0.4],
};

/**
 * A meadow in the morning sea. The dog is let off and does as it likes; whoever
 * brought it may watch, walk about among the grass, or throw a little light.
 */
export class Romp implements Realm {
  scene = new Scene();
  outside = true;
  soft = true;
  floors = floors;
  colliders = colliders;
  framing = { distance: 5.6, pitch: 0.12, rise: 1.45, fov: 46 };
  pace = 4.6;
  chase: { view: View; ear: Vector3; lamp: Vector3; leap(): void; near?: boolean } | null = null;
  private play!: Play;
  private land!: Awaited<ReturnType<typeof build>>;
  private glow = new Glow(30);
  private driven: Driven = { x: 0, y: 0, z: 0, heading: 0, speed: 0, turning: 0, air: false, rise: 0, dazed: 0, pose: null };
  private rest = 0;
  private asked = '';
  private still = 0;
  private since = 0;
  private told = false;
  /** Small lights that were dug up. */
  private stars: { x: number; y: number; z: number; t: number }[] = [];
  /** Seconds until the eyes, moved by hand, find their own way again. */
  private own = 0;
  private zoom = 1;
  private lift = 0;
  private aim = new Vector3();
  private press: { x: number; y: number; t: number; way: number } | null = null;
  private wake = 0;
  /** On her knees before the dog; `up` counts from when she is asked to rise. */
  private touch: Touch | null = null;
  private close = false;
  private rising = false;
  private sway = 0;

  constructor(private s: Stage) {}
  private get pup() {
    return this.s.companion as Pup | null;
  }

  async prepare() {
    const { s, scene } = this;
    this.play = this.fresh();
    this.land = await build(s.quality.mobile, this.play.flies.length, () => new Promise((r) => setTimeout(r, 0)));
    scene.add(this.land.group, this.glow.points);
    s.engine.notMirrored.push(this.land.grass.mesh, this.land.flies.mesh);
    s.sound.preload('grass1', 'grass2', 'grass3', 'grass4', 'dig1', 'dig2', 'dig3', 'sniff1', 'sniff2', 'rustle1', 'rustle2', 'snap', 'shakesmall');
    s.sound.preloadInstrument('glass');
    await s.engine.gl.compileAsync(scene, s.engine.camera, s.engine.scene).catch(() => {});
  }
  private fresh() {
    return new Play({ x: START.x + 0.9, z: START.z + 1.5, heading: PI }, random, (w) => this.hear(w));
  }

  /* ----------------------------------------------------- coming and going */

  async enter() {
    const { s } = this;
    await s.director.scene(async () => {
      s.input.release();
      s.ui.say('', 0);
      s.ui.hint(null);
      s.score.race(false);
      await s.fade(0, 0.7);
      s.cross(this);
      s.score.race(true, 'romp');
      s.save.romp = (s.save.romp ?? 0) + 1;
      this.play = this.fresh();
      this.play.visitor = { x: START.x, z: START.z };
      this.land.grass.rise();
      this.stars = [];
      this.rest = 0;
      this.asked = '';
      this.still = 0;
      this.told = false;
      s.stand(START.x, START.z, START.heading, under(START.x, START.z));
      const { pup } = this;
      if (pup) this.unleash(pup);
      this.watch(true);
      s.persist();
      await s.fade(1, 1.4);
    });
    if (s.realm === this) s.ui.label(s.text.romp.work);
  }

  /** From now on the rules of the meadow move it. */
  private unleash(pup: Pup) {
    pup.come();
    this.carry();
    pup.place(this.play.x, this.play.z, this.play.heading, this.play.y);
    pup.driven = this.driven;
    pup.audience = null;
    pup.loose = () => this.call();
  }

  left() {
    const { s, pup } = this;
    this.part(true);
    this.chase = null;
    this.press = null;
    s.input.strike = null;
    s.rig.view = null;
    s.rig.blendTime = 2.2;
    if (pup) {
      pup.driven = pup.audience = pup.loose = null;
      pup.soaked = 0;
    }
    s.ui.ask(null);
    s.ui.label(null);
    s.ui.hint(null);
    s.score.day(1.5);
    if (!s.score.needs('romp')) s.sound.forget('romp');
  }

  private async back() {
    const { s } = this;
    await s.director.scene(async () => {
      await s.fade(0, 0.7);
      const home = s.arena?.home;
      s.arena?.leave();
      if (home) s.stand(...home);
      s.companion?.come();
      s.persist();
      await s.fade(1, 1);
    });
  }

  /* --------------------------------------------------- on her knees */

  /** Bones and hands are made while the dog already runs, as soon as there is a dog. */
  private growing = false;
  private async grow(pup: Pup) {
    const { s } = this;
    this.growing = true;
    try {
      s.step('meadow:body');
      const { Whole } = await import('../body/whole');
      const whole = s.figure.body ?? (await Whole.load(s.figure.moves, s.quality.mobile, () => new Promise((r) => setTimeout(r, 0))));
      s.figure.grow(whole);
      this.touch = new Touch(pup, whole, (what, at) => this.felt(what, at));
    } catch (e) {
      // Perhaps only the connection: the meadow is there all the same, and later it is tried again.
      console.warn(e);
      setTimeout(() => (this.growing = false), 6000);
    }
  }
  /** Level ground near by, dry, and with nothing in the way. */
  private clearing() {
    const { player } = this.s;
    let [best, at] = [Infinity, { x: player.x, z: player.z }];
    for (let r = 0; r < 7; r += 0.7) for (let i = 0; i < (r ? 12 : 1); i++) {
      const a = (i / 12) * 2 * PI;
      const [x, z] = [player.x + sin(a) * r, player.z + cos(a) * r];
      const h = land(x, z);
      const rough = max(...[0, 1, 2, 3, 4, 5].map((k) => abs(land(x + sin(k) * 0.8, z + cos(k) * 0.8) - h)));
      if (h < 0.12 || hypot(x, z) > LAND.r - 4 || [...ROUND, SLAB, ...LOGS.map((l) => ({ ...l, r: l.long }))].some((o) => hypot(x - o.x, z - o.z) < o.r + 2.2)) continue;
      const cost = r + rough * 30;
      if (cost < best) [best, at] = [cost, { x, z }];
    }
    return at;
  }
  private async kneel() {
    this.s.step('meadow:kneel');
    const { s, touch, play } = this;
    if (!touch || this.close) return;
    await s.director.scene(async () => {
      await s.fade(0, 0.35);
      const { x, z } = this.clearing();
      // The low sun comes from the side: it is on both their faces.
      const sun = shared.uSunDir.value;
      const heading = atan2(sun.x, sun.z) + PI / 2;
      const y = under(x, z);
      s.stand(x, z, heading, y);
      const [c, n] = [cos(heading), sin(heading)];
      const up = (a: number, b: number) => land(x + c * a + n * b, z - n * a + c * b) - y;
      const seat = { x: x + n * APART, z: z + c * APART };
      if (hypot(play.x - seat.x, play.z - seat.z) > 4) Object.assign(play, { x: seat.x + n * 3 + c, z: seat.z + c * 3 - n, y: under(seat.x + n * 3 + c, seat.z + c * 3 - n), air: false });
      play.visitor = { x, z, heading };
      play.attend(seat, heading + PI);
      touch.begin({ x, y, z, heading }, [up(0, 0), (up(0.3, 0) - up(-0.3, 0)) / 0.6, (up(0, 0.5) - up(0, -0.2)) / 0.7]);
      this.close = true;
      this.rising = this.told = false;
      this.since = this.own = this.lift = this.sway = 0;
      this.zoom = 1;
      this.asked = '';
      s.ui.ask(null);
      s.ui.label(null);
      const at = new Vector3(x + n * 0.42, y + 0.46, z + c * 0.42);
      this.chase = { view: { eye: at.clone(), at, fov: 34 }, ear: at.clone(), lamp: new Vector3(), leap: () => this.part(), near: true };
      this.sit(1);
      s.input.strike = (px, py) => {
        const { o, d } = s.ray(px, py);
        const p = play.seated ? touch.meet(o, d) : null;
        if (p) touch.stroke(p);
      };
      s.rig.view = this.chase.view;
      s.rig.cut();
      await s.fade(1, 0.6);
    });
    if (!this.close) return;
    s.ui.deck([...WISHES.map((w): [string, () => void] => [s.text.romp.asks[w], () => {
      if (play.seated && !this.rising && touch.ask(w)) s.ui.cry(s.text.romp.asks[w]);
    }]), [s.text.romp.rise, () => this.part()]]);
    s.ui.hint(document.body.dataset.touch ? s.text.romp.touch2 : s.text.romp.mouse2);
  }
  /** Up again; `now` if there is nobody to see it. */
  private part(now = false) {
    const { s, touch, play } = this;
    if (!this.close || !touch) return;
    if (!this.rising) {
      touch.end();
      play.dismiss();
      s.ui.deck(null);
      s.ui.hint(null);
      s.input.strike = null;
      this.rising = true;
    }
    if (now) s.figure.body?.reset();
    if (s.figure.body?.up) return;
    this.close = this.rising = false;
    s.step('walking');
    if (!now) this.walk();
  }
  /** The eyes beside the two of them. */
  private sit(dt: number) {
    const { s, touch, chase } = this;
    if (!chase || !touch) return;
    const { input, player } = s;
    if (touch.stroking) {
      if (!input.pressing || this.rising) touch.stroke(null);
      else {
        const { o, d } = s.ray(input.pointer.x, input.pointer.y);
        const p = touch.meet(o, d, 0.16);
        if (p) touch.stroke(p);
      }
    } else {
      this.sway = clamp(this.sway - input.lookX * 2.6, -2.2, 1.6);
      this.lift = clamp(this.lift + input.lookY * 1.6, -0.35, 1.3);
    }
    this.zoom = clamp(this.zoom * exp(input.zoom * 0.08), 0.7, 1.7);
    if (this.since > 6 && (input.lookX || touch.stroked > 1.5)) s.ui.hint(null);
    input.lookX = input.lookY = input.zoom = 0;
    const upright = window.innerWidth < window.innerHeight;
    const { eye, at } = chase.view;
    // Standing she needs more room above her.
    const d = (upright ? 3.5 : 2.35) * this.zoom * (1 + 0.55 * (1 - (s.figure.body?.limbs.k ?? 0)));
    const a = player.heading - 1.32 + this.sway;
    const high = 0.42 + this.lift;
    const [c, n] = [cos(player.heading), sin(player.heading)];
    // Buttons cover the lower edge.
    const rise = s.figure.body?.limbs.k ?? 0;
    const to = new Vector3(player.x + n * (upright ? 0.36 : 0.42), player.y + mix(0.75, upright ? 0.34 : 0.42, rise), player.z + c * (upright ? 0.36 : 0.42));
    const want = new Vector3(to.x + sin(a) * d, to.y + high, to.z + cos(a) * d);
    want.y = max(want.y, max(land(want.x, want.z), 0) + 0.3);
    const k = 1 - exp(-dt * 5);
    at.lerp(to, dt >= 1 ? 1 : k);
    eye.lerp(want, dt >= 1 ? 1 : k);
    chase.ear.copy(at);
    chase.lamp.set(player.x - c * 0.55, player.y + 1.25 + 0.04 * sin(s.time * 1.7), player.z + n * 0.55);
    this.land.grass.press(player.x + n * 0.3, player.z + c * 0.3, 0.75);
  }
  private felt(what: 'yap' | 'howl' | 'stroke' | 'happy' | 'flop' | 'step' | 'done', at: Vector3) {
    const { s, pup } = this;
    const { sound } = s;
    if (what === 'yap') pup?.yap(0.42);
    else if (what === 'howl') sound.play(`whine${any(3)}`, { gain: 0.45, rate: 0.9, at, reach: 6, echo: 0.4 });
    else if (what === 'stroke') sound.play(`rustle${any(2)}`, { gain: 0.10, rate: 1.25 + random() * 0.2, at, reach: 4, echo: 0.05 });
    else if (what === 'happy') sound.play(`sniff${any(2)}`, { gain: 0.2, rate: 0.85, at, reach: 4, echo: 0.1 });
    else if (what === 'flop') sound.play(`rustle${any(2)}`, { gain: 0.26, rate: 0.9, at, reach: 5, echo: 0.1 });
    else if (what === 'step') sound.play(`grass${any(4)}`, { gain: 0.12, rate: 1.4, at, reach: 4, echo: 0.05 });
    else {
      s.ui.cry(s.text.romp.good);
      [77, 81].forEach((m, i) => sound.note('glass', m, { gain: 0.05, at, echo: 0.6, when: sound.now + i * 0.14 }));
    }
  }

  /* ------------------------------------------------------- how it is seen */

  private watch(first = false) {
    const { s } = this;
    this.asked = '';
    this.since = 0;
    this.own = 0;
    this.zoom = 1;
    this.lift = 0;
    s.input.release();
    const eye = first ? new Vector3(START.x + 3.7, under(START.x, START.z) + 0.95, START.z - 1.3) : s.rig.eye.clone();
    this.aim.set(this.play.x, this.play.y + 0.35, this.play.z);
    this.chase = { view: { eye, at: this.aim.clone(), fov: 42 }, ear: new Vector3(), lamp: new Vector3(), leap: () => this.walk() };
    s.input.strike = (x, y) => (this.press = { x, y, t: 0, way: 0 });
    s.rig.blendTime = 1.6;
    if (first) {
      s.rig.view = this.chase.view;
      s.rig.cut();
    }
  }
  private walk() {
    const { s } = this;
    if (!this.chase) return;
    this.chase = null;
    this.press = null;
    this.asked = '';
    this.still = -2;
    s.input.strike = null;
    s.rig.blendTime = 1.4;
    s.rig.behind(s.player);
    s.ui.label(null);
    s.ui.hint(null);
  }

  /** The eyes hang on a long lead: they stay where they are until the dog is too far, or too near. */
  private look(dt: number) {
    const { s, chase, play } = this;
    if (!chase) return;
    const { input } = s;
    const { eye, at } = chase.view;
    const calm = s.settings.calm;
    if (this.press) {
      this.press.t += dt;
      this.press.way += abs(input.lookX) + abs(input.lookY);
      if (this.press.way > 0.012 || this.press.t > 0.4) this.press = null;
      else if (!input.pressing) {
        const { x, y } = this.press;
        this.press = null;
        this.point(x, y);
      }
    }
    const [near, far, high] = LEASH[play.hold]!;
    const upright = window.innerWidth < window.innerHeight;
    const k = this.zoom * (upright ? 1.12 : 1);
    const quick = play.act === 'zoom' || play.act === 'fetch' ? 1.15 : 1;
    this.aim.lerp(at.set(play.x, play.y + (play.hold === 'lie' || play.hold === 'roll' ? 0.18 : 0.30), play.z), 1 - exp(-dt * (calm ? 3.2 : 5.5) * (1 + 0.12 * play.speed)));

    let [dx, dz] = [eye.x - this.aim.x, eye.z - this.aim.z];
    let d = hypot(dx, dz) || 1;
    let a = atan2(dx, dz);
    if (input.lookX || input.lookY || input.zoom) this.own = 3.5;
    this.own = max(0, this.own - dt);
    a -= input.lookX * 3.2;
    this.lift = clamp(this.lift + input.lookY * 3, -0.7, 3.2);
    this.zoom = clamp(this.zoom * exp(input.zoom * 0.08), 0.62, 2.2);
    if (input.lookX || input.lookY) s.ui.hint(null);
    input.lookX = input.lookY = input.zoom = 0;
    // A slow turn, so that a resting dog is seen from all sides.
    if (!this.own && !calm) a += dt * 0.055 * (Math.floor(s.time / 40) % 2 ? 1 : -1);
    const want = clamp(d, near * k * quick, far * k * quick);
    d += (want - d) * (1 - exp(-dt * (1.25 + 3.2 * clamp((d - far * k * quick) / 2))));
    let [x, z] = [this.aim.x + sin(a) * d, this.aim.z + cos(a) * d];
    for (const o of ROUND) {
      const [ox, oz] = [x - o.x, z - o.z];
      const q = hypot(ox, oz) || 1;
      const r = o.r + 0.75;
      if (q < r) [x, z] = [o.x + (ox / q) * r, o.z + (oz / q) * r];
    }
    const out = hypot(x, z);
    if (out > LAND.r + 1) [x, z] = [(x * (LAND.r + 1)) / out, (z * (LAND.r + 1)) / out];
    const low = max(land(x, z), 0) + 0.34;
    const y = max(low, this.aim.y - 0.3 + (high + this.lift) * (0.6 + 0.4 * d / near));
    eye.set(x, eye.y + (y - eye.y) * (1 - exp(-dt * 2.2)), z);
    eye.y = max(low, eye.y);
    chase.view.fov = mix(42, 31, clamp((d - 4.5) / 5));
    at.copy(this.aim);
    // The dog stays a little below the middle, and the morning has room above it.
    at.y += (upright ? 0.12 : 0.10) * d * 0.5;
    chase.ear.copy(this.aim);
    const { player } = s;
    chase.lamp.set(player.x + 0.45, player.y + 1.9 + 0.04 * sin(s.time * 1.7), player.z + 0.2);
  }

  /* ---------------------------------------------------- what one can do */

  /** A touch on the picture while watching: the dog, or a place for the light to fly to. */
  private point(x: number, y: number) {
    const { s } = this;
    const { o, d } = s.ray(x, y);
    if (this.pup?.touch(o, d)) return;
    const p = new Vector3();
    for (let t = 0.6; t < 45; t += 0.12) {
      p.copy(o).addScaledVector(d, t);
      if (p.y > under(p.x, p.z)) continue;
      this.toss(p.x, p.z);
      return;
    }
  }
  private toss(x: number, z: number) {
    const { s, play } = this;
    if (play.ball) return;
    const { player } = s;
    const h = atan2(x - player.x, z - player.z);
    if (this.chase) player.heading = h;
    const from = { x: player.x + sin(h) * 0.4, y: player.y + 1.45, z: player.z + cos(h) * 0.4 };
    play.toss(from, { x, z });
    s.sound.play('puff', { gain: 0.3, rate: 1.2, at: from, echo: 0.2 });
    s.sound.note('glass', 86, { gain: 0.12, at: from, echo: 0.5 });
  }
  /** Somewhere in front of whoever throws. */
  private throwAhead() {
    const { s } = this;
    const { player } = s;
    let h = player.heading;
    if (this.chase) h = atan2(s.rig.at.x - s.rig.eye.x, s.rig.at.z - s.rig.eye.z);
    // Never straight out to sea.
    const inwards = atan2(-player.x, -player.z);
    h += clamp(wrap(inwards - h), -1, 1) * clamp((hypot(player.x, player.z) - 5) / 6) + (random() - 0.5) * 0.7;
    const far = 6 + random() * 4;
    this.toss(player.x + sin(h) * far, player.z + cos(h) * far);
  }
  private call() {
    const { pup, play } = this;
    if (!pup || pup.busy) return;
    if (play.act === 'called' && play.hold === 'sit') pup.ask();
    else play.call();
  }

  private offer(dt: number) {
    const { s, play } = this;
    const { player } = s;
    const t = s.text.romp;
    const free = s.walking && !s.director.playing && !!this.pup;
    this.still = free && !this.chase && hypot(player.vx, player.vz) < 0.2 ? this.still + dt : min(this.still, 0);
    const key = !free ? '' : this.chase ? (this.since > 4 ? (play.ball ? 'busy' : 'watch') : '') : hypot(player.x - HOME.x, player.z - HOME.z) < 2 ? 'home' : this.still > 0.9 ? (play.ball ? 'still-busy' : 'still') : '';
    const full = key && this.touch ? `${key}+` : key;
    if (full === this.asked) return;
    this.asked = full;
    const act = (fn: () => void): (() => void) => () => {
      this.asked = '';
      fn();
    };
    const toss: [string, () => void] = [t.toss, act(() => this.throwAhead())];
    const back: [string, () => void] = [t.back, act(() => void this.back())];
    const near: [string, () => void][] = this.touch && !play.ball ? [[t.near, act(() => void this.kneel())]] : [];
    if (!key) s.ui.ask(null);
    else if (key === 'home') s.ui.ask([back]);
    else if (this.chase) s.ui.ask([...near, ...(key === 'watch' ? [toss] : []), [t.walk, act(() => this.walk())], back]);
    else s.ui.ask([...near, [t.watch, act(() => this.watch())], ...(key === 'still' ? [toss] : [])]);
  }

  /* -------------------------------------------------------- every frame */

  tread(what: 'step' | 'jump' | 'land', hard: number) {
    const { sound, player, sea } = this.s;
    const at = { x: player.x, y: player.y, z: player.z };
    if (wet(player.x, player.z) && player.y < 0.05) {
      sea.ring(player.x, player.z, what === 'land' ? 0.4 : 0.14);
      sound.play(`water${any(5)}`, { gain: what === 'land' ? 0.6 : 0.34, rate: 0.95 + random() * 0.1, at, reach: 9, echo: 0.3 });
    } else sound.play(`grass${any(4)}`, { gain: what === 'land' ? 0.5 * hard : 0.26, rate: (what === 'land' ? 0.75 : 0.92) + random() * 0.14, at, reach: 9, echo: 0.2 });
    this.land.grass.press(player.x, player.z, 0.2);
  }

  frame(dt: number) {
    const { s, play, pup } = this;
    const { player } = s;
    this.since += dt;
    // Whoever is quick was here before the dog was made.
    if (pup && !pup.driven && !s.director.playing) this.unleash(pup);
    if (pup && !this.growing && s.trusts('body') && s.engine.fade > 0.9) void this.grow(pup);
    if (this.chase && hypot(s.input.move.x, s.input.move.y) > 0.3 && s.walking && !s.director.playing) {
      if (this.close) this.part();
      else this.walk();
    }
    if (this.close) this.touch?.update(dt);
    if (this.rising) this.part();
    play.visitor = { x: player.x, z: player.z, heading: player.heading };
    // It waits while the picture is still dark, and while it shows a trick.
    if (pup?.busy) {
      play.heading = pup.heading;
      play.speed = 0;
    } else if (s.engine.fade > 0.5) {
      this.rest = min(0.1, this.rest + dt);
      for (; this.rest >= STEP; this.rest -= STEP) play.step(STEP);
    }
    if (pup) pup.audience = play.act === 'called' ? { x: player.x, y: player.y + 1.4, z: player.z } : null;
    this.carry();
    this.traces(dt);
    if (this.close) this.sit(dt);
    else if (this.chase) this.look(dt);
    if (this.chase && !this.close && !this.told && this.since > 1.5 && s.walking && !s.director.playing) {
      this.told = true;
      s.ui.hint(document.body.dataset.touch ? s.text.romp.touch1 : s.text.romp.mouse);
    }
    if (!this.close) this.offer(dt);
    this.shine(dt);
    this.land.flies.update(play.flies);
  }

  /** From the rules to the body. */
  private carry() {
    const { play: p, driven: d } = this;
    const own = this.close && p.seated && this.touch;
    Object.assign(d, { x: p.x, y: p.y, z: p.z, heading: p.heading + (own ? own.spin : 0), speed: p.speed, turning: p.turning, air: p.air, rise: p.rise });
    d.pose = p.air || (p.hold === 'go' && p.speed > 1.4 && !p.look) ? null : own ? (b, time) => own.pose(b, time) : (b, time) => this.pose(b, time);
  }
  private pose(b: Body, time: number) {
    const { play: p } = this;
    const { t, long } = p;
    const k = clamp(t / 0.3);
    const wag = sin(this.s.time * 13);
    if (p.hold === 'bow') bow(b, time, t);
    else if (p.hold === 'skid') skid(b, time, t);
    else if (p.hold === 'sniff') sniff(b, time, k);
    else if (p.hold === 'crouch') crouch(b, time, k);
    else if (p.hold === 'dig') dig(b, time, k);
    else if (p.hold === 'roll') roll(b, time, t, long, p.way);
    else if (p.hold === 'lie') {
      const q = lie(b, time * 0.6, clamp(t / 0.8) * clamp((long - t) / 0.4));
      // Chin on its paws, and its flanks go up and down.
      q.neck -= 0.75 * p.drowsy;
      q.head += 0.1 * p.drowsy;
      q.ears = 0.4 * (1 - p.drowsy) - 0.15;
      q.wag = 0.3 * wag * (1 - p.drowsy);
      b.quick = 3.4;
    } else if (p.hold === 'sit') sit(b, time, k).wag = 0.55 * wag;
    else if (p.hold === 'shake') shudder(b, time * 1.25, t, long);
    else if (p.hold === 'tail') tail(b, time, t, long, p.way);
    else if (p.hold === 'pant') pant(b, time, t);
    else {
      const q = rest(b, time, 0.5);
      q.wag = 0.4 * wag;
      if (p.speed > 3) Object.assign(q, { neck: 0.7, ears: -0.6, jaw: 0.4 });
    }
    if (this.pup) b.shut = p.drowsy;
    if (p.look && p.drowsy < 0.2 && p.hold !== 'roll' && p.hold !== 'tail') face(b, p.look.x, p.look.y, p.look.z, 0.9);
    if (this.pup?.voice) {
      b.pose.head += 0.4 * this.pup.voice;
      b.pose.jaw += 0.9 * this.pup.voice;
    }
  }

  /** What it leaves behind: lying grass, rings and drops. */
  private traces(dt: number) {
    const { play: p, s, pup } = this;
    const { grass } = this.land;
    if (!p.air && (p.speed > 0.4 || p.hold === 'roll' || p.hold === 'lie')) grass.press(p.x, p.z, p.hold === 'roll' ? 0.5 : p.hold === 'lie' ? 0.32 : 0.12);
    this.wake -= dt;
    if (wet(p.x, p.z) && p.y < 0.1 && !p.air && p.speed > 1 && this.wake < 0) {
      this.wake = 0.42 / p.speed + 0.03;
      s.sea.ring(p.x, p.z, 0.10 + 0.035 * p.speed);
      s.spray.burst({ x: p.x, y: 0.03, z: p.z }, { count: floor(9 * p.speed), out: 0.4 + 0.14 * p.speed, up: 0.55 * p.speed, wide: 0.1, size: 0.011, life: 0.7, along: [sin(p.heading) * p.speed * 0.4, 0, cos(p.heading) * p.speed * 0.4] });
      if (pup) pup.soaked = min(1, pup.soaked + 0.12);
      s.sound.play(`water${any(5)}`, { gain: 0.10 + 0.03 * p.speed, rate: 1.35 + random() * 0.3, at: p, reach: 6, echo: 0.3 });
    }
    if (pup && p.hold === 'shake' && p.t > 0.15) pup.soaked *= exp(-dt * 4);
    if (p.hold === 'dig' && random() < dt * 40) {
      const back = p.heading + PI + (random() - 0.5) * 0.7;
      s.spray.burst({ x: p.x + sin(p.heading) * 0.12, y: p.y + 0.05, z: p.z + cos(p.heading) * 0.12 }, { count: 9, out: 0.25, up: 1.5, wide: 0.05, size: 0.013, glow: 2, life: 0.6, along: [sin(back) * 1.7, 0.3, cos(back) * 1.7] });
    }
    if (p.bounced) {
      p.bounced = false;
      const b = p.ball;
      if (b) {
        s.sound.note('glass', [74, 77, 81][floor(random() * 3)], { gain: 0.08, at: b, echo: 0.4 });
        if (wet(b.x, b.z)) s.sea.ring(b.x, b.z, 0.2);
        else grass.press(b.x, b.z, 0.12);
      }
    }
  }

  private hear(w: News) {
    const { s, play: p, pup } = this;
    if (!p || s.realm !== this) return;
    const at = { x: p.x, y: p.y + 0.3, z: p.z };
    const { sound } = s;
    if (w === 'yap') pup?.yap(0.42);
    else if (w === 'leap') sound.play(`grass${any(4)}`, { gain: 0.2, rate: 1.3, at, reach: 6, echo: 0.2 });
    else if (w === 'land') {
      if (wet(p.x, p.z) && p.y < 0.1) {
        s.sea.ring(p.x, p.z, 0.5);
        s.spray.burst({ x: p.x, y: 0.03, z: p.z }, { count: 90, out: 1, up: 2.2, wide: 0.2, size: 0.013, life: 0.9 });
        sound.play(`water${any(5)}`, { gain: 0.45, rate: 1.1, at, reach: 7, echo: 0.3 });
      } else sound.play(`grass${any(4)}`, { gain: 0.24, rate: 1.05, at, reach: 6, echo: 0.2 });
    } else if (w === 'snap' || w === 'catch') {
      sound.play('snap', { gain: 0.3, rate: 1 + random() * 0.1, at, reach: 5, echo: 0.2 });
      if (w === 'catch') sound.note('glass', 81, { gain: 0.10, at, echo: 0.5 });
    } else if (w === 'scratch') sound.play(`dig${any(3)}`, { gain: 0.22, rate: 0.95 + random() * 0.15, at, reach: 5, echo: 0.1 });
    else if (w === 'nose') sound.play(`sniff${any(2)}`, { gain: 0.2, rate: 0.96 + random() * 0.1, at, reach: 4, echo: 0.1 });
    else if (w === 'flop') sound.play(`rustle${any(2)}`, { gain: 0.3, rate: 0.95 + random() * 0.12, at, reach: 5, echo: 0.1 });
    else if (w === 'shake') {
      sound.play('shakesmall', { gain: 0.42, at, reach: 5, echo: 0.2 });
      const soaked = pup?.soaked ?? 0;
      if (soaked > 0.15) s.spray.burst(at, { count: floor(150 * soaked), out: 1.6, up: 1.2, wide: 0.1, size: 0.012, life: 0.8 });
    } else if (w === 'star') {
      this.stars.push({ x: p.x + sin(p.heading) * 0.35, y: p.y + 0.05, z: p.z + cos(p.heading) * 0.35, t: 0 });
      [69, 74, 77, 81].forEach((m, i) => sound.note('glass', m, { gain: 0.09, at, echo: 0.7, when: sound.now + i * 0.17 }));
    } else if (w === 'drop') sound.note('glass', 77, { gain: 0.08, at, echo: 0.4 });
    else if (w === 'here') pup?.ask();
  }

  private shine(dt: number) {
    const { glow, s, play, pup } = this;
    glow.begin();
    const home = { x: HOME.x, y: land(HOME.x, HOME.z) + 1.02, z: HOME.z };
    glow.add(home, 0.9, 1.1 + 0.1 * sin(s.time * 2.2), GLOW.light, 9);
    this.land.fires[0].set(home.x, home.y, home.z, 0.35);
    for (const q of this.stars) {
      q.t += dt;
      // Up, looking round once, and home into the sky.
      q.x += sin(q.t * 2.6) * dt * 0.5;
      q.z += cos(q.t * 2.1) * dt * 0.5;
      q.y += dt * mix(0.55, 2.6, clamp((q.t - 1.6) / 4));
      glow.add(q, 0.34, 1.5 * clamp(q.t * 3) * clamp((9 - q.t) / 3), GLOW.star, 3);
    }
    this.stars = this.stars.filter((q) => q.t < 9);
    const b = play.ball;
    if (b) {
      if (b.held && pup) {
        const m = pup.body.mouth;
        [b.x, b.y, b.z] = [m.x, m.y, m.z];
      }
      glow.add(b, 0.42, 1.7 * (1 - b.out), GLOW.light, 5);
      glow.add(b, 0.2, 2.4 * (1 - b.out), GLOW.star, 5);
    }
    glow.end();
  }
}
