import { Scene, Vector3 } from 'three';
import { KIND, Marks, Walls } from '../beast/effects';
import { GLOW, Glow } from '../beast/glow';
import { clamp, ease, mix } from '../core/director';
import type { View } from '../core/rig';
import type { Realm, Stage } from '../stage';
import type { Lang } from '../ui/text';
import { FIRES } from '../world/masonry';
import { Strand, thread } from '../world/thread';
import { Letters } from './letters';
import { build, stoneAt } from './stones';
import { CAST, FIELD, FLAMES, GREAT, LINES, LONG, ROW, SONG, Swarm, TICK, type Foe, type Happening } from './swarm';

const { sin, cos, hypot, exp, floor, max, min, abs, random, PI } = Math;
const any = (n: number) => 1 + floor(random() * n);
/** Letters that are on their way somewhere, at the most. */
const FLYING = 150;
/** One note after the other for whoever goes on undoing letters. */
const SCALE = [50, 53, 57, 58, 62, 65, 69, 70, 74];
const START = { x: 0, z: 5 };

/** A letter that has been undone, on its way to the visitor or to its stone. */
interface Free {
  ch: number;
  t: number;
  long: number;
  from: Vector3;
  bend: Vector3;
  tall: number;
  turn: number;
  /** Its place in the round about the visitor; -1 for those that fly to the stone. */
  slot: number;
  to: { x: number; y: number; z: number };
}

/**
 * Letters have been spilled over the sea before dawn, and nobody can read them
 * any more. A thrown light undoes them; thirty-one of them are a song, and five
 * lines are a poem, which writes itself on the stones meanwhile.
 */
export class Scatter implements Realm {
  scene = new Scene();
  outside = true;
  floors = [{ kind: 'disc' as const, x: 0, z: 0, r0: 0, r1: FIELD + 3, y: 0, wet: true }];
  colliders = [];
  framing = { distance: 8, pitch: 0.2, rise: 1.8, fov: 48 };
  pace = 9;
  eyes = { eye: new Vector3(0, 6, 16), at: new Vector3(0, 2, 0), fov: 48 } satisfies View;
  private made: Awaited<ReturnType<typeof build>> | null = null;
  private letters: Letters;
  private glow = new Glow(420);
  private marks = new Marks();
  private walls = new Walls();
  private edge: ReturnType<typeof thread>;
  private phase: 'wait' | 'play' | 'end' = 'wait';
  private swarm: Swarm | null = null;
  private poem: number[] = [];
  /** Where on the sheet the letters of each line are. */
  private places: number[][] = [];
  private free: Free[] = [];
  private bolts: { t: number; long: number; from: Vector3; bend: Vector3; to: Vector3; foe: Foe | undefined }[] = [];
  /** The round about the visitor: which letter, and how far it has arrived. */
  private round: { ch: number; k: number }[] = [];
  private flames = Array.from({ length: FLAMES }, () => 0);
  private rest = 0;
  private cool = 0;
  private wish = 0;
  private run = 0;
  private runAt = 0;
  private morning = 0;
  private goal = 0;
  private mercy = 0;
  private told = false;
  private ended = false;
  private step = 0;
  private lang: Lang;

  constructor(private s: Stage) {
    this.lang = document.body.dataset.lang === 'en' ? 'en' : 'ja';
    const { mobile } = s.quality;
    this.letters = new Letters(300, mobile ? 5 : 8);
    const n = 120;
    const strand = new Strand(n);
    const on = (i: number) => [sin((i / n) * 2 * PI) * FIELD, 0.04, cos((i / n) * 2 * PI) * FIELD, (i / n) * 40];
    for (let i = 0; i < n; i++) strand.add(on(i), on(i + 1));
    this.edge = thread(strand);
    this.edge.uniforms.uWidth.value = 0.035;
    this.edge.uniforms.uLeast.value = 1.1;
    this.edge.uniforms.uInk.value.setRGB(1, 0.9, 0.78);
    this.edge.uniforms.uStream.value = 0.5;
    this.edge.uniforms.uGlow.value = 0.3;
  }

  async prepare() {
    const { s, scene } = this;
    const wait = () => new Promise((r) => setTimeout(r, 0));
    this.made = await build(this.lang, s.quality.mobile, wait);
    scene.add(this.made.group, this.letters.mesh, this.glow.points, this.marks.mesh, this.walls.mesh, this.edge.mesh);
    s.sound.preload('cast1', 'cast2', 'touch1', 'touch2', 'touch3', 'hurt', 'puff', 'slam1', 'slam2', 'rush1', 'rush2', 'splash', 'leap', 'crack1', 'crack2', 'hiss1', 'hiss2', 'hiss3', 'bloom');
    s.sound.preloadInstrument('pluck', 'bell', 'glass');
    await s.engine.gl.compileAsync(scene, s.engine.camera, s.engine.scene).catch(() => {});
  }

  /* ----------------------------------------------------- coming and going */

  async enter() {
    const { s } = this;
    await s.director.scene(async () => {
      s.input.release();
      s.ui.say('', 0);
      s.ui.hint(null);
      await s.fade(0, 0.7);
      s.cross(this);
      this.mercy = 0;
      this.told = false;
      s.player.wade = 1;
      s.dawn(0);
      s.ui.day(false);
      s.score.race(false);
      this.phase = 'wait';
      this.swarm = null;
      this.next();
      this.home();
      void s.sound.load('words');
      await s.fade(1, 1.2);
    });
    if (s.realm === this) s.ui.label(s.text.words.work);
  }

  /** Another poem lies on the water, and the stones are empty. */
  private next() {
    const { tanka } = this.s.text;
    this.poem = tanka.map((ring) => floor(random() * ring.length));
    const lines = this.poem.map((i, j) => tanka[j][i]);
    const all: string[] = [];
    this.places = lines.map((line) => [...line].filter((ch) => /[^\s.,;]/.test(ch)).map((ch) => {
      if (!all.includes(ch)) all.push(ch);
      return all.indexOf(ch);
    }));
    this.letters.write(all);
    this.made?.writing.carve(lines);
    this.s.sound.preload(...this.poem.map((i, j) => `v${j}${i}`));
    this.free = [];
    this.bolts = [];
    this.round = [];
    this.morning = this.goal = 0;
    this.s.dawn(0);
  }
  private home() {
    const { s } = this;
    s.stand(START.x, START.z, PI, 0);
    s.companion?.come();
    s.rig.give = 0.12;
    this.look(1);
    s.rig.view = this.eyes;
    s.rig.cut();
  }

  left() {
    const { s } = this;
    this.phase = 'wait';
    this.swarm = null;
    s.input.strike = null;
    s.player.wade = 0.62;
    s.rig.view = null;
    s.rig.give = 1;
    s.rig.shake = 0;
    s.rig.blendTime = 2.2;
    s.sound.duck('music', 1, 0.5);
    s.sound.duck('sfx', 1, 0.5);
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
        this.next();
        this.home();
        await s.fade(1, 0.6);
      });
      if (s.realm !== this) return;
    }
    this.ended = false;
    s.ui.label(null);
    s.ui.say('', 0);
    s.input.release();
    s.input.strike = () => (this.wish = 0.18);
    this.swarm = new Swarm(floor(random() * 1e9), this.places.map((p) => p.length), this.mercy);
    this.phase = 'play';
    this.rest = this.run = 0;
    this.cool = 0.3;
    s.ui.clock('0');
    s.score.race(true, 'words');
    s.sound.duck('sfx', 0.7, 0.3);
    if (!this.told) {
      s.ui.hint(s.input.touch || document.body.dataset.touch ? s.text.words.touch1 : s.text.words.mouse);
      setTimeout(() => s.realm === this && s.ui.hint(null), 7000);
    }
    this.told = true;
  }

  /* -------------------------------------------------------- every frame */

  tread(what: 'step' | 'jump' | 'land', hard: number) {
    const { s } = this;
    const { x, y, z } = s.player;
    const at = { x, y, z };
    if (what === 'jump') {
      s.sound.play(`cloth${any(4)}`, { gain: 0.3, rate: 0.85, at, echo: 0.3 });
      s.sea.ring(x, z, 0.4);
      return;
    }
    s.sound.play(`water${any(5)}`, { gain: what === 'land' ? 0.6 : 0.24, rate: 0.92 + random() * 0.16, at, reach: 9, echo: 0.6 });
    if (what === 'step') {
      if (++this.step % 2) s.sea.ring(x, z, 0.2);
      return;
    }
    s.sea.ring(x, z, 0.6);
    s.spray.burst({ x, y: 0.03, z }, { count: 46, out: 2.2, up: 1.9, wide: 0.3, size: 0.02, life: 0.7 });
    if (hard > 0.3 && this.phase === 'play') this.swarm?.land(s.player);
  }
  /** Whoever presses throws a light, and does not walk there. */
  tap() {
    return this.phase === 'play';
  }
  hand() {
    return this.phase === 'play';
  }

  frame(real: number) {
    const { s, swarm } = this;
    // The plan lies open: the letters wait.
    const dt = document.querySelector('dialog[open]') ? 0 : real;
    const { player } = s;
    const d = hypot(player.x, player.z);
    if (d > FIELD - 0.5) {
      player.x *= (FIELD - 0.5) / d;
      player.z *= (FIELD - 0.5) / d;
    }
    if (this.phase === 'wait' && !s.director.playing && s.walking && !s.ui.asking) {
      const { words } = s.text;
      s.ui.ask([[!this.ended ? words.start : this.mercy ? words.retry : words.again, () => void this.begin()], [words.back, () => void this.back()]]);
    }
    if (this.phase === 'play' && swarm) {
      this.throwing(dt);
      this.rest += dt;
      let n = 0;
      while (this.rest >= TICK && !swarm.over && n++ < 6) {
        this.rest -= TICK;
        swarm.step(TICK, player);
      }
      if (n > 5) this.rest = 0;
      for (const e of swarm.news.splice(0)) this.happens(e);
      if (this.phase === 'play') s.ui.clock(String(swarm.freed));
      this.goal = ((swarm.line + swarm.written) / LINES) * 0.24;
    }
    const next = this.morning + (this.goal - this.morning) * (1 - exp(-dt * 0.8));
    if (abs(next - this.morning) > 1e-6) s.dawn((this.morning = next));
    this.look(1 - exp(-real * (this.phase === 'end' || this.phase === 'wait' ? 1.6 : 6)));
    this.draw(dt);
  }

  private throwing(dt: number) {
    const { s } = this;
    this.wish -= dt;
    this.cool -= dt;
    if (!dt || this.cool > 0 || !(this.wish > 0 || s.input.action || s.input.pressing)) return;
    this.wish = 0;
    this.cool = CAST.every;
    s.lamp.press = 1;
    this.swarm!.cast(s.player);
  }

  private happens(e: Happening) {
    const { s } = this;
    const { sound, spray, sea, rig, player } = s;
    const { words } = s.text;
    switch (e.is) {
      case 'line':
        s.ui.cry(...words.lines[e.n]);
        sound.note('bell', [62, 65, 69, 70, 74][e.n], { gain: 0.4, echo: 0.9 });
        break;
      case 'written':
        this.read(e.n);
        break;
      case 'well':
        sea.ring(e.x, e.z, e.kind === 'great' ? 1.6 : 0.8);
        sound.play(`hiss${any(3)}`, { gain: e.kind === 'great' ? 0.4 : 0.14, rate: e.kind === 'great' ? 0.55 : 0.8 + random() * 0.3, at: { x: e.x, y: 0, z: e.z }, reach: 12, echo: 0.6 });
        break;
      case 'row':
        sound.play(`hiss${any(3)}`, { gain: 0.5, rate: 0.7, at: { x: e.row.x, y: 0, z: e.row.z }, reach: 24, echo: 0.6 });
        break;
      case 'dash':
        sound.play(`rush${any(2)}`, { gain: 0.7, rate: 1.25, at: { x: player.x, y: 1, z: player.z }, reach: 20, echo: 0.5 });
        break;
      case 'aim':
        if (e.foe.kind === 'great') sound.play('rise', { gain: 0.4, rate: 1.5, at: e.foe, reach: 20, echo: 0.5 });
        break;
      case 'leap':
        sound.play('leap', { gain: e.foe.kind === 'great' ? 0.5 : 0.14, rate: e.foe.kind === 'great' ? 0.8 : 1.5 + random() * 0.3, at: e.foe, reach: 10, echo: 0.4 });
        sea.ring(e.foe.x, e.foe.z, 0.3);
        break;
      case 'slam':
        sound.play(`slam${any(2)}`, { gain: 0.8, rate: 1.05 + random() * 0.1, at: e.foe, reach: 24, echo: 0.8 });
        spray.burst({ x: e.foe.x, y: 0.05, z: e.foe.z }, { count: s.quality.mobile ? 90 : 180, out: 4.5, up: 6.5, wide: 1.2, size: 0.05, life: 1.3 });
        sea.ring(e.foe.x, e.foe.z, 1.4);
        rig.shake = max(rig.shake, 0.22 / (1 + (hypot(player.x - e.foe.x, player.z - e.foe.z) / 10) ** 2));
        break;
      case 'cast': {
        const from = s.lamp.pos.clone();
        const wide = (random() < 0.5 ? -1 : 1) * (0.3 + random() * 0.9);
        const l = hypot(e.at.x - from.x, e.at.z - from.z) || 1;
        const bend = new Vector3((-(e.at.z - from.z) / l) * wide, 0.5 + random() * 0.9, ((e.at.x - from.x) / l) * wide);
        this.bolts.push({ t: 0, long: e.long, from, bend, to: new Vector3(e.at.x, e.at.y, e.at.z), foe: this.swarm!.foes.find((f) => f.id === e.foe) });
        sound.play(`cast${any(2)}`, { gain: e.wide ? 0.12 : 0.17, rate: (e.wide ? 1.12 : 0.98) + random() * 0.12, at: from, reach: 9, echo: 0.4 });
        break;
      }
      case 'burst': {
        if (!e.n) break;
        // A tune for as long as the letters go on coming undone.
        this.run = s.time - this.runAt < 1.1 ? this.run + 1 : 0;
        this.runAt = s.time;
        const climb = this.run % 16;
        sound.note('pluck', SCALE[climb > 8 ? 16 - climb : climb] + 12, { gain: 0.13 + 0.015 * min(6, e.n), at: { x: e.x, y: 0.6, z: e.z }, reach: 16, echo: 0.7 });
        spray.burst({ x: e.x, y: 0.5, z: e.z }, { count: 8 + 3 * min(6, e.n), out: 2.6, up: 1.8, wide: 0.3, size: 0.03, glow: 1, life: 0.6, weight: 0.5 });
        break;
      }
      case 'knock':
        if (e.foe.kind === 'great') sound.play(`clink${any(3)}`, { gain: 0.16, rate: 0.6 + random() * 0.2, at: e.foe, reach: 16, echo: 0.7 });
        break;
      case 'freed':
        this.letGo(e.foe, e.sung);
        break;
      case 'broken':
        sound.play(`crack${any(2)}`, { gain: 0.6, at: e.foe, reach: 26, echo: 0.8 });
        spray.burst({ x: e.foe.x, y: 1.3, z: e.foe.z }, { count: 170, out: 7, up: 4.5, wide: 0.7, size: 0.06, glow: 1, life: 1.2, weight: 0.5 });
        sea.ring(e.foe.x, e.foe.z, 1.4);
        rig.shake = max(rig.shake, 0.12);
        break;
      case 'full':
        sound.note('bell', 81, { gain: 0.3, echo: 0.9 });
        if (!this.sung) s.ui.say(words.full, 5);
        break;
      case 'song':
        this.sung = true;
        s.ui.say('', 0);
        sound.play('bloom', { gain: 0.5, echo: 0.9 });
        [62, 69, 74, 77, 81].forEach((n, i) => sound.note('pluck', n, { gain: 0.3, when: sound.now + i * 0.055, echo: 1 }));
        spray.burst({ x: e.x, y: 0.2, z: e.z }, { count: 260, out: 10, up: 1.6, wide: 0.6, size: 0.05, glow: 1, life: 1.1, weight: 0.3 });
        sea.ring(e.x, e.z, 1.8);
        rig.shake = max(rig.shake, 0.1);
        this.round = [];
        break;
      case 'hurt': {
        const d = hypot(player.x - e.x, player.z - e.z) || 1;
        const k = e.by === 'kana' ? 5 : 7;
        player.throw(((player.x - e.x) / d) * k, ((player.z - e.z) / d) * k, 2.9);
        rig.shake = max(rig.shake, 0.24);
        sound.play('hurt', { gain: 0.8, echo: 0.5 });
        sound.play('puff', { gain: 0.5, echo: 0.4 });
        spray.burst({ x: player.x, y: player.y + 1.1, z: player.z }, { count: 60, out: 3.2, up: 2.4, wide: 0.5, size: 0.035, glow: 1, life: 0.9, weight: 0.5 });
        s.ui.tell(`${e.flames} / ${FLAMES}`);
        break;
      }
      case 'out':
        void this.finish(false);
        break;
      case 'over':
        void this.finish(true);
        break;
    }
  }
  /** Whoever has once let a song go knows how. */
  private sung = false;

  /** The stone says its line. */
  private read(n: number) {
    const { s } = this;
    s.ui.say(s.text.tanka[n][this.poem[n]], 3.4);
    s.sound.duck('music', 0.5, 0.6);
    void s.sound.cue(`v${n}${this.poem[n]}`, { gain: 0.95, bus: 'voice', echo: 0.25 }).then((p) => p.ended).then(() => s.realm === this && s.sound.duck('music', 1, 2));
    // What has gone out burns again.
    if (n < LINES - 1) s.sound.play('flame', { gain: 0.4, at: { x: s.player.x, y: 1, z: s.player.z } });
  }

  private letGo(f: Foe, sung: boolean) {
    const { s, swarm } = this;
    const ch = this.glyph(f);
    const tall = f.kind === 'great' ? 2.6 : 0.95;
    const from = new Vector3(f.x, f.y, f.z);
    let slot = -1;
    if (!sung && this.round.length < SONG && swarm) {
      slot = this.round.length;
      this.round.push({ ch, k: 0 });
    }
    if (this.free.length >= FLYING) {
      if (slot >= 0) this.round[slot].k = 1;
      return;
    }
    const line = min(LINES - 1, swarm?.line ?? 0);
    const spots = this.made!.writing.spots[line];
    const to = spots[floor(random() * spots.length)];
    const a = random() * PI * 2;
    this.free.push({
      ch, t: slot < 0 ? -0.25 * random() : 0, long: slot < 0 ? 1.9 + random() * 0.8 : 0.75, from, bend: new Vector3(sin(a) * 2, slot < 0 ? 3.5 + random() * 4 : 1.4, cos(a) * 2), tall, turn: (random() - 0.5) * 5, slot, to,
    });
    if (f.kind === 'great') s.sound.note('bell', 74, { gain: 0.3, at: from, echo: 0.9 });
  }

  private glyph(f: Foe) {
    const line = this.places[min(LINES - 1, this.swarm?.line ?? 0)];
    return line[f.ch % line.length];
  }

  /* ----------------------------------------------------------------- end */

  private async finish(whole: boolean) {
    const { s, swarm } = this;
    const { words } = s.text;
    const n = swarm!.freed;
    this.phase = 'end';
    this.ended = true;
    this.mercy = whole ? 0 : this.mercy + 1;
    s.input.strike = null;
    s.input.release();
    const old = s.save.words;
    s.save.words = { best: max(n, old?.best ?? 0), runs: (old?.runs ?? 0) + 1, whole: (old?.whole ?? 0) + (whole ? 1 : 0) };
    s.persist();
    s.ui.cry(null);
    s.ui.clock(String(n));
    s.sound.duck('sfx', 1, 1);
    s.score.race(false);
    if (whole) {
      this.goal = 0.55;
      s.sound.play('returned', { gain: 0.36, bus: 'music', echo: 0.8 });
      await s.director.wait(3.6);
      if (s.realm !== this) return;
    } else s.sound.play('sigh', { gain: 0.5, echo: 0.8 });
    s.ui.say(whole ? words.done(n) : words.lost(n), 4.5);
    await s.director.wait(4.6);
    if (s.realm !== this) return;
    if (whole || old) s.ui.say(!old ? words.first : n > old.best ? words.better : n === old.best ? '' : words.behind(old.best - n), 5);
    await s.director.wait(whole ? 2.5 : 0.6);
    if (s.realm !== this) return;
    s.ui.clock(null);
    this.phase = 'wait';
  }

  /* ---------------------------------------------------------- the picture */

  /** From the south and above, so that the pale water lies behind the letters, and behind it the stones. */
  private look(k: number) {
    const { s, eyes: view } = this;
    const { player } = s;
    const { aspect } = s.engine.camera;
    const tall = clamp((1.25 - aspect) / 0.75);
    const [eye, at] = [p0, p1];
    let fov = mix(46, 50, tall);
    if (this.phase === 'end' && this.ended && this.goal > 0.5) {
      // The poem, whole.
      eye.set(0, 4.6, mix(-1, 12, tall));
      at.set(0, 4.9, -28);
      fov = mix(50, 56, tall);
    } else if (this.phase === 'wait') {
      eye.set(player.x * 0.7, 3.7, player.z + mix(9.5, 12, tall));
      at.set(player.x * 0.7, 3.1, player.z - 8);
    } else {
      const back = mix(11.5, 12, tall);
      eye.set(player.x, mix(7, 8.6, tall) + player.y * 0.2, player.z + back);
      at.set(player.x, mix(1.9, 1.4, tall) + player.y * 0.2, player.z - mix(3.4, 2.2, tall));
    }
    view.eye.lerp(eye, k);
    view.at.lerp(at, k);
    view.fov = mix(view.fov, fov, k);
  }

  private draw(dt: number) {
    const { s, letters, glow, marks, walls, swarm, made } = this;
    if (!made) return;
    const { player, time } = s;
    letters.begin();
    glow.begin();
    marks.begin();
    walls.begin();
    if (swarm && this.phase !== 'wait') {
      for (const f of swarm.foes) this.body(f);
      for (const r of swarm.rows) {
        const done = clamp(r.t * ROW.speed - 1, 0, r.length);
        marks.add(KIND.lane, r.x + sin(r.a) * done, r.z + cos(r.a) * done, 0.95, clamp(1 + r.t / ROW.warn), clamp((r.t + ROW.warn) / 0.2) * clamp((r.length - done) / 4) * 0.8, r.a, max(1, r.length - done));
      }
      for (const w of swarm.ripples) walls.add(w.x, w.z, w.r, 0.55 * clamp(w.t / 0.12) * clamp((11 - w.r) / 4));
      for (const q of swarm.songs) this.ring(q);
    }
    this.flying(dt);
    this.around();
    for (const b of [...this.bolts]) {
      b.t += dt / b.long;
      if (b.foe && swarm?.foes.includes(b.foe)) b.to.set(b.foe.x, b.foe.kind === 'great' ? 1.5 : 0.5 + b.foe.y, b.foe.z);
      if (b.t >= 1) {
        this.bolts.splice(this.bolts.indexOf(b), 1);
        continue;
      }
      for (let i = 0; i < 7; i++) {
        const t = clamp(b.t - i * 0.05);
        const q = t * t * (1.6 - 0.6 * t);
        p0.lerpVectors(b.from, b.to, q).addScaledVector(b.bend, 4 * q * (1 - q));
        glow.add(p0, mix(0.85, 0.35, i / 7), 1.2 * (1 - i / 7.5) ** 1.5, GLOW.light, i);
      }
    }
    // What the visitor has left.
    const lit = this.phase === 'play' ? swarm!.flames : 0;
    this.flames.forEach((k, i) => {
      const want = i < lit ? (swarm!.guard > 0.2 ? 0.55 + 0.45 * sin(time * 34) : 1) : 0;
      this.flames[i] = k + (want - k) * (1 - exp(-dt * 7));
      if (k < 0.01) return;
      const a = time * 0.9 + (i / FLAMES) * PI * 2;
      p0.set(player.x + sin(a) * 0.86, player.y + 1.05 + 0.14 * sin(a * 2 + time * 0.7), player.z + cos(a) * 0.86);
      glow.add(p0, 0.72 * ease(clamp(k)), 0.8 * k, GLOW.light, i);
    });
    made.writing.update(dt, swarm ? (swarm.over && swarm.flames > 0 ? LINES : swarm.line) : 0, swarm && swarm.t > 0 ? swarm.written * (LONG / (LONG - 1.5)) : 0, (at, i) => {
      glow.add(at, 3, 1, GLOW.light, 0);
      s.sound.note('glass', [69, 74, 77, 81, 86][i], { gain: 0.09, at, reach: 40, echo: 1 });
      s.spray.burst(at, { count: 18, out: 1, up: 0.7, wide: 0.4, size: 0.05, glow: 1, weight: 0.1, life: 1.4 });
    });
    // Its light falls on the stones.
    const line = min(LINES - 1, swarm?.line ?? 0);
    for (let i = 0; i < FIRES; i++) {
      const p = stoneAt((line + i) % LINES, this.lang);
      const on = swarm && (swarm.over || i === 0) ? 1 : 0;
      made.fires[i].set(p.x * 0.88, 4.5, p.z * 0.88, 5 * on);
    }
    letters.end();
    glow.end();
    marks.end();
    walls.end();
  }

  /** A letter as a small creature: it hops as it goes, crouches before it leaps, and lies flat when it is out of breath. */
  private body(f: Foe) {
    const { letters, marks, s } = this;
    const { time } = s;
    const ch = this.glyph(f);
    const great = f.kind === 'great';
    const bold = !great && f.life > 1;
    let tall = great ? 2.9 : bold ? 1.18 : 0.98;
    const v = hypot(f.vx, f.vz);
    const beat = time * (great ? 4.5 : 9.5) + f.id * 1.7;
    let y = f.y;
    let [turn, lean, roll, squash, heat] = [0.28 * sin(f.id * 2.3 + time * 0.6), 0, 0, 0, 0];
    if (f.mood === 'rise') {
      const k = ease(clamp(f.t / (great ? 1.1 : 0.55)));
      y = -tall * (1 - k);
      roll = (1 - k) * f.side * 0.7;
      if (f.t < 0) return;
    } else if (f.mood === 'roam') {
      const hop = abs(sin(beat));
      y += 0.16 * hop * clamp(v / 2.5) * (great ? 1.4 : 1);
      squash = 0.13 * (1 - hop) * clamp(v / 2.5);
      roll = 0.16 * sin(beat) * clamp(v / 2.5);
    } else if (f.mood === 'march') {
      const on = f.row!.t >= 0;
      const p = time * (on ? 22 : 5) - f.nth * 0.9;
      y += on ? 0.18 * abs(sin(p)) : -0.98 * (1 - ease(clamp((f.row!.t + ROW.warn) * 2.6 - f.nth * 0.12)));
      roll = 0.2 * sin(p);
      heat = on ? 0.9 : 0.25 + 0.6 * clamp(1 + f.row!.t / ROW.warn);
    } else if (f.mood === 'aim') {
      const k = clamp(f.t / (great ? GREAT.aim : 0.5));
      heat = great ? 0.75 * k : 0.35 + 0.65 * k;
      squash = 0.34 * ease(k);
      roll = 0.07 * sin(time * 40) * k;
      marks.add(great ? KIND.word : KIND.drop, f.tx, f.tz, great ? GREAT.r : 0.7, k, clamp(f.t / 0.1) * (great ? 1 : 0.75));
    } else if (f.mood === 'leap') {
      const u = clamp(f.t / 0.46);
      heat = 1;
      squash = -0.2 * sin(u * PI);
      roll = f.side * (1 - u) * 0.5;
      if (great) marks.add(KIND.word, f.tx, f.tz, GREAT.r, 1, 1);
    } else {
      const long = great ? GREAT.spent : 1;
      const k = clamp(f.t / 0.12) * clamp((long - f.t) / 0.3);
      squash = (great ? 0.12 : 0.3) * k;
      lean = -0.35 * k;
      heat = 0.4 * clamp(1 - f.t * 3);
      roll = 0.12 * sin(time * 5 + f.id) * k;
    }
    if (f.hit > 0) {
      squash += 0.16 * f.hit;
      roll += 0.2 * f.hit * f.side;
    }
    tall *= 1 + 0.04 * sin(f.id * 5);
    letters.add(ch, f.x, y, f.z, tall, turn, lean, roll, squash, heat, 0.32 * f.hit, great ? 1.4 : 1.1);
  }

  /** Undone, they can be read. Some go with the visitor, the others to their stone. */
  private flying(dt: number) {
    const { letters, free, s } = this;
    for (const f of [...free]) {
      f.t += dt / f.long;
      const t = clamp(f.t);
      if (f.t >= 1) {
        free.splice(free.indexOf(f), 1);
        if (f.slot >= 0 && this.round[f.slot]) this.round[f.slot].k = 1;
        continue;
      }
      if (f.slot >= 0) this.seat(f.slot, p1);
      else p1.set(f.to.x, f.to.y, f.to.z);
      const q = f.slot >= 0 ? ease(t) : t * t * (1.5 - 0.5 * t);
      p0.lerpVectors(f.from, p1, q).addScaledVector(f.bend, 4 * q * (1 - q) * (f.slot >= 0 ? 0.5 : 0.8));
      p0.y += f.slot >= 0 ? 0 : 0.6 * clamp(t * 6) * (1 - t);
      const size = f.slot >= 0 ? mix(f.tall, 0.21, ease(clamp(t * 1.3))) : mix(f.tall, 0.42, ease(clamp(t * 1.6))) * clamp((1 - t) * 9);
      letters.add(f.ch, p0.x, p0.y, p0.z, size, f.turn * (1 - t) * t, 0, 0.3 * sin(s.time * 3 + f.turn), 0, 0, clamp(0.25 + f.t * 5), 1);
    }
  }

  /** The place of a gathered letter in the round about the visitor. */
  private seat(i: number, out: Vector3) {
    const { player, time } = this.s;
    const low = i < 16;
    const [n, k] = low ? [16, i] : [15, i - 16];
    const a = (k / n) * PI * 2 + time * (low ? 0.8 : -0.65);
    const r = low ? 1.25 : 1.05;
    return out.set(player.x + sin(a) * r, player.y + (low ? 0.42 : 1.72) + 0.06 * sin(time * 2 + i), player.z + cos(a) * r);
  }
  private around() {
    const { letters, glow, round, s } = this;
    const full = round.length >= SONG;
    const beat = full ? 1 + 0.18 * sin(s.time * 9) : 1;
    round.forEach((q, i) => {
      if (q.k < 1) return;
      this.seat(i, p0);
      letters.add(q.ch, p0.x, p0.y, p0.z, 0.21 * beat * (full ? 1.35 : 1), 0, 0, 0, 0, 0, full ? 1 : 0.62, 1.2);
      if (full && i % 4 === 0) glow.add(p0, 0.7, 0.5 * beat, GLOW.light, i);
    });
  }
  /** A song goes out: the thirty-one run ahead of it in a ring. */
  private ring(q: { x: number; z: number; r: number }) {
    const { letters, glow } = this;
    const fade = clamp((15 - q.r) / 4);
    const all = this.places.flat();
    for (let i = 0; i < SONG; i++) {
      const a = (i / SONG) * PI * 2 + q.r * 0.05;
      p0.set(q.x + sin(a) * q.r, 0.25, q.z + cos(a) * q.r);
      letters.add(all[i % all.length], p0.x, p0.y, p0.z, (0.5 + 0.05 * q.r) * fade, 0, 0, 0, 0, 0, 1, 1);
      p0.y = 0.5;
      glow.add(p0, 1.9, 0.75 * fade, GLOW.light, i);
    }
  }
}
const [p0, p1] = [new Vector3(), new Vector3()];
