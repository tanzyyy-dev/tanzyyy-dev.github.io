import { Group, InstancedMesh, Matrix4, Mesh, Quaternion, Scene, Vector3 } from 'three';
import { GLOW, Glow } from '../beast/glow';
import { clamp } from '../core/director';
import type { View } from '../core/rig';
import type { Playing, Sound } from '../core/sound';
import { LOOPS } from '../core/sound';
import type { Realm, Stage } from '../stage';
import { block, carve, geometry, hew, limb, open, type Field } from '../world/carve';
import type { Collider } from '../world/kit';
import { FIRES, Mason, weathered } from '../world/masonry';
import { GATE, RING, SONGS, USUAL, lampAt, stoneAt } from './songs';
import { Waves } from './waves';

const { sin, cos, PI, hypot, exp, floor, max, min, random } = Math;
const any = (n: number) => 1 + floor(random() * n);
/** Lights around a stone that tell how far its piece has come. */
const HOURS = 17;

/**
 * Stones on a round floor in the night sea, and in each of them a piece
 * of this museum lies asleep. What sounds goes out over the water as light.
 */
export class Hall implements Realm {
  scene = new Scene();
  outside = true;
  floors = [{ kind: 'disc' as const, x: 0, z: 0, r0: 0, r1: RING.r - 0.35, y: RING.y }];
  colliders: Collider[] = SONGS.map((_, i) => {
    const { x, z } = stoneAt(i);
    return { kind: 'cyl' as const, x, z, r: 0.62, y0: 0, y1: 5 };
  }).concat({ kind: 'cyl', ...GATE, r: 0.32, y0: 0, y1: 3 });
  framing = { distance: 6.6, pitch: 0.13, rise: 1.7, fov: 48 };
  pace = 4;
  chase: { view: View; ear: Vector3; lamp: Vector3; leap(): void } | null = null;
  private glow = new Glow(260);
  private waves: Waves;
  private fires: ReturnType<typeof weathered>['fires'] = [];
  private scope: ReturnType<Sound['scope']> = null;

  /** The stone whose piece is awake, or -1. */
  private now = -1;
  private playing: Playing[] = [];
  private from = 0;
  private long = 1;
  /** Counts what was chosen, so that a slow recording does not come after a later one. */
  private turn = 0;
  private loading = false;
  private parts = SONGS[0].files.map(() => true);
  private under = -1;
  private lit = SONGS.map(() => 0);
  private near = -1;
  private asked = '';
  private morning = 0;
  private beat = 0;
  private since = 0;
  private round = 0;

  constructor(private s: Stage) {
    this.waves = new Waves(s.quality.mobile);
  }

  async prepare() {
    const { s, scene } = this;
    const wait = () => new Promise((r) => setTimeout(r, 0));
    const { group, fires } = await build(s.quality.mobile, wait);
    this.fires = fires;
    scene.add(group, this.glow.points, this.waves.points);
    s.sound.preloadInstrument('glass', 'bell');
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
      s.score.songs();
      this.scope = s.sound.scope();
      this.morning = 0;
      this.asked = '';
      this.parts.fill(true);
      s.dawn(0);
      s.ui.day(false);
      s.save.songs ??= { heard: 0 };
      s.stand(0, RING.start, PI, RING.y);
      s.companion?.come();
      await s.fade(1, 1.2);
    });
    if (s.realm === this) s.ui.label(s.text.song.work);
  }

  left() {
    const { s } = this;
    this.sleep(1.5);
    this.scope?.close();
    this.scope = null;
    this.chase = null;
    s.input.strike = null;
    s.rig.view = null;
    s.dawn(1);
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

  /* ---------------------------------------------------------- the pieces */

  private async wake(i: number) {
    const { s } = this;
    const { sound } = s;
    this.sleep(0.9);
    const turn = ++this.turn;
    this.now = i;
    this.loading = true;
    this.long = SONGS[i].turn;
    const p = stoneAt(i);
    sound.note('bell', [62, 65, 69, 70, 74, 76, 77, 81, 82, 86, 88, 89][i], { gain: 0.3, at: { ...p, y: 2 }, echo: 0.8 });
    s.spray.burst({ x: p.x * 0.93, y: 2.2, z: p.z * 0.93 }, { count: 50, out: 0.9, up: 1.2, wide: 0.5, size: 0.026, glow: 1, weight: 0.1, life: 1.8 });
    s.ui.label(s.text.song.songs[i]);
    const { files, gain, once } = SONGS[i];
    const got = await Promise.all(files.map((f) => sound.load(f)));
    if (turn !== this.turn || s.realm !== this) {
      // Somebody has decided otherwise in the meantime.
      if (this.now !== i) this.forget(i);
      return;
    }
    this.loading = false;
    if (got.some((b) => !b)) {
      this.now = -1;
      s.ui.label(null);
      return;
    }
    const when = sound.now + 0.35;
    this.playing = files.map((f, k) => sound.play(f, { bus: 'music', echo: 0, loop: !once, when, attack: 0.02, gain: i || this.parts[k] ? gain : 0 }));
    this.from = when;
    this.long = LOOPS[files[0]] ?? got[0]!.duration;
    if (!i) this.long = SONGS[0].turn;
    s.save.songs!.heard |= 1 << i;
    s.persist();
  }
  private sleep(seconds: number) {
    this.turn++;
    this.loading = false;
    for (const p of this.playing) p.stop(seconds);
    this.playing = [];
    const was = this.now;
    this.now = -1;
    if (was >= 0) this.forget(was);
  }
  /** All pieces at once would be too much for the memory of a phone. */
  private forget(i: number) {
    this.s.sound.forget(...SONGS[i].files.filter((f) => !this.s.score.needs(f)));
  }

  private choose(id: string) {
    const { s } = this;
    s.save.songs!.tune = id === USUAL ? undefined : id;
    s.score.choose(id);
    s.persist();
    s.sound.note('glass', 81, { gain: 0.25, echo: 0.8 });
    s.ui.say(id === USUAL ? s.text.song.given : s.text.song.taken, 4.5);
  }

  /* ---------------------------------------------------------- only to listen */

  private rest() {
    const { s } = this;
    const { player } = s;
    this.since = 0;
    this.round = Math.atan2(s.rig.eye.x, s.rig.eye.z);
    s.input.release();
    this.chase = {
      view: { eye: s.rig.eye.clone(), at: s.rig.at.clone(), fov: 50 },
      ear: new Vector3(player.x, player.y + 1.6, player.z),
      lamp: new Vector3(player.x + 0.6, player.y + 1.9, player.z),
      leap: () => this.rise(),
    };
    s.input.strike = () => this.rise();
    s.rig.blendTime = 4.5;
    this.look(0);
    s.ui.label(null);
    s.ui.hint(s.text.song.move);
  }
  private rise() {
    const { s } = this;
    // The press that began it does not end it.
    if (!this.chase || this.since < 0.8) return;
    this.chase = null;
    s.input.strike = null;
    s.rig.blendTime = 2.2;
    s.ui.hint(null);
  }
  /** Slowly round the ring, high enough to see how the music leaves over the water. */
  private look(dt: number) {
    const { s, chase } = this;
    if (!chase) return;
    if (!s.settings.calm) this.round += dt * 0.05;
    const a = this.round;
    chase.view.eye.set(sin(a) * 17.5, 7.6 + (s.settings.calm ? 0 : 1.4 * sin(this.since * 0.07)), cos(a) * 17.5);
    chase.view.at.set(-sin(a) * 9, 0.2, -cos(a) * 9);
  }

  /* -------------------------------------------------------- every frame */

  tread(what: 'step' | 'jump' | 'land', hard: number) {
    const { sound, player } = this.s;
    const at = { x: player.x, y: player.y, z: player.z };
    if (what === 'land') sound.play('land', { gain: 0.35 * hard, at, echo: 0.6 });
    else sound.play(`stone${any(8)}`, { gain: 0.26, rate: 0.94 + random() * 0.12, at, reach: 9, echo: 0.6 });
  }

  frame(dt: number) {
    const { s } = this;
    this.since += dt;
    if (this.chase) {
      this.look(dt);
      if (this.since > 0.8 && hypot(s.input.move.x, s.input.move.y) > 0.3) this.rise();
      else if (this.since > 7) s.ui.hint(null);
    }
    this.follow();
    this.offer();
    this.step();
    this.waves.update(dt, this.playing.length && this.scope ? this.scope.read() : null, this.scope?.step ?? 1);
    if (this.now >= 0) this.waves.hue.lerp(goal.set(...SONGS[this.now].hue), 1 - exp(-dt * 1.2));
    this.ripple(dt);
    this.sky(dt);
    this.shine(dt);
  }

  /** Seconds into the piece. */
  private get at() {
    return this.playing.length ? max(0, this.s.sound.now - this.from) : 0;
  }
  /** What comes after the end. */
  private follow() {
    if (!this.playing.length || this.s.director.playing) return;
    const { once, turn } = SONGS[this.now];
    if (this.chase ? this.at > (once ? this.long + 1.5 : turn) : once && this.at > this.long + 2.5) void this.wake(this.chase ? (this.now + 1) % SONGS.length : this.now);
  }

  /** Whatever can be done from here. */
  private offer() {
    const { s } = this;
    const { player } = s;
    const { song } = s.text;
    let near = -1;
    let best = 2.35;
    for (let i = 0; i < SONGS.length; i++) {
      const p = stoneAt(i);
      const d = hypot(player.x - p.x, player.z - p.z);
      if (d < best) [near, best] = [i, d];
    }
    this.near = near;
    const free = s.walking && !s.director.playing && !this.chase;
    const gate = hypot(player.x - GATE.x, player.z - GATE.z) < 2.5;
    const middle = hypot(player.x, player.z) < 1.9 && this.now >= 0;
    const chosen = near >= 0 && (s.save.songs?.tune ?? USUAL) === SONGS[near].id;
    const key = !free ? '' : near >= 0 ? `${near}${near === this.now ? (chosen ? 'c' : 'p') : ''}` : gate ? 'gate' : middle ? 'middle' : '';
    if (key === this.asked) return;
    this.asked = key;
    const act = (fn: () => void) => () => {
      this.asked = '';
      fn();
    };
    if (!key) s.ui.ask(null);
    else if (near >= 0 && near === this.now) {
      const id = SONGS[near].id;
      // The usual piece cannot be given back for itself.
      const other: [string, () => void][] = chosen ? (id === USUAL ? [] : [[song.usual, act(() => this.choose(USUAL))]]) : [[song.take, act(() => this.choose(id))]];
      s.ui.ask([[song.stop, act(() => {
        this.sleep(1.6);
        s.ui.label(null);
      })], ...other]);
    } else if (near >= 0) s.ui.ask([[song.play, act(() => void this.wake(near))]]);
    else if (gate) s.ui.ask([[song.back, act(() => void this.back())]]);
    else s.ui.ask([[song.rest, act(() => this.rest())]]);
  }

  /** The first piece has six parts, and a lamp for each. */
  private step() {
    const { s } = this;
    if (this.now || !this.playing.length) {
      this.under = -1;
      return;
    }
    const { player, sound } = s;
    const k = this.parts.findIndex((_, i) => hypot(player.x - lampAt(i).x, player.z - lampAt(i).z) < 0.7);
    if (k !== this.under && k >= 0 && !this.chase) {
      this.parts[k] = !this.parts[k];
      this.playing[k].level(this.parts[k] ? SONGS[0].gain : 0, 0.9);
      const p = { ...lampAt(k), y: RING.y + 0.5 };
      sound.note('glass', this.parts[k] ? 81 : 69, { gain: 0.16, at: p, echo: 0.7 });
      if (this.parts[k]) s.spray.burst(p, { count: 22, out: 0.7, up: 0.9, wide: 0.1, size: 0.024, glow: 1, weight: 0.1, life: 1.2 });
    }
    this.under = k;
  }

  /** Low notes touch the sea in front of the stone. */
  private ripple(dt: number) {
    const { waves, s } = this;
    this.beat -= dt;
    if (this.now < 0 || this.beat > 0 || waves.bass < 0.3) return;
    this.beat = 0.7;
    const a = stoneAt(this.now).a + (random() - 0.5) * 0.7;
    s.sea.ring(sin(a) * 12, cos(a) * 12, 0.35 + 0.5 * waves.bass);
  }

  /** Each piece has its own hour. */
  private sky(dt: number) {
    const { s } = this;
    const { dawn, id } = SONGS[max(0, this.now)];
    let want = this.now >= 0 && !this.loading ? dawn : this.now >= 0 ? this.morning : 0;
    // This one brings the morning itself.
    if (id === 'finale') want *= clamp((this.at - 56) / 40);
    const next = this.morning + (want - this.morning) * (1 - exp(-dt * 0.45));
    if (Math.abs(next - this.morning) < 1e-5) return;
    if (this.morning < 0.42 !== next < 0.42) s.ui.day(next >= 0.42);
    this.morning = next;
    s.dawn(next);
  }

  private shine(dt: number) {
    const { glow, s, fires, waves } = this;
    const { time } = s;
    const day = 1 - 0.5 * this.morning;
    glow.begin();
    const lights: { x: number; y: number; z: number; w: number }[] = [];
    for (let i = 0; i < SONGS.length; i++) {
      const on = i === this.now;
      const want = on ? (this.loading ? 0.45 + 0.3 * sin(time * 6) : 0.75 + 0.6 * waves.level) : i === this.near ? 0.42 : 0.12;
      this.lit[i] += (want - this.lit[i]) * (1 - exp(-dt * 5));
      const k = this.lit[i];
      const { a } = stoneAt(i);
      const [ox, oz] = [cos(a), -sin(a)];
      const r = RING.stones - 0.5;
      const p = { x: sin(a) * r, y: RING.y + 1.72, z: cos(a) * r };
      glow.add(p, 0.9 + 0.5 * k, 1.5 * k * day, GLOW.light, i);
      lights.push({ ...p, x: p.x * 0.88, z: p.z * 0.88, w: 2.6 * k * day });
      if (!on) continue;
      const far = this.loading ? 0 : (this.at % (this.long + 0.01)) / this.long;
      for (let j = 0; j < HOURS; j++) {
        const q = (j / (HOURS - 1) - 0.5) * PI * 1.1;
        const passed = clamp(far * HOURS - j);
        glow.add({ x: sin(a) * (r + 0.4) - ox * sin(q) * 1.25, y: RING.y + 1.85 + cos(q) * 1.7, z: cos(a) * (r + 0.4) - oz * sin(q) * 1.25 }, 0.2 + 0.14 * passed, (0.35 + 1.3 * passed) * day, GLOW.light, j);
      }
    }
    if (this.now === 0) for (let i = 0; i < 6; i++) {
      const p = lampAt(i);
      const k = this.parts[i] ? 1 : 0.16;
      glow.add({ ...p, y: RING.y + 0.42 + 0.06 * sin(time * 1.4 + i) }, 0.7, 1.1 * k * day, GLOW.light, i);
    }
    // The way home.
    const home = { x: GATE.x, y: RING.y + 1.02, z: GATE.z };
    glow.add(home, 0.9, 1.2 * day, GLOW.light, 9);
    lights.sort((a, b) => b.w - a.w);
    lights.splice(FIRES - 1, 9, { ...home, w: 1.2 * day });
    lights.forEach((l, i) => fires[i].set(l.x, l.y, l.z, l.w));
    glow.end();
  }
}
const goal = new Vector3();

/* ----------------------------------------------------------------- stones */

const STONE: Field = (x, y, z) => block([x, y, z], [0, 1.2, 0], [0.66 - 0.05 * y, 1.9, 0.3], 0.07);
const SHAPES: { f: Field; from: [number, number, number]; to: [number, number, number]; h: number; cuts: [number, number]; at: () => Matrix4[] }[] = [
  {
    f: STONE, from: [-1, -0.9, -0.65], to: [1, 3.4, 0.65], h: 0.075, cuts: [9, 0.09],
    at: () => SONGS.map((_, i) => put(stoneAt(i).x, RING.y, stoneAt(i).z, stoneAt(i).a + (i % 2 ? PI : 0), 1 + 0.05 * sin(i * 5), 1 + 0.09 * sin(i * 9 + 1))),
  },
  {
    // A small lantern beside the way home.
    f: (x, y, z) => min(
      block([x, y, z], [0, 0.32, 0], [0.24, 0.5, 0.24], 0.05), block([x, y, z], [0, 1.44, 0], [0.36 - 0.12 * (y - 1.3), 0.13, 0.36 - 0.12 * (y - 1.3)], 0.04),
      limb([Math.abs(x), y, Math.abs(z)], [0.2, 0.7, 0.2], [0.2, 1.4, 0.2], 0.05),
    ),
    from: [-0.5, -0.3, -0.5], to: [0.5, 1.7, 0.5], h: 0.05, cuts: [5, 0.03],
    at: () => [put(GATE.x, RING.y, GATE.z, 0.16)],
  },
  {
    // Far out stand others, much larger. Nobody knows what sleeps in them.
    f: STONE, from: [-1, -0.9, -0.65], to: [1, 3.4, 0.65], h: 0.1, cuts: [7, 0.12],
    at: () => SONGS.map((_, i) => {
      const a = -(i / SONGS.length) * PI * 2 + PI + 0.2 * sin(i * 3);
      const r = 72 + 14 * sin(i * 7);
      return put(sin(a) * r, 0, cos(a) * r, a + 0.3 * sin(i * 4), 5 + sin(i * 11), 5.6 + 1.8 * sin(i * 5));
    }),
  },
  {
    f: (x, y, z) => hypot(x, y * 0.8, z * 1.2) - 1, from: [-1.15, -1.4, -1], to: [1.15, 1.4, 1], h: 0.13, cuts: [18, 0.2],
    at: () => Array.from({ length: 13 }, (_, i) => {
      const a = i * 2.4;
      const k = 0.5 + 0.35 * sin(i * 5);
      return put(sin(a) * (RING.r + 0.2 + k * 0.4), -0.1, cos(a) * (RING.r + 0.2 + k * 0.4), i, k, k * 0.8);
    }),
  },
];
function put(x: number, y: number, z: number, yaw: number, wide = 1, tall = wide) {
  return new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw), new Vector3(wide, tall, wide));
}

function ground() {
  const k = new Mason();
  const seg = 96;
  const at = (r: number, q: number, y: number) => new Vector3(sin(q) * r, RING.y + y, cos(q) * r);
  // Rings of stones, each a finger apart from the next, and shifted against each other.
  let r0 = 0.02;
  for (const [n, r1] of [[1, 1.5], [8, 2.6], [12, 3.7], [16, 5.1], [24, 6.4], [24, 7.9], [32, RING.r]]) {
    const each = seg / n;
    for (let i = 0; i < n; i++) {
      const [a, b] = [i / n, (i + 1) / n].map((v) => (v + (n % 3 ? 0 : 0.5 / n)) * PI * 2);
      const drop = n > 1 ? 0.018 * sin(i * 12.9 + n) : 0;
      const gap = n > 1 ? 0.016 : 0;
      const parts = max(1, Math.round(each));
      for (let j = 0; j < parts; j++) {
        const [p, q] = [j / parts, (j + 1) / parts].map((v) => a + gap / r1 + (b - a - (2 * gap) / r1) * v);
        const o = r1 - gap;
        k.quad(at(r0, p, drop), at(o, p, drop), at(o, q, drop), at(r0, q, drop));
        k.quad(at(o, p, -0.12), at(o, q, -0.12), at(o, q, drop), at(o, p, drop), 0.3, 0.3, 0.9, 0.9);
        if (r1 === RING.r) k.quad(at(o - 0.12, p, -2.6), at(o - 0.12, q, -2.6), at(o - 0.12, q, -0.1), at(o - 0.12, p, -0.1), 0.35, 0.35, 0.8, 0.8);
      }
    }
    r0 = r1 + 0.016;
  }
  // What lies in the joints.
  for (let i = 0; i < seg; i++) {
    const [p, q] = [i / seg, (i + 1) / seg].map((v) => v * PI * 2);
    k.quad(at(0.02, p, -0.07), at(RING.r - 0.1, p, -0.07), at(RING.r - 0.1, q, -0.07), at(0.02, q, -0.07), 0.25, 0.25, 0.25, 0.25);
  }
  return k.build();
}

async function build(coarse: boolean, wait: () => Promise<unknown>) {
  const group = new Group();
  const { material, fires } = weathered();
  group.add(new Mesh(ground(), material));
  let seed = 71;
  for (const { f, from, to, h, cuts, at } of SHAPES) {
    await wait();
    const g = hew(f, from, to, cuts[0], cuts[1], seed++);
    const { pos, idx } = carve(g, from, to, h * (coarse ? 1.35 : 1));
    const body = geometry(pos, idx, { aShade: { size: 2, of: (x, y, z, n) => [0.3 + 0.7 * open(g, x, y, z, n, [0.12, 0.35, 0.8]), 0] } }, g, 0.03);
    const all = at();
    const mesh = new InstancedMesh(body, material, all.length);
    all.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  return { group, fires };
}
