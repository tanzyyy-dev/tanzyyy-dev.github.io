import { Matrix4, Quaternion, Scene, Vector3 } from 'three';
import { GLOW, Glow } from '../beast/glow';
import type { Driven } from '../beast/pup';
import type { View } from '../core/rig';
import { clamp, ease, mix } from '../core/director';
import { shared } from '../core/shared';
import type { Realm, Stage } from '../stage';
import {
  EVERY, GATES, HAND, MOTES, OBSTACLES, ROUND, Run, TICK, follow, gateAt, hang, pilot, spot, swing, trail, turn, type Happening,
} from './course';
import { FIRES } from '../world/masonry';
import { ARCH, TERRACE, build } from './stones';

const { sin, cos, asin, atan2, exp, floor, max, min, random } = Math;
const any = (n: number) => 1 + floor(random() * n);
/** Rung by the twelve gates: up a scale that belongs to all the music here. */
const HOURS = [62, 65, 69, 70, 74, 69, 74, 77, 76, 77, 81, 86];
/** The first companion takes its time. */
const EASY = 1.28;

export const clock = (t: number) => t.toFixed(1);

/**
 * Once round a track of old stones in the sea, from the last hour of the night
 * into the morning. The visitor's hands lead the dog; the visitor waits at the
 * start, and a light runs along: their own quickest run.
 */
export class Race implements Realm {
  scene = new Scene();
  outside = true;
  floors;
  colliders = [];
  framing = { distance: 6.2, pitch: 0.12, rise: 1.7, fov: 48 };
  pace = 2.6;
  chase: { view: View; ear: Vector3; lamp: Vector3; leap(): void } | null = null;
  private made: Awaited<ReturnType<typeof build>> | null = null;
  private glow = new Glow(280);
  private phase: 'wait' | 'set' | 'run' | 'out' = 'wait';
  private run = new Run();
  private driven: Driven = { x: 0, y: 0, z: 0, heading: 0, speed: 0, turning: 0, air: false, rise: 0, dazed: 0 };
  private view: View = { eye: new Vector3(), at: new Vector3(), fov: 56 };
  private ear = new Vector3();
  private lamp = new Vector3();
  private rival: { way: number[]; slow: number } = { way: [], slow: 1 };
  private way: number[] = [];
  private since = 0;
  private left0 = 0;
  private lit = new Array<number>(GATES).fill(0);
  private morning = 0;
  private note = '';
  private good = true;
  private noted = 0;
  private hinted = false;

  constructor(private s: Stage) {
    const p = spot(TERRACE.s, TERRACE.u);
    this.floors = [{ kind: 'disc' as const, x: p.x, z: p.z, r0: 0, r1: TERRACE.r - 0.35, y: p.y }];
  }

  async prepare() {
    const { s, scene } = this;
    const wait = () => new Promise((r) => setTimeout(r, 0));
    this.made = await build(s.quality.mobile, wait);
    scene.add(this.made.group, this.glow.points);
    s.sound.preload('race', 'rush1', 'rush2', 'puff', 'block1', 'block2', 'splash', 'surface', 'leap');
    s.sound.preloadInstrument('bell', 'glass', 'pluck');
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
      this.phase = 'wait';
      this.night();
      this.home();
      await s.fade(1, 1.2);
    });
    if (s.realm === this) s.ui.label(s.text.race.work);
  }

  /** Night again, and no gate has been passed. */
  private night() {
    const { s } = this;
    this.lit.fill(0);
    this.morning = 0;
    s.dawn(0);
    s.ui.day(false);
    s.score.race(false);
  }
  /** Everybody together on the terrace, looking to where the sun will be. */
  private home() {
    const { s } = this;
    const p = spot(TERRACE.s, TERRACE.u);
    this.release();
    s.stand(p.x, p.z, 0, p.y);
    s.companion?.come();
  }
  private release() {
    const { s } = this;
    this.chase = null;
    s.input.strike = null;
    if (s.companion) s.companion.driven = null;
  }

  left() {
    const { s } = this;
    this.release();
    this.phase = 'wait';
    s.rig.view = null;
    s.rig.blendTime = 2.2;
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

  /** The dog goes to the line. */
  private async ready() {
    const { s } = this;
    await s.director.scene(async () => {
      s.input.release();
      s.ui.label(null);
      s.ui.say('', 0);
      await s.fade(0, 0.35);
      this.night();
      const best = s.save.race;
      this.rival = best ? { way: best.way, slow: 1 } : { way: trail(pilot).places, slow: EASY };
      this.run = new Run((e) => this.happens(e));
      this.way = [];
      this.since = this.left0 = 0;
      this.note = '';
      this.phase = 'set';
      s.companion!.driven = this.driven;
      this.chase = { view: this.view, ear: this.ear, lamp: this.lamp, leap: () => this.phase === 'run' && this.run.jump() };
      this.pose(0);
      this.look(1);
      s.lamp.jump(this.lamp);
      s.rig.view = this.view;
      s.rig.cut();
      await s.fade(1, 0.6);
    });
    if (s.realm !== this) return;
    // A finger or the mouse button anywhere is a leap as well.
    s.input.strike = () => this.chase?.leap();
    s.ui.clock(clock(0));
    if (!this.hinted) s.ui.hint(s.input.touch || document.body.dataset.touch ? s.text.race.touch1 : s.text.race.mouse);
    this.hinted = true;
    this.since = 0;
  }

  /* -------------------------------------------------------- every frame */

  tread(what: 'step' | 'jump' | 'land', hard: number) {
    const { sound, player } = this.s;
    const at = { x: player.x, y: player.y, z: player.z };
    if (what === 'land') sound.play('land', { gain: 0.4 * hard, at, echo: 0.6 });
    else sound.play(`stone${any(8)}`, { gain: 0.34, rate: 0.94 + random() * 0.12, at, reach: 9, echo: 0.6 });
  }

  frame(dt: number) {
    const { s, run } = this;
    // The plan lies open: the race waits.
    if (document.querySelector('dialog[open]')) dt = 0;
    const playing = s.director.playing;
    if (this.phase === 'wait') {
      if (!playing && s.walking && !s.ui.asking) {
        const { race } = s.text;
        s.ui.ask([[this.morning > 0 ? race.again : race.run, () => void this.ready()], [race.back, () => void this.back()]]);
      }
    } else if (this.phase === 'set') {
      if (!playing) this.count(dt);
    } else if (this.phase === 'run') {
      const x = s.input.move.x;
      const c = { x, slow: s.input.move.y < -0.45, hold: s.input.rising || s.input.pressing };
      this.left0 += dt;
      while (this.left0 >= TICK && !run.over) {
        this.left0 -= TICK;
        if (run.t >= (this.way.length / 3) * EVERY) this.way.push(...[run.s, run.u, max(0, run.h)].map((v) => Math.round(v * 100)));
        run.step(TICK, c);
      }
      if (this.noted > 0 && (this.noted -= dt) <= 0) this.note = '';
      s.ui.clock(clock(run.t), this.note, this.good);
    } else {
      // Past the last gate it runs out its joy.
      this.since += dt;
      run.v = max(0, run.v - dt * (this.since < 0.7 ? 1.5 : 4.2));
      run.s += run.v * dt;
      run.u += (0 - run.u) * (1 - exp(-dt * 2));
      if (run.air) {
        run.dh -= 23 * dt;
        run.h = max(0, run.h + run.dh * dt);
        run.air = run.h > 0;
      }
    }
    if (this.phase === 'set' || this.phase === 'run' || this.phase === 'out') {
      this.pose(dt);
      this.look(1 - exp(-dt * 9));
    }
    this.dawn(dt);
    this.move();
    this.shine(dt);
  }

  private count(dt: number) {
    const { s } = this;
    const before = this.since;
    this.since += dt;
    const at = (t: number) => before < t && this.since >= t;
    for (const [i, t] of [0.7, 1.4, 2.1].entries()) if (at(t)) s.sound.note('pluck', [62, 62, 69][i], { gain: 0.5, echo: 0.5 });
    if (at(2.8)) {
      this.phase = 'run';
      this.left0 = 0;
      s.sound.note('bell', 74, { gain: 0.5, echo: 0.7 });
      s.sound.play(`yap${any(3)}`, { gain: 0.5, at: this.driven, echo: 0.6 });
      s.score.race(true);
      s.ui.cry(s.text.race.go);
      setTimeout(() => s.realm === this && s.ui.hint(null), 3500);
    }
  }

  private happens(e: Happening) {
    const { s, run } = this;
    const p = spot(run.s, run.u, run.h);
    const { sound } = s;
    switch (e.what) {
      case 'leap':
        sound.play('leap', { gain: 0.22, rate: 1.5 + random() * 0.1, at: p, echo: 0.4 });
        break;
      case 'land':
        sound.play('land', { gain: 0.3, rate: 1.5, at: p, echo: 0.4 });
        s.rig.shake = max(s.rig.shake, 0.05);
        break;
      case 'mote':
        sound.note('glass', [74, 77, 81, 86][e.i % 4], { gain: 0.10, at: p, echo: 0.5 });
        s.spray.burst({ x: p.x, y: p.y + 0.35, z: p.z }, { count: 5, out: 0.6, up: 1, wide: 0.1, size: 0.022, glow: 1, weight: 0.3, life: 0.6 });
        break;
      case 'ring':
        sound.note('bell', 81, { gain: 0.4, at: p, echo: 0.8 });
        sound.play('rush1', { gain: 0.25, rate: 1.5, at: p, echo: 0.5 });
        s.spray.burst({ x: p.x, y: p.y + 0.3, z: p.z }, { count: 60, out: 2.2, up: 1.6, wide: 0.7, size: 0.03, glow: 1, weight: 0.3, life: 1 });
        break;
      case 'hit':
        sound.play(`block${any(2)}`, { gain: 0.45, rate: 1.15, at: p, echo: 0.6 });
        sound.play(`whine${any(3)}`, { gain: 0.35, rate: 1.05, at: p, echo: 0.5 });
        s.rig.shake = 0.22;
        break;
      case 'splash':
        sound.play('splash', { gain: 0.6, rate: 1.2, at: p, echo: 0.8 });
        s.sea.ring(p.x, p.z, 0.8);
        s.spray.burst({ x: p.x, y: 0.05, z: p.z }, { count: 140, out: 1.3, up: 4, wide: 0.3, size: 0.022, life: 1.3 });
        break;
      case 'back':
        sound.play('surface', { gain: 0.4, rate: 1.2, at: p, echo: 0.5 });
        s.spray.burst({ x: p.x, y: p.y + 0.3, z: p.z }, { count: 60, out: 1.6, up: 1.4, wide: 0.15, size: 0.015, life: 0.8 });
        break;
      case 'gate':
        this.pass(e.i, p);
        break;
      case 'home':
        void this.finish();
        break;
      default:
    }
  }

  private pass(i: number, p: Vector3 | { x: number; y: number; z: number }) {
    const { s, run } = this;
    s.sound.note('bell', HOURS[i - 1], { gain: 0.36, at: { ...p, y: p.y + 2 }, reach: 14, echo: 0.9 });
    s.spray.burst({ x: p.x, y: p.y + ARCH.top - 0.9, z: p.z }, { count: 36, out: 1.4, up: 0.6, wide: 1.8, size: 0.028, glow: 1, weight: 0.12, life: 1.6 });
    if (i % 3) return;
    const d = run.t - this.when(gateAt(i));
    this.good = d <= 0;
    this.note = `${d <= 0 ? '−' : '+'}${Math.abs(d).toFixed(1)}`;
    this.noted = 2.4;
  }
  /** The moment at which the light that runs along has got so far. */
  private when(s: number) {
    const { way, slow } = this.rival;
    const n = way.length / 3;
    for (let i = 1; i < n; i++) {
      const [a, b] = [way[i * 3 - 3] / 100, way[i * 3] / 100];
      if (b >= s) return (i - 1 + (s - a) / max(0.01, b - a)) * EVERY * slow;
    }
    // It arrives within the step that was not written down any more.
    return s >= ROUND && this.s.save.race && slow === 1 ? this.s.save.race.best : n * EVERY * slow;
  }

  private async finish() {
    const { s, run } = this;
    const { race } = s.text;
    this.phase = 'out';
    this.since = 0;
    s.input.strike = null;
    const time = Math.round(run.t * 10) / 10;
    const old = s.save.race;
    const better = !old || time < old.best;
    this.way.push(...[ROUND, run.u, max(0, run.h)].map((v) => Math.round(v * 100)));
    s.save.race = { best: better ? time : old.best, runs: (old?.runs ?? 0) + 1, way: better ? this.way : old.way };
    s.persist();
    s.ui.clock(clock(time), this.note, this.good);
    s.score.day(1);
    s.sound.play('returned', { gain: 0.34, bus: 'music', echo: 0.8 });
    await s.director.wait(0.6);
    if (s.realm !== this) return;
    s.ui.say(race.done(clock(time)), 4);
    await s.director.wait(3);
    if (s.realm !== this) return;
    await s.director.scene(async () => {
      await s.fade(0, 0.6);
      if (s.realm !== this) return;
      s.ui.clock(null);
      this.phase = 'wait';
      this.home();
      s.rig.cut();
      await s.fade(1, 1);
    });
    if (s.realm !== this) return;
    s.ui.say(!old ? race.first : better ? race.better : race.behind(clock(time - old.best)), 6);
    s.companion?.call();
  }

  /** What the dog does now, for its body, and where the light goes. */
  private pose(dt: number) {
    const { run, driven: d } = this;
    const p = spot(run.s, run.u, run.h);
    const lean = p.heading - atan2(run.du, max(3, run.v));
    const still = this.phase === 'set';
    d.turning = dt ? clamp(atan2(sin(lean - d.heading), cos(lean - d.heading)) / dt, -3, 3) : 0;
    Object.assign(d, { x: p.x, y: p.y, z: p.z, heading: lean, speed: still ? 0 : run.v, air: run.air && run.under <= 0, rise: run.dh, dazed: run.dazed > 0.3 ? clamp((run.dazed - 0.3) * 3) : 0 });
    this.ear.set(p.x, p.y + 0.6, p.z);
    const l = spot(run.s + 0.7 + run.v * 0.1, run.u, max(0, run.h) * 0.6 + 1.25);
    this.lamp.set(l.x, l.y, l.z);
  }

  /** Behind the dog, and low, so that the gates are high. */
  private look(k: number) {
    const { run, view, s } = this;
    const calm = s.settings.calm;
    const quick = calm ? 0 : clamp((run.v - 7) / 5);
    const h = max(0, run.h);
    const e = spot(run.s - 4.5 - 0.5 * quick, run.u * 0.62, 1.95 + h * 0.3);
    const a = spot(run.s + 4.5, run.u * 0.75, 0.95 + h * 0.35);
    const [eye, at] = [q1.set(e.x, e.y, e.z), q2.set(a.x, a.y, a.z)];
    // The place is exact along the way; only sideways and upwards it follows softly.
    const way = spot(run.s - 4.5);
    const flat = q3.set(sin(way.heading), 0, cos(way.heading));
    const ahead = eye.clone().sub(view.eye).dot(flat);
    view.eye.addScaledVector(flat, k < 1 ? ahead : 0).lerp(eye, k);
    view.at.lerp(at, k < 1 ? min(1, k * 1.8) : 1);
    view.fov = mix(view.fov ?? 56, 55 + 9 * quick, k);
  }

  /** The way round is the way of the night into the morning. */
  private dawn(dt: number) {
    const want = this.phase === 'run' ? clamp(this.run.s / ROUND) ** 1.35 : this.phase === 'out' ? 1 : this.morning;
    const next = this.phase === 'set' ? 0 : this.morning + (want - this.morning) * (1 - exp(-dt * 1.5));
    if (next === this.morning) return;
    if (this.morning < 0.42 && next >= 0.42) this.s.ui.day(true);
    this.morning = next;
    this.s.dawn(next);
  }

  /** Stones that swing and turn. */
  private move() {
    const { made, run } = this;
    if (!made) return;
    const t = this.phase === 'wait' || this.phase === 'set' ? this.s.time % 60 : run.t + (this.phase === 'out' ? this.since : 0);
    // Before the start they already move, in step with the moment at which it begins.
    const now = this.phase === 'set' ? this.since - 2.8 : t;
    for (const { o, i } of made.moving) {
      if (o.kind === 'bob') {
        const x = swing(o, now);
        const p = spot(o.s, x, hang(x));
        q0.setFromAxisAngle(up, p.heading).multiply(q4.setFromAxisAngle(ahead1, asin(x / 4.45)));
        made.meshes.bob.setMatrixAt(i, m.compose(q1.set(p.x, p.y, p.z), q0, one));
      } else {
        const p = spot(o.s);
        q0.setFromAxisAngle(up, p.heading - turn(o, now));
        made.meshes.hand.setMatrixAt(i, m.compose(q1.set(p.x, p.y, p.z), q0, one));
      }
    }
    made.meshes.bob.instanceMatrix.needsUpdate = made.meshes.hand.instanceMatrix.needsUpdate = true;
    this.now = now;
  }
  private now = 0;

  private shine(dt: number) {
    const { glow, run, made, s } = this;
    if (!made) return;
    const { time } = s;
    const day = 1 - 0.55 * this.morning;
    const running = this.phase !== 'wait';
    const here = running ? run.s : 0;
    glow.begin();
    // Gates: as many small lights as hours, and a lantern below.
    const fires: { x: number; y: number; z: number; w: number; d: number }[] = [];
    for (let i = 0; i < GATES; i++) {
      const passed = run.gate >= (i || GATES) || (!i && !running && this.morning > 0);
      const next = running ? run.gate + 1 === i : i === 0;
      const want = passed || (i === 0 && run.gate < 1) ? 1 : next ? 0.45 + 0.25 * sin(time * 5) : 0.1;
      this.lit[i] += (want - this.lit[i]) * (1 - exp(-dt * 6));
      const k = this.lit[i];
      const at = gateAt(i);
      const p = spot(at, 0, ARCH.top - 1.15);
      const f = (0.93 + 0.07 * sin(time * 5 + i * 2)) * day;
      glow.add(p, 1.5, 1.5 * k * f, GLOW.light, i);
      const n = i || GATES;
      for (let j = 0; j < n; j++) glow.add(spot(at - 0.5, (j - (n - 1) / 2) * 0.4, ARCH.top), 0.3, 0.9 * k * day, GLOW.light, j);
      const d = Math.abs(((at - here - 6 + ROUND * 1.5) % ROUND) - ROUND / 2);
      fires.push({ ...p, w: 5.5 * k * f, d });
    }
    fires.sort((a, b) => a.d - b.d);
    for (let i = 0; i < FIRES; i++) made.fires[i].set(fires[i].x, fires[i].y, fires[i].z, fires[i].w * clamp((75 - fires[i].d) / 20));
    for (const [i, q] of MOTES.entries()) {
      if (running ? run.taken.has(i) || q.s < here - 4 || q.s > here + 62 : q.s > 45) continue;
      glow.add(spot(q.s, q.u, q.h + 0.05 * sin(time * 3 + q.s)), 0.42, 1.1 * day * clamp((62 - q.s + here) / 15), GLOW.light, i);
    }
    // Whatever moves carries a light, so that it is seen in the dark.
    for (const o of OBSTACLES) {
      if (Math.abs(o.s - here) > 70) continue;
      if (o.kind === 'bob') {
        const x = swing(o, this.now);
        glow.add(spot(o.s - 0.5, x, hang(x)), 0.8, 0.9 * day, GLOW.light, o.s);
      } else if (o.kind === 'hand') {
        const a = turn(o, this.now);
        for (const k of [-1, 1]) glow.add(spot(o.s + cos(a) * HAND.r * k, sin(a) * HAND.r * k, HAND.h + 0.08), 0.5, 0.9 * day, GLOW.light, k);
      } else if (o.kind === 'ring') {
        for (let j = 0; j < 10; j++) glow.add(spot(o.s, o.u + sin(j * 0.6283 + time) * 1.05, o.h + cos(j * 0.6283 + time) * 1.05), 0.34, 1.1 * day, GLOW.light, j);
      } else if (o.kind === 'bar') for (const k of [-1, 1]) glow.add(spot(o.s, k * 2.42, o.top + 0.22), 0.4, 0.8 * day, GLOW.light, k);
    }
    // The light that runs along.
    if (running && this.rival.way.length) {
      const { way, slow } = this.rival;
      const t = this.phase === 'set' ? 0 : (this.phase === 'out' ? run.t + this.since : run.t) / slow;
      const end = (way.length / 3 - 1) * EVERY;
      for (let j = 0; j < 12; j++) {
        const back = t - j * 0.045;
        if (back < 0 && j) break;
        const q = follow(way, back);
        const on = back > end ? (back - end) * 8 : 0;
        // Not over the dog itself: there it steps aside and grows faint.
        const near = clamp(1 - Math.abs(q.s + on - run.s) / 2.6);
        const p = spot(q.s + on, q.u + near * (q.u > 0.6 ? -1.3 : 1.3), q.h + 0.42 + (j ? 0 : 0.06 * sin(time * 17)));
        glow.add(p, (j ? 0.55 : 1.15) * (1 - j / 14), (j ? 0.55 : 1.5) * (1 - j / 13) * (1 - 0.55 * near) * clamp(1.6 - on / 20), GLOW.light, 0);
      }
    }
    glow.end();
  }
}
const m = new Matrix4();
const [q0, q4] = [new Quaternion(), new Quaternion()];
const [q1, q2, q3, up, one, ahead1] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(0, 1, 0), new Vector3(1, 1, 1), new Vector3(0, 0, 1)];
