import { Vector3 } from 'three';
import { clamp, ease, easeInOut, mix } from '../core/director';
import type { View } from '../core/rig';
import { shared } from '../core/shared';
import type { PlayOptions, Playing } from '../core/sound';
import type { Stage } from '../stage';
import type { Islet } from '../world/islet';
import { ISLET } from '../world/plan';
import { face, follow, howl, pant, reel, rest, sit } from './acts';
import { Body } from './body';
import { Effects } from './effects';
import type { Stars } from './dream';
import { ARENA, DREAM, Fight, KNOTS, WAKING, pulled, type Happening, type Trick } from './fight';
import { GLOW, Glow } from './glow';
import { Pup } from './pup';

const { sin, cos, hypot, atan2, PI, max, min, random, floor, abs } = Math;
const v = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const wrap = (a: number) => atan2(sin(a), cos(a));
const any = (n: number) => 1 + floor(random() * n);
const ramp = (t: number, a: number, b: number) => ease(clamp((t - a) / (b - a)));

/** What each knot has swallowed, in the order in which they come undone: echo, time, flow, words, life, and colour last of all. */
const HOLDS = [1, 3, 4, 5, 6, 2];
/** The voice it remembers. */
const VOICE: Record<Trick, string> = { paw: 'ote', paws: 'okawari', fetch: 'totte', speak: 'hoero', shake: 'buru', spin: 'maware', howl: 'utatte', leap: 'tonde', stay: 'mate' };
/** Where the beast sits and where the visitor stands when it begins. */
const [BX, BZ] = [ARENA.x, ARENA.z + 9];
const [MX, MZ] = [ARENA.x, ARENA.z - 9];
const INTRO = 18.4;
const OUTRO = 25;

/**
 * The hidden encounter. In the morning the stone dog on the islet can be woken:
 * it eats the sun, takes back everything the visitor has given to the world,
 * and has to be calmed with light.
 */
export class Hunt {
  body: Body | null = null;
  fx: Effects | null = null;
  private through = new Glow(4, true);
  pup: Pup;
  private fight: Fight | null = null;
  private phase: 'idle' | 'intro' | 'fight' | 'lost' | 'won' | 'outro' = 'idle';
  private built: Promise<void> | null = null;
  private lift: (() => void) | null = null;
  view: View = { eye: v(), at: v(), fov: 46 };
  /** The eclipse: how dark, mouthfuls taken, ring of light. */
  private dark = [0, 0, 0];
  /** How far the lens is stopped down by day. */
  private stop = 1;
  private yaw = PI;
  private mercy = 0;
  private wish = 0;
  private cool = 0;
  /** The time of the beast stops for a moment when a knot bursts. */
  private slow = 0;
  private lastAt = v();
  private known = new Set<Trick>();
  private breath: Playing | null = null;
  private knotSide = 1;
  private sat = 0;
  private spark = 0;
  /** Where the swallowed sun is while it floats back; null while it lies in the belly. */
  private sunAt: { p: Vector3; size: number; power: number } | null = null;
  private rings = 0;
  /** Not the encounter itself, but the dog's dream of it: harder rules, another sky, another end. */
  private dream = false;
  /** In the dream it is night, from the moment the picture went dark. */
  asleep = false;
  stars: Stars | null = null;
  /** How loud it sings while the dream begins. */
  singing = 0;
  /** Lights that a scene wants to have drawn in this frame. */
  sparks: { x: number; y: number; z: number; size: number; power: number }[] = [];
  /** The whole dream so far, with all its attempts. */
  private tally = { t: 0, blows: 0 };
  private get rules() {
    return this.dream ? DREAM : WAKING;
  }

  constructor(readonly s: Stage, readonly islet: Islet) {
    this.pup = new Pup(s);
    s.engine.scene.add(this.pup.group, this.through.points);
    s.onFrame.push((dt) => this.update(dt));
    s.onStep.push((x, z) => {
      if (this.phase === 'fight') s.sea.ring(x, z, 0.2);
    });
    s.onLand.push(() => {
      if (!s.arena) return;
      s.sea.ring(s.player.x, s.player.z, 0.55);
      s.spray.burst({ x: s.player.x, y: 0.03, z: s.player.z }, { count: 46, out: 1.8, up: 1.9, wide: 0.3, size: 0.02, life: 0.7 });
    });
    if (s.save.pup) void this.welcome();
  }

  /** Someone who comes back in the morning is met by the small dog. */
  private async welcome() {
    const { s, pup } = this;
    s.sound.preload('yap1', 'yap2', 'yap3', 'whine1', 'whine2', 'whine3', 'shakesmall');
    await pup.build(() => this.pause());
    const { x, y, z, heading } = s.player;
    pup.place(x + sin(heading + 2.4) * 1.4, z + cos(heading + 2.4) * 1.4, heading, y);
    pup.show(true);
    pup.join();
  }

  private pause() {
    return new Promise((r) => setTimeout(r, 0));
  }

  /** Carve everything while the visitor is still on the way. */
  prepare() {
    return (this.built ??= (async () => {
      const { s } = this;
      const { mobile } = s.quality;
      const fx = new Effects(s.spray, (x, z, size) => s.sea.ring(x, z, size));
      const body = new Body(1);
      body.onFoot = (x, z, hind) => this.stomp(x, z, hind);
      await body.build(mobile ? 0.15 : 0.1, () => this.pause());
      await fx.build(s.text.hunt.bark, () => this.pause());
      if (!this.pup.body.stones.length) await this.pup.build(() => this.pause());
      body.group.visible = fx.group.visible = false;
      s.engine.scene.add(body.group, fx.group);
      s.engine.notMirrored.push(this.through.points);
      this.body = body;
      this.fx = fx;
      s.sound.preload('growl1', 'growl2', 'bark1', 'bark2', 'bark3', 'howl1', 'howl2', 'slam1', 'slam2', 'stomp1', 'stomp2', 'stomp3', 'rush1', 'rush2', 'block1', 'block2');
      s.sound.preload('whirl', 'shakeoff', 'hiss1', 'hiss2', 'hiss3', 'clink1', 'clink2', 'clink3', 'crack1', 'crack2', 'hurt', 'bite1', 'bite2', 'bite3', 'pant', 'whine1', 'whine2', 'whine3');
      s.sound.preload('yap1', 'yap2', 'yap3', 'munch', 'shakesmall', 'heap', 'ignite', 'puff', 'cast1', 'cast2', 'touch1', 'touch2', 'touch3');
      s.sound.preload('ote', 'okawari', 'totte', 'hoero', 'buru', 'maware', 'utatte', 'osuwari', 'yoshi', 'iiko');
      await s.engine.gl.compileAsync(body.group, s.engine.camera, s.engine.scene).catch(() => {});
      await s.engine.gl.compileAsync(fx.group, s.engine.camera, s.engine.scene).catch(() => {});
    })());
  }

  /** A sound of a scene. Whoever skips the scene is spared all of them at once. */
  cue(name: string, o: PlayOptions) {
    if (this.s.director.rate < 2) this.s.sound.play(name, o);
  }

  /* ----------------------------------------------------------- beginning */

  /** Order in which the stones come up. */
  rising() {
    const { stones } = this.body!;
    return stones.map((_, i) => i).sort((a, b) => RISE.indexOf(stones[a].name) - RISE.indexOf(stones[b].name) || a - b);
  }

  /** `dream`: the small dog lies down on the plinth and is large again. */
  async start(dream = false) {
    const { s } = this;
    if (this.phase !== 'idle') return;
    this.phase = 'intro';
    this.dream = dream;
    this.asleep = false;
    this.tally = { t: 0, blows: 0 };
    const { x, z, heading, y } = s.player.footing;
    s.arena = { home: [x, z, heading, y], leave: () => this.leave() };
    s.input.release();
    s.persist();
    if (dream) s.sound.preload('dream', 'tonde', 'mate', 'rise', 'returned', 'release', 'sigh', 'touch1', 'touch2', 'touch3');
    else s.sound.preload('battle1', 'battle2', 'small', 'rise', 'returned', 'leap', 'release');
    // Everything about it is loud; so that it does not deafen, all of it is turned down together.
    s.sound.duck('sfx', 0.55, 0.3);
    await s.director.scene(async () => {
      await this.prepare();
      const body = this.body!;
      const fx = this.fx!;
      this.mercy = 0;
      this.known.clear();
      this.pup.show(false);
      s.companion = null;
      s.ui.ask(null);
      s.ui.label(null);
      s.ui.hint(null);
      s.ui.quiet(true);
      s.ui.skippable(true);
      fx.most = this.rules.flames;
      fx.walls.mesh.material.uniforms.uFoam.value = dream ? 0.16 : 1;
      if (dream) {
        const { Stars, nightfall } = await import('./dream');
        this.stars ??= new Stars(s);
        await nightfall(this);
        return this.ready();
      }
      const cues = new Set<number>();
      let t = 0;
      const once = (at: number, fn: () => void) => {
        if (t >= at && !cues.has(at)) {
          cues.add(at);
          fn();
        }
      };
      const shot = (ex: number, ey: number, ez: number, ax: number, ay: number, az: number, fov: number) => {
        this.view.eye.set(ex, ey, ez);
        this.view.at.set(ax, ay, az);
        this.view.fov = fov;
      };
      const order = this.rising();
      const { head } = this.islet;
      const sun = shared.uSunDir.value.clone();
      const jaws = v();
      await s.director.to(INTRO, (q) => {
        const step = q * INTRO - t;
        t = q * INTRO;
        s.engine.fade = clamp(t / 0.35) * clamp(abs(t - 3.05) / 0.12) * clamp(abs(t - 4.9) / 0.25) * clamp(abs(t - 10.6) / 0.1) * clamp(abs(t - 12) / 0.1);
        if (t < 3.05) {
          // The sleeper, face to face.
          const k = easeInOut(clamp(t / 3));
          shot(head.x + mix(0.62, 0.30, k), head.y + mix(0.06, -0.02, k), head.z - mix(1.65, 1.02, k), head.x, head.y - 0.03, head.z, 30);
          s.engine.shaft = 0.25;
          this.islet.stare = 0.7 + 4.5 * ramp(t, 0.9, 1.5) + 7 * ramp(t, 2.3, 3);
          this.islet.crack = 5 * ramp(t, 1.4, 2.9);
          once(0.8, () => this.cue('growl1', { gain: 0.9, echo: 0.6 }));
          once(2.35, () => this.cue('crack1', { gain: 0.55, echo: 0.9 }));
        } else if (t < 4.9) {
          // Nobody is to be seen, but somebody runs over the sea, and every step is larger than the last.
          const k = clamp((t - 3.14) / 1.5);
          const run = mix(ISLET.z + 3, BZ, clamp(k + 0.06) ** 1.7);
          shot(ISLET.x - 37, 2.1, ISLET.z + 13, mix(ISLET.x, BX, k), 2.6, run, mix(40, 46, k));
          this.stop = 0.62;
          s.engine.shaft = 0.3;
          once(3.06, () => {
            this.islet.away = true;
            this.islet.crack = 0;
            s.spray.burst({ x: ISLET.x, y: 1.1, z: ISLET.z + 0.7 }, { count: 240, out: 3.4, up: 3.2, wide: 0.5, size: 0.05, glow: 1, life: 1.1, weight: 0.5 });
            this.cue('ignite', { gain: 0.8, echo: 0.8 });
            this.cue('rush1', { gain: 0.5, rate: 1.25, echo: 0.8 });
          });
          for (let i = 0; i < STRIDES; i++) {
            const u = (i + 1) / STRIDES;
            once(3.14 + 1.5 * u ** 1.12, () => {
              const far = u ** 1.55;
              const side = (i % 2 ? 1 : -1) * mix(0.15, 1.1, u);
              const [x, z] = [mix(ISLET.x - 0.3, BX, far) + side, mix(ISLET.z + 3.4, BZ, far)];
              s.sea.ring(x, z, mix(0.35, 1.8, u));
              s.spray.burst({ x, y: 0.05, z }, { count: 70 + 150 * u, out: mix(1, 3.6, u), up: mix(3.6, 14, u), wide: mix(0.1, 1.2, u), size: mix(0.035, 0.085, u), life: mix(0.8, 1.9, u) });
              this.cue(`stomp${1 + (i % 3)}`, { gain: mix(0.16, 0.6, u), rate: mix(1.7, 0.8, u), echo: 0.8 });
              if (u > 0.6) s.rig.shake = max(s.rig.shake, 0.05 * u);
            });
          }
        } else if (t < 10.6) {
          // Stone after stone comes up out of the sea, in front of the sun.
          const k = easeInOut(clamp((t - 4.9) / 5.7));
          shot(ARENA.x + mix(9, 4.5, k), mix(0.8, 1.5, k), mix(103, 109, k), ARENA.x, mix(3, 4.6, k), BZ, 44);
          this.stop = 0.72;
          once(4.91, () => {
            s.stand(MX, MZ, 0, 0);
            this.settle(true);
            body.heading = PI / 2;
            body.sun = body.eyes = 0;
            body.fire = 0.25;
            body.group.visible = fx.group.visible = true;
            for (const [n, i] of order.entries()) {
              const st = body.stones[i];
              const a = n * 2.4;
              st.from.set(BX + sin(a) * (3 + n * 0.22), -3.2, BZ + cos(a) * (2.5 + n * 0.2));
              st.spun.setFromAxisAngle(v(sin(a * 3), cos(a), sin(a * 2)).normalize(), 2.4);
              st.join = -(n * 0.145) / 1.5;
            }
            this.cue('heap', { gain: 0.95, echo: 0.8 });
            this.cue('rise', { gain: 0.5, echo: 0.6 });
          });
          for (const [n, i] of order.entries()) {
            const st = body.stones[i];
            const before = st.join;
            st.join = max(before, (t - 5 - n * 0.145) / 1.5);
            if (before < 0.12 && st.join >= 0.12) {
              s.sea.ring(st.from.x, st.from.z, 0.9);
              s.spray.burst({ x: st.from.x, y: 0.05, z: st.from.z }, { count: 60, out: 1.6, up: 6.5, wide: 0.8, size: 0.05, life: 1.6 });
              s.rig.shake = max(s.rig.shake, 0.05);
            }
          }
        } else if (t < 12) {
          // It opens its eyes.
          const k = (t - 10.6) / 1.4;
          body.on('skull', 0, 0.35, 2, jaws);
          shot(jaws.x + mix(5.6, 4.9, k), jaws.y - 0.5, jaws.z - mix(5.4, 4.6, k), jaws.x - 0.3, jaws.y - 0.35, jaws.z, 34);
          s.engine.shaft = 0.01;
          this.stop = 0.8;
          for (const st of body.stones) st.join = 1;
          body.eyes = ramp(t, 10.85, 11.1) * 1.3;
          body.fire = mix(0.25, 1, ramp(t, 10.85, 11.5));
          once(10.85, () => {
            this.cue('ignite', { gain: 0.9, echo: 0.8 });
            this.cue('growl2', { gain: 0.8, echo: 0.6 });
          });
        } else if (t < 15.9) {
          // Through a long lens, stopped down until the sun is a disc: it lies exactly between the jaws.
          const gape = ramp(t, 12, 12.3);
          body.on('skull', 0, -1.42, 2.15, jaws);
          if (!cues.has(12)) this.lastAt.copy(jaws);
          once(12, () => {
            body.settle();
            this.lastAt.copy(body.on('skull', 0, -1.42, 2.15, jaws));
          });
          // The eye follows the head only while the mouth is wide open: when it shuts, it moves and not the picture.
          const calm = body.now.jaw > 0.85 ? 1 : 0;
          this.lastAt.lerp(jaws, calm * (1 - Math.exp(-step * 5)) * gape);
          this.view.at.copy(this.lastAt).add(p0.set(-1.3, 0.55, 0));
          this.view.eye.copy(this.lastAt).addScaledVector(sun, -25);
          this.view.fov = mix(19, 16.5, easeInOut(clamp((t - 12) / 3.9)));
          this.stop = 0.17;
          s.engine.shaft = 0.2;
          s.engine.bloom = 0.42;
          BITES.forEach((at, i) => {
            const bitten = clamp((t - at) / 0.13);
            if (bitten > 0) this.dark[1] = max(this.dark[1], i + bitten);
            once(at, () => {
              this.cue(`bite${i + 1}`, { gain: 1, echo: 0.9 });
              s.rig.shake = 0.10;
              s.spray.burst(this.lastAt, { count: 90, out: 3, up: 2.4, wide: 0.6, size: 0.05, glow: 1, life: 1.3, weight: 0.5 });
              if (i === 0) s.score.hunt(0);
            });
          });
          this.dark[0] = ease(clamp(this.dark[1] / 3));
          this.dark[2] = ramp(t, BITES[2], BITES[2] + 0.7);
          body.sun = clamp(this.dark[1] / 3) ** 2;
        } else {
          // Night again, and it sings.
          const k = easeInOut(clamp((t - 15.9) / 2.5));
          shot(MX + mix(2.4, 1.2, k), mix(1.2, 1.9, k), mix(105.5, 104.2, k), ARENA.x, mix(5.6, 5.2, k), BZ, 44);
          this.stop = 1;
          s.engine.bloom = 0.9;
          this.dark = [1, 3, 1];
          body.sun = 1;
          once(16.15, () => this.cue('howl1', { gain: 1, echo: 1 }));
          once(16.5, () => {
            s.ui.say(s.text.hunt.eaten, 2.6);
            s.rig.shake = 0.12;
          });
        }
        // Everything the visitor had given goes down with the sun.
        const lost = this.dark[0];
        for (let i = 1; i < 7; i++) s.given[i] = min(s.given[i], 1 - lost);
        if (lost > 0) shared.uChroma.value.set(0, 0, 0, 1 - lost);
        this.playing = t;
      });
      this.dark = [1, 3, 1];
      this.ready();
    });
    this.engage(0);
    const { touch, mouse, work } = s.text.hunt;
    s.ui.say('', 0);
    s.ui.label(dream ? s.text.dream.work : work);
    const finger = s.input.touch || matchMedia('(pointer: coarse)').matches;
    s.ui.hint(finger ? touch : mouse);
    setTimeout(() => this.phase === 'fight' && s.ui.hint(null), 9000);
  }
  /** The opening is over. */
  private ready() {
    const { s } = this;
    this.playing = -1;
    for (const st of this.body!.stones) st.join = 1;
    this.stop = 1;
    s.engine.shaft = 9;
    s.engine.bloom = 0.9;
    s.ui.quiet(false);
    s.ui.skippable(false);
  }
  /** What the beast does when nobody fights: after a defeat, and after the last knot. */
  private moves: ((dt: number) => void) | null = null;
  /** Second of the opening scene, for the pose of the beast; negative when none plays. */
  private playing = -1;

  /** Lay the floor, make it dark, put everyone in place. */
  settle(first: boolean) {
    const { s } = this;
    const body = this.body!;
    this.lift ??= s.ground.lay({ kind: 'disc', x: ARENA.x, z: ARENA.z, r0: 0, r1: ARENA.r + 3, y: 0, wet: true });
    s.player.wade = 1;
    s.stand(MX, MZ, 0, 0);
    body.x = BX;
    body.z = BZ;
    body.y = 0;
    body.vx = body.vz = body.turning = 0;
    body.pale = body.flash = 0;
    body.fire = body.eyes = 1;
    body.sun = this.dream ? 0 : 1;
    rest(body, 0);
    body.settle();
    this.sat = this.spark = 0;
    this.sunAt = null;
    if (!first) this.yaw = PI;
  }

  /** The fight itself, from the given knot on. */
  private engage(stage: number) {
    const { s } = this;
    if (!s.arena) return;
    const fight = new Fight(floor(random() * 1e9), [...s.text.hunt.bark].length, this.mercy, stage, this.rules);
    fight.heading = this.body!.heading;
    this.fight = fight;
    this.phase = 'fight';
    this.moves = null;
    this.wish = this.slow = 0;
    this.cool = 0.5;
    // Continue from wherever the eyes are now.
    this.yaw = atan2(this.view.eye.x - BX, this.view.eye.z - BZ);
    s.input.strike = () => (this.wish = 0.16);
    s.score.hunt(this.dream ? 3 : stage < 3 ? 1 : 2);
  }

  /* ------------------------------------------------------------- a frame */

  private update(real: number) {
    if (this.pup.shown) this.pup.update(real);
    const { s, body, fx } = this;
    if (!s.arena || !body || !fx || this.phase === 'idle') {
      if (this.through.points.visible) this.through.points.visible = false;
      return;
    }
    // The menu is open: nothing happens behind it.
    const still = !s.input.enabled;
    this.slow = max(0, this.slow - real);
    const dt = still ? 0 : real * (this.slow > 0 ? mix(1, 0.12, clamp(this.slow / 0.25)) : 1);
    this.night();
    const { player } = s;
    const f = this.phase === 'fight' ? this.fight : null;

    if (f) {
      const [px, pz] = pulled(f, player.x, player.z);
      player.x += px * dt;
      player.z += pz * dt;
      f.update(dt, player);
      if (f.act !== 'over' && f.flames > 0) this.tally.t += dt;
      for (const n of f.news.splice(0)) this.happen(n, f);
      this.act(f, dt);
      this.throwing(still ? 0 : real, f);
    } else if (this.phase === 'intro') this.prelude();
    else if (this.phase !== 'outro') this.moves?.(dt);
    // The circle is as far as the sea will carry.
    const [dx, dz] = [player.x - ARENA.x, player.z - ARENA.z];
    const d = hypot(dx, dz);
    if (d > ARENA.r - 0.5 && player.z > 90) {
      player.x = ARENA.x + (dx / d) * (ARENA.r - 0.5);
      player.z = ARENA.z + (dz / d) * (ARENA.r - 0.5);
    }
    body.update(dt);

    const lit = f ? f.flames : this.phase === 'won' || this.phase === 'outro' ? (this.fight?.flames ?? 0) : this.phase === 'intro' && this.dark[2] < 1 && !this.asleep ? 0 : fx.most;
    fx.flames.forEach((k, i) => {
      const want = i < lit ? (f && f.guard > 0.2 ? 0.55 + 0.45 * sin(s.time * 34) : 1) : 0;
      fx.flames[i] = k + (want - k) * (1 - Math.exp(-real * (k > 1 ? 3 : 7)));
    });
    if (f?.calm && f.calm.near >= 1) this.blaze(dt, f.calm);
    fx.ring += ((f ? 1 : 0) - fx.ring) * (1 - Math.exp(-real * 1.4));
    this.through.begin();
    fx.update(dt, real, s.time, f, player, (glow) => {
      if (body.group.visible) body.shine(glow);
      if (this.asleep) this.stars!.shine(glow, dt, body.belly);
      for (const q of this.sparks.splice(0)) glow.add(q, q.size, q.power, GLOW.star, q.x);
      if (this.sunAt) glow.add(this.sunAt.p, this.sunAt.size, this.sunAt.power, GLOW.sun);
      if (this.spark > 0 && this.spark < 1) {
        // From behind the eyes that look on, in a low arc, to the small mouth.
        const k = this.spark;
        p0.copy(this.view.eye).lerp(p1.copy(this.pup.body.mouth), mix(0.32, 1, k));
        p0.y += 0.30 * sin(PI * k) + 0.03 * sin(s.time * 5) * (1 - k);
        glow.add(p0, 0.34, 1.2 * clamp(k * 6), GLOW.light);
      }
      const g = this.fight;
      if (!g || (this.phase !== 'fight' && this.phase !== 'lost')) return;
      for (let i = g.stage; i < KNOTS; i++) {
        body.knot(i, p0);
        if (i > g.stage) glow.add(p0, 0.9, 0.35, GLOW.ember, i);
        else if (g.act !== 'reel') {
          const bare = g.open > 0;
          glow.add(p0, bare ? 3.9 : 2.3, bare ? 1.5 : 1, bare ? GLOW.bare : GLOW.knot, i);
          if (bare) this.through.add(p0, 3.4, 0.3, GLOW.bare, i);
        }
      }
    });
    this.through.end();
    this.through.points.visible = !!f;

    if (f && !f.open && this.breath) this.quietly();
    if (this.phase === 'fight' || this.phase === 'lost') this.watch(real);
    else if (this.phase === 'won') this.beside(real);
    s.rig.view = this.view;
    s.rig.cut();
    // Whoever throws while moving the mouse does not lose sight of it.
    s.rig.give = f ? 0.14 : 1;
  }

  /** The light of the world while the sun is eaten. */
  private night() {
    const { s } = this;
    const [e, bites, ring] = this.dark;
    if (this.asleep) {
      s.dawn(0);
      shared.uEclipse.value.set(0, 0, 0, 0);
      s.engine.exposure *= this.stop;
      s.ui.day(false);
      return;
    }
    s.dawn(1);
    if (e <= 0 && bites <= 0) {
      shared.uEclipse.value.set(0, 0, 0, 0);
      return;
    }
    shared.uDawn.value = mix(shared.uDawn.value, 0.2, e);
    shared.uSunMix.value.multiplyScalar(1 - e);
    // The disc is always a little larger here than it ought to be: it has come close.
    shared.uEclipse.value.set(e, clamp(max(e, bites)), bites, ring);
    s.engine.exposure = mix(0.74 * this.stop, 1.22, e);
    s.engine.contrast = mix(0.2, 0.4, e);
    s.ui.day(e < 0.5);
  }

  /** The beast in the opening scene. */
  private prelude() {
    const body = this.body!;
    const t = this.playing;
    const { time } = this.s;
    if (this.dream) {
      if (this.singing > 0) howl(body, time, 0, this.singing);
      else rest(body, time, 0.6);
      return;
    }
    if (t < 4.9) return;
    if (t < 12) {
      const p = rest(body, time, 0.6);
      p.neck += 0.1 * ramp(t, 9, 10.4);
      p.head = -0.1;
      return;
    }
    if (t < 15.9) {
      const p = rest(body, time, 0);
      const last = [...BITES].reverse().find((b) => t >= b - 0.11) ?? -9;
      const shut = clamp((t - last + 0.11) / 0.11) * (last === BITES[2] ? 1 : 1 - ramp(t, last + 0.16, last + 0.5));
      const wide = ramp(t, 11.7, 12.2);
      // The head comes down on it while the jaw comes up.
      p.jaw = mix(1.12 * wide, 0.02, shut);
      p.head = mix(0.20, -0.16, shut);
      p.surge = 0.35 * wide + 0.25 * shut;
      p.neck = 0.92;
      p.lift = 0.1 * (1 - shut);
      p.ears = -0.4 * wide * (1 - shut);
      body.quick = 22;
      return;
    }
    howl(body, time, 0, ramp(t, 15.95, 16.3) * (1 - ramp(t, 18, 18.4)));
  }

  /** Put the body where the rules of the fight have it. */
  private act(f: Fight, dt: number) {
    const b = this.body!;
    const { player, time } = this.s;
    [b.x, b.y, b.z, b.heading, b.turning] = [f.x, f.y, f.z, f.heading, f.turning];
    // In the air the legs do not run.
    [b.vx, b.vz] = f.y > 0 ? [0, 0] : [f.vx, f.vz];
    if (!dt) return;
    this.tired = f.open > 0 ? this.tired + dt : 0;
    follow(b, f, time, this.tired, this.knotSide, player);
  }
  private tired = 0;

  /* ------------------------------------------------------------ the light */

  private throwing(dt: number, f: Fight) {
    const { s } = this;
    this.wish -= dt;
    this.cool -= dt;
    if (!dt || this.cool > 0 || f.act === 'over' || !(this.wish > 0 || s.input.action || s.input.pressing)) return;
    this.wish = 0;
    this.cool = 0.34;
    s.lamp.press = 1;
    s.sound.play(`cast${any(2)}`, { gain: 0.30, rate: 0.95 + random() * 0.12, at: s.lamp.pos, reach: 9, echo: 0.5 });
    this.fx!.throw(s.lamp.pos, (out) => this.body!.knot(min(KNOTS - 1, f.stage), out), (at) => {
      this.lastAt.copy(at);
      if (this.fight === f && this.phase === 'fight') f.strike();
    });
  }

  /** The sea burns: sparks rise everywhere but in the circle. */
  private blaze(dt: number, calm: { x: number; z: number; r: number }) {
    const { player, spray } = this.s;
    for (let n = dt * (this.s.quality.mobile ? 50 : 130); n > random(); n--) {
      const [a, r] = [random() * PI * 2, calm.r + 0.4 + 15 * random() ** 1.6];
      const [x, z] = [calm.x + sin(a) * r, calm.z + cos(a) * r];
      if (hypot(x - ARENA.x, z - ARENA.z) > ARENA.r - 0.5 || hypot(x - player.x, z - player.z) < 0.6) continue;
      spray.burst({ x, y: 0.05, z }, { count: 2, out: 0.3, up: 2.4, wide: 0.25, size: 0.05, glow: 1, life: 0.9, weight: 0.15 });
    }
  }

  private happen(n: Happening, f: Fight) {
    const { s } = this;
    const body = this.body!;
    const fx = this.fx!;
    const { player, spray, sea, sound, rig } = s;
    const near = (x: number, z: number, reach: number) => 1 / (1 + (hypot(player.x - x, player.z - z) / reach) ** 2);
    switch (n.is) {
      case 'trick': {
        const [word, tip] = s.text.hunt.tricks[n.trick];
        s.ui.cry(word, this.known.has(n.trick) ? '' : tip);
        this.known.add(n.trick);
        sound.play(VOICE[n.trick], { gain: 0.85, bus: 'voice', echo: 1.3 });
        if (n.trick === 'shake') sound.play('shakeoff', { gain: 0.9, at: body.belly, reach: 24, when: sound.now + 0.12 });
        if (n.trick === 'spin') sound.play('whirl', { gain: 0.85, at: body.belly, reach: 24, when: sound.now + 0.55 });
        if (n.trick === 'fetch') sound.play('growl2', { gain: 0.6, rate: 1.15, at: body.mouth, reach: 20 });
        break;
      }
      case 'slam':
        sound.play(`slam${any(2)}`, { gain: 1, rate: 0.94 + random() * 0.1, at: { x: n.x, y: 0, z: n.z }, reach: 26, echo: 0.8 });
        // One of its paws, or all of it at once.
        if (n.side > 1) {
          sound.play('slam2', { gain: 1, rate: 0.72, at: { x: n.x, y: 0, z: n.z }, reach: 34, echo: 1 });
          spray.burst({ x: n.x, y: 0.05, z: n.z }, { count: s.quality.mobile ? 160 : 420, out: 8, up: 11, wide: 3, size: 0.07, life: 1.8 });
          rig.shake = max(rig.shake, 0.3);
        } else
        spray.burst({ x: n.x, y: 0.05, z: n.z }, { count: s.quality.mobile ? 130 : 260, out: 5.5, up: 8.5, wide: 1.4, size: 0.06, life: 1.5 });
        sea.ring(n.x, n.z, 1.6);
        rig.shake = max(rig.shake, 0.34 * near(n.x, n.z, 14));
        break;
      case 'bark':
        sound.play(`bark${1 + (n.mark.n % 3)}`, { gain: 1, rate: 0.96 + random() * 0.08, at: body.mouth, reach: 26, echo: 1 });
        fx.word(n.mark.n, body.mouth, n.mark, s.given[5] > 0.5, atan2(this.view.eye.x - n.mark.x, this.view.eye.z - n.mark.z));
        rig.shake = max(rig.shake, 0.06);
        break;
      case 'up':
        sound.play('rush1', { gain: 0.9, rate: 0.8, at: body.belly, reach: 26, echo: 0.9 });
        spray.burst({ x: f.x, y: 0.05, z: f.z }, { count: s.quality.mobile ? 90 : 220, out: 3, up: 9, wide: 2.2, size: 0.055, life: 1.5 });
        sea.ring(f.x, f.z, 1.6);
        break;
      case 'burn':
        sound.play('ignite', { gain: 0.9, rate: 0.9, at: { x: player.x, y: 0, z: player.z }, reach: 20, echo: 0.8 });
        break;
      case 'landed': {
        const { x, z, kind } = n.mark;
        if (kind === 'echo') {
          sound.play(`slam${any(2)}`, { gain: 0.6, rate: 1.2 + random() * 0.1, at: { x, y: 0, z }, reach: 22, echo: 0.9 });
          spray.burst({ x, y: 0.05, z }, { count: s.quality.mobile ? 60 : 130, out: 3, up: 7, wide: 1.4, size: 0.05, glow: 1, life: 1.1, weight: 0.7 });
          sea.ring(x, z, 1.2);
          rig.shake = max(rig.shake, 0.16 * near(x, z, 12));
          break;
        }
        if (kind === 'word') {
          sound.play(`block${any(2)}`, { gain: 0.9, rate: 0.95 + random() * 0.1, at: { x, y: 0, z }, reach: 18, echo: 0.8 });
          rig.shake = max(rig.shake, 0.14 * near(x, z, 8));
        } else sound.play(`hiss${any(3)}`, { gain: 0.35, rate: 0.9 + random() * 0.3, at: { x, y: 0, z }, reach: 8, echo: 0.6 });
        break;
      }
      case 'thrown':
        fx.scatter({ x: body.belly.x, y: body.belly.y, z: body.belly.z }, n.marks);
        spray.burst(body.belly, { count: 220, out: 9, up: 5, wide: 1.6, size: 0.045, life: 1.4 });
        break;
      case 'run':
        sound.play(`rush${any(2)}`, { gain: 1, at: { x: player.x, y: 1, z: player.z }, reach: 20, echo: 0.7 });
        break;
      case 'stop':
        spray.burst({ x: f.x, y: 0.1, z: f.z }, { count: 180, out: 3, up: 5, wide: 2.4, size: 0.055, life: 1.3, along: [sin(f.heading) * 6, 0, cos(f.heading) * 6] });
        sea.ring(f.x, f.z, 1.5);
        break;
      case 'song':
        sound.play(`howl${any(2)}`, { gain: 0.95, rate: 0.98 + 0.05 * n.n, at: body.mouth, reach: 34, echo: 1 });
        rig.shake = max(rig.shake, 0.1);
        break;
      case 'open':
        this.breath?.stop(0.2);
        this.breath = sound.play('pant', { gain: 0.9, rate: 0.72, at: body.mouth, reach: 24, echo: 0.6, loop: true });
        if (!this.dream && f.stage === 0 && f.left === f.strength) s.ui.how(s.text.hunt.tired);
        break;
      case 'hit':
        if (n.open) {
          body.flash = 1;
          sound.play(`touch${any(3)}`, { gain: 0.5, rate: 0.94 + random() * 0.12, at: this.lastAt, reach: 22, echo: 0.8 });
          spray.burst(this.lastAt, { count: 16, out: 4.5, up: 3, wide: 0.2, size: 0.07, glow: 1, life: 0.7, weight: 0.7 });
        } else {
          sound.play(`clink${any(3)}`, { gain: 0.22, rate: 0.7 + random() * 0.25, at: this.lastAt, reach: 18, echo: 0.8 });
          spray.burst(this.lastAt, { count: 5, out: 3, up: 2, wide: 0.1, size: 0.045, glow: 1, life: 0.4, weight: 0.9 });
        }
        break;
      case 'undone':
        this.undone(n.knot, f);
        break;
      case 'hurt': {
        this.tally.blows++;
        const d = hypot(player.x - n.x, player.z - n.z) || 1;
        const k = n.by === 'fetch' ? 9 : n.by === 'spin' ? 10 : n.by === 'stay' ? 3.5 : 6.5;
        player.throw(((player.x - n.x) / d) * k, ((player.z - n.z) / d) * k, 3.1);
        rig.shake = max(rig.shake, 0.3);
        sound.play('hurt', { gain: 0.9, echo: 0.5 });
        sound.play('puff', { gain: 0.6, echo: 0.4 });
        spray.burst({ x: player.x, y: player.y + 1.1, z: player.z }, { count: 70, out: 3.4, up: 2.6, wide: 0.5, size: 0.035, glow: 1, life: 0.9, weight: 0.5 });
        this.known.delete(n.by);
        s.ui.tell(`${n.flames} / ${f.rules.flames}`);
        break;
      }
      case 'out':
        void this.lose(f);
        break;
      case 'over':
        void this.win();
        break;
    }
  }

  private undone(knot: number, f: Fight) {
    const { s } = this;
    const body = this.body!;
    const at = body.knot(knot, v());
    this.knotSide = knot === 1 || knot === 3 ? -1 : 1;
    this.slow = s.settings.calm ? 0.2 : 0.5;
    body.flash = 2.2;
    s.rig.shake = max(s.rig.shake, 0.3);
    s.sound.play(`crack${any(2)}`, { gain: 0.95, at, reach: 30, echo: 0.9 });
    s.sound.play('returned', { gain: 0.34, bus: 'music', echo: 0.8, when: s.sound.now + 0.25 });
    if (knot < KNOTS - 1) s.sound.play(`whine${any(3)}`, { gain: 0.8, rate: 0.5, at: body.mouth, reach: 26, when: s.sound.now + 0.5 });
    s.spray.burst(at, { count: 260, out: 8, up: 6, wide: 0.6, size: 0.1, glow: 1, life: 1.7, weight: 0.45 });
    s.spray.burst(at, { count: 90, out: 5, up: 3, wide: 0.8, size: 0.05, life: 1.4 });
    this.fx!.clear();
    this.quietly();
    if (knot === 2 && !this.dream) s.score.hunt(2);
    s.ui.cry(null);
    if (f.flames <= f.rules.flames) {
      const i = f.flames - 1;
      this.fx!.flames[i] = max(this.fx!.flames[i], 2.4);
    }
    if (this.dream) {
      this.stars!.free(at, knot);
      if (knot < KNOTS - 1) s.ui.say(s.text.dream.star(KNOTS - 1 - knot), 2.6);
      return;
    }
    const k = HOLDS[knot];
    // Colour waits for the sun.
    if (k === 2) return;
    // Gone again before the next word is called.
    s.ui.say(s.text.works[k].returned, 2.6);
    void s.director.to(2.6, (t) => {
      if (s.arena) s.given[k] = max(s.given[k], ease(t));
    });
  }

  private quietly() {
    this.breath?.stop(0.25);
    this.breath = null;
  }

  private stomp(x: number, z: number, hind: boolean) {
    const { s } = this;
    if (!s.arena || this.playing >= 0) return;
    const fast = clamp(hypot(this.body!.vx, this.body!.vz) / 16);
    if (!hind || fast < 0.4) s.sound.play(`stomp${any(3)}`, { gain: mix(0.32, 0.5, fast), rate: 0.92 + random() * 0.16, at: { x, y: 0, z }, reach: 18, echo: 0.6 });
    s.spray.burst({ x, y: 0.03, z }, { count: 10 + 26 * fast, out: 1.6 + 2 * fast, up: 2 + 3 * fast, wide: 0.5, size: 0.04, life: 0.9 });
    if (++this.rings % 3 === 0) s.sea.ring(x, z, 0.75);
    s.rig.shake = max(s.rig.shake, (0.02 + 0.05 * fast) / (1 + (hypot(s.player.x - x, s.player.z - z) / 9) ** 2));
  }

  /* ------------------------------------------------------------ the eyes */

  /** Behind the visitor, with the beast in sight. */
  private watch(dt: number) {
    const { s } = this;
    const { player, engine } = s;
    const b = this.body!;
    const [dx, dz] = [player.x - b.x, player.z - b.z];
    const d = hypot(dx, dz) || 1;
    // The nearer the two are, the less one may be swung around by it.
    const most = mix(0.7, 3, clamp((d - 2) / 7));
    this.yaw += clamp(wrap(atan2(dx, dz) - this.yaw) * 3, -most, most) * dt;
    const tall = clamp(1.25 - engine.camera.aspect) / 0.75;
    const back = mix(10.6, 12.6, tall);
    const [ux, uz] = [sin(this.yaw), cos(this.yaw)];
    p0.set(player.x + ux * back, mix(4.3, 6.2, tall) + 0.25 * player.y, player.z + uz * back);
    // Look between the two of them, but never so far that the visitor leaves the picture.
    const ahead = min(d, 17) * 0.52;
    const side = clamp(-dx * uz + dz * ux, -5, 5) * 0.35;
    p1.set(player.x - ux * ahead + uz * side, mix(2.6, 3.3, clamp((14 - d) / 8)) + 0.2 * player.y, player.z - uz * ahead - ux * side);
    const k = 1 - Math.exp(-dt * 5.2);
    this.view.eye.lerp(p0, k);
    this.view.at.lerp(p1, k);
    this.view.fov = (this.view.fov ?? 46) + (mix(47, 53, clamp((11 - d) / 6)) - (this.view.fov ?? 46)) * (1 - Math.exp(-dt * 2));
  }

  /** After the fight: a little aside, both of them whole in the picture. */
  private beside(dt: number) {
    const { player } = this.s;
    const b = this.body!;
    const k = 1 - Math.exp(-dt * 1.3);
    const tall = clamp(1.25 - this.s.engine.camera.aspect) / 0.75;
    const a = atan2(player.x - b.x, player.z - b.z) + 0.42;
    const far = mix(19, 23, tall);
    p0.set(b.x + sin(a) * far, 2.3, b.z + cos(a) * far);
    p1.set(mix(b.x, player.x, 0.28), 4.1, mix(b.z, player.z, 0.28));
    this.view.eye.lerp(p0, k);
    this.view.at.lerp(p1, k);
    this.view.fov = (this.view.fov ?? 46) + (46 - (this.view.fov ?? 46)) * k;
  }

  /* -------------------------------------------------------------- defeat */

  private async lose(f: Fight) {
    const { s } = this;
    this.phase = 'lost';
    s.ui.label(null);
    s.ui.hint(null);
    this.quietly();
    s.input.strike = null;
    s.input.release();
    s.score.hunt(0);
    this.fx!.clear();
    s.ui.cry(null);
    const { hunt, dream } = s.text;
    s.ui.say(this.dream ? dream.lost : hunt.lost, 5);
    void s.director.scene(async () => {
      await s.director.to(1.4, (t) => {
        s.engine.fade = 1 - 0.6 * ease(t);
      });
    });
    // It does not press its advantage. It puts its head on one side, and waits.
    this.moves = (dt) => {
      const b = this.body!;
      b.vx = b.vz = 0;
      b.y = max(0, b.y - 16 * dt);
      const a = wrap(atan2(s.player.x - b.x, s.player.z - b.z) - b.heading);
      b.turning = clamp(a * 2, -1.2, 1.2);
      b.heading += b.turning * dt;
      const p = rest(b, s.time, 1);
      face(b, s.player.x, 1.2, s.player.z);
      p.headRoll = 0.4 * sin(s.time * 0.8);
      p.ears = 0.6;
      p.wag = 0.5 * sin(s.time * 7);
    };
    await s.director.wait(2.6);
    if (this.phase === 'lost') {
      s.ui.say(this.dream ? dream.waits : hunt.waits, 30);
      s.sound.play(`whine${any(3)}`, { gain: 0.7, rate: 0.55, at: this.body!.mouth, reach: 26 });
      s.ui.ask([[hunt.retry, () => void this.retry(f)], [this.dream ? dream.close : hunt.close, () => void this.giveUp()]]);
    }
  }

  private async retry(f: Fight) {
    const { s } = this;
    s.ui.say('', 0);
    await s.director.scene(async () => {
      await s.fade(0, 0.4);
      this.mercy++;
      this.settle(false);
      this.body!.heading = PI;
      this.body!.settle();
      this.view.eye.set(MX, 3.2, MZ - 9);
      this.view.at.set(MX, 3.4, BZ);
      this.engage(f.stage);
      void s.fade(1, 0.6);
    });
  }

  private async giveUp() {
    const { s } = this;
    s.ui.say('', 0);
    await s.director.scene(async () => {
      await s.fade(0, 0.6);
      this.home();
      await s.director.wait(0.3);
      await s.fade(1, 0.9);
    });
  }

  /** The morning as it was, and the visitor back on the islet. */
  home() {
    const { s } = this;
    const home = s.arena?.home;
    this.leave();
    if (home) s.stand(...home);
  }

  /** Break off at once: the world is whole again. */
  leave() {
    const { s } = this;
    if (!s.arena) return;
    this.phase = 'idle';
    this.fight = null;
    this.playing = -1;
    this.asleep = false;
    this.singing = 0;
    this.sparks = [];
    this.stars?.end();
    this.pup.held = null;
    this.pup.asleep = 0;
    this.quietly();
    s.input.strike = null;
    this.fx?.clear();
    this.lift?.();
    this.lift = null;
    if (this.body) this.body.group.visible = false;
    if (this.fx) this.fx.group.visible = false;
    this.dark = [0, 0, 0];
    this.stop = 1;
    s.engine.shaft = 9;
    s.engine.bloom = 0.9;
    this.night();
    s.player.wade = 0.62;
    for (let i = 1; i < 7; i++) s.given[i] = 1;
    shared.uChroma.value.set(0, 0, 0, 1);
    s.arena = null;
    s.rig.view = null;
    s.rig.shake = 0;
    s.rig.give = 1;
    s.ui.ask(null);
    s.ui.cry(null);
    s.ui.say('', 0);
    s.ui.label(null);
    s.ui.hint(null);
    s.ui.quiet(false);
    s.ui.skippable(false);
    s.ui.day(true);
    this.islet.away = false;
    this.islet.stare = 1;
    this.islet.crack = 0;
    s.score.day();
    s.sound.duck('sfx', 1);
    s.sound.forget('battle1', 'battle2', 'small', 'dream');
    if (s.save.pup) {
      this.pup.show(true);
      this.pup.join();
    }
    s.persist();
  }

  /* ----------------------------------------------------------------- end */

  private async win() {
    const { s } = this;
    const { hunt } = s.text;
    this.phase = 'won';
    s.input.strike = null;
    s.input.release();
    s.score.hunt(0);
    s.ui.label(null);
    s.ui.hint(null);
    // Six knots undone, and nothing left to hold it up but its hunger.
    let sits = 0;
    let since = 0;
    this.moves = (dt) => {
      const b = this.body!;
      since += dt;
      b.vx = b.vz = 0;
      const a = wrap(atan2(s.player.x - b.x, s.player.z - b.z) - b.heading);
      b.turning = since > 2 ? clamp(a * 2, -1, 1) : 0;
      b.heading += b.turning * dt;
      b.fire += (0.45 - b.fire) * (1 - Math.exp(-dt * 0.8));
      if (sits) {
        this.sat = min(1, this.sat + dt / 0.9);
        const p = sit(b, s.time, ease(this.sat));
        p.wag = 0.35 * sin(s.time * 8) * this.sat;
        p.jaw = 0.25 + 0.1 * sin(s.time * 5);
      } else if (since < 2.2) reel(b, s.time, since, 1);
      else {
        pant(b, s.time, since - 2.2);
        b.pose.roll = 0.05 * sin(s.time * 1.7);
      }
      face(b, s.player.x, 1.4, s.player.z, 0.7);
    };
    await s.director.wait(1.6);
    if (this.phase === 'won') this.breath = s.sound.play('pant', { gain: 0.7, rate: 0.62, at: this.body!.mouth, reach: 26, echo: 0.6, loop: true });
    await s.director.wait(1.8);
    await this.command(hunt.sit);
    if (this.phase === 'won') {
      s.sound.play('osuwari', { gain: 0.95, bus: 'voice', echo: 1.2 });
      s.ui.cry(hunt.sit);
      await s.director.wait(0.7);
      sits = 1;
      this.quietly();
      await s.director.wait(0.62);
      const b = this.body!;
      s.sound.play('slam1', { gain: 0.7, rate: 0.8, at: b.belly, reach: 26, echo: 0.8 });
      s.sea.ring(b.x, b.z, 1.8);
      s.spray.burst({ x: b.x, y: 0.05, z: b.z }, { count: 180, out: 4, up: 3.4, wide: 2.2, size: 0.05, life: 1.2 });
      s.rig.shake = max(s.rig.shake, 0.16);
      await s.director.wait(1.5);
      await this.command(hunt.good);
    }
    if (this.phase === 'won') await this.farewell();
  }

  /** Sits, and its tail goes. */
  sitting(joy: number) {
    const b = this.body!;
    const p = sit(b, this.s.time, 1);
    p.jaw = 0.1 + 0.25 * joy;
    p.wag = 0.5 * sin(this.s.time * 9) * joy;
    b.quick = 5;
  }

  /** Wait until the visitor says this word, or until everything is broken off. */
  private command(word: string) {
    const { s } = this;
    return new Promise<void>((done) => {
      if (this.phase !== 'won') return done();
      let said = false;
      s.ui.ask([[word, () => {
        said = true;
        done();
      }]]);
      const look = () => {
        if (said) return;
        if (this.phase !== 'won') done();
        else setTimeout(look, 250);
      };
      look();
    });
  }

  /** The sun goes home, the stones go home, and somebody small is left. */
  private async farewell() {
    const { s, pup } = this;
    const { hunt } = s.text;
    const body = this.body!;
    const { player } = s;
    this.phase = 'outro';
    this.moves = null;
    await s.director.scene(async () => {
      s.sound.play('yoshi', { gain: 0.95, bus: 'voice', echo: 1.2 });
      s.ui.cry(hunt.good);
      s.ui.quiet(true);
      s.ui.skippable(true);
      if (this.dream) return (await import('./dream')).daybreak(this, Math.round(this.tally.t * 10) / 10, this.tally.blows);
      const cues = new Set<number>();
      let t = 0;
      let sung = false;
      const once = (at: number, fn: () => void) => {
        if (t >= at && !cues.has(at)) {
          cues.add(at);
          fn();
        }
      };
      const from = { eye: this.view.eye.clone(), at: this.view.at.clone(), fov: this.view.fov ?? 46 };
      const sky = shared.uSunDir.value.clone();
      const start = v();
      const order = body.stones.map((_, i) => i).sort((a, b) => FALL.indexOf(body.stones[a].name) - FALL.indexOf(body.stones[b].name) || a - b);
      // North of it, so that the sun comes up behind; the visitor in the left third of the picture, whatever its shape.
      const wide = v(body.x + 3.5, 1.7, body.z - 25);
      const half = Math.tan((s.engine.camera.fov * PI) / 360) * s.engine.camera.aspect;
      const stand = v(body.x + 1.75 + 12.5 * min(0.38, half * 0.55), 0, body.z - 12.5);
      const small = v(body.x, 0, body.z - 3);
      await s.director.to(OUTRO, (q) => {
        t = q * OUTRO;
        // The camera: back to the wide view, then down to the small one.
        const k = easeInOut(clamp(t / 3));
        this.view.eye.lerpVectors(from.eye, wide, k);
        this.view.at.lerpVectors(from.at, p1.set(body.x, 5.2, body.z), k);
        this.view.fov = mix(from.fov, 44, k);
        once(1.6, () => {
          player.place(stand.x, stand.z, atan2(body.x - stand.x, body.z - stand.z), 0);
        });
        const down = easeInOut(clamp((t - 13.2) / 3.4));
        if (down > 0) {
          this.view.eye.lerp(p0.set(small.x + 0.75, 0.34, small.z - 2.7), down);
          this.view.at.lerp(p1.set(small.x + 0.22, mix(2.2, 0.38, down), small.z), down);
          this.view.fov = mix(44, 32, down);
        }

        // It opens its mouth, and lets the morning out.
        const p = sit(body, s.time, 1);
        const open = ramp(t, 0.9, 1.9) * (1 - ramp(t, 4.4, 5.4));
        p.neck += 0.3 * open;
        p.head = 0.55 * open;
        p.jaw = 0.1 + 1.0 * open;
        p.ears = -0.5 * open;
        p.wag = 0.5 * sin(s.time * 9) * clamp(1 - (t - 7) / 1.5);
        body.quick = 5;
        if (t < 9.6) body.eyes = 1 - 0.75 * ramp(t, 5, 7.5);
        if (t > 1.6 && t < 6.6) {
          once(1.61, () => {
            start.copy(body.belly);
            this.cue('leap', { gain: 0.5, echo: 0.9 });
          });
          // Out through the throat, and then to its place in the sky.
          const eye = this.view.eye;
          const sunward = p0.copy(eye).addScaledVector(sky, 260);
          const out = ease(clamp((t - 1.6) / 1.5));
          const p2 = v().lerpVectors(start, body.mouth, out);
          const fly = easeInOut(clamp((t - 2.9) / 3.5));
          p2.lerp(sunward, fly ** 2.6);
          p2.y += 9 * sin(PI * clamp(fly * 1.05)) * (1 - fly);
          const far = p2.distanceTo(eye);
          // It keeps the size it has in the sky.
          this.sunAt = { p: p2, size: mix(4.4, max(4.4, far * 0.218), clamp(fly * 1.2)), power: 1.15 * (1 - ramp(t, 6.1, 6.6)) };
        } else this.sunAt = null;
        body.sun = 1 - clamp((t - 1.55) / 0.2);
        const e = 1 - ramp(t, 5.2, 8.2);
        this.dark = [e, 3 * (1 - ramp(t, 5.4, 6.4)), e];
        // Looking into the morning, the lens closes until the sea is gold and not white.
        this.stop = mix(mix(1, 0.21, ramp(t, 4, 6.5)), 0.26, down);
        s.engine.shaft = 0.35;
        s.engine.bloom = mix(0.9, 0.55, ramp(t, 4, 6.5));
        once(5.7, () => {
          this.cue('release', { gain: 0.6, bus: 'music', echo: 0.5 });
          // Birds first; the music of the day waits for a smaller one.
          s.score.day(60);
          s.ui.say(s.text.works[2].returned, 4);
        });
        // Colour runs out over the sea from under it.
        const wave = clamp((t - 5.6) / 5);
        shared.uChroma.value.set(body.x, body.z, wave > 0 ? 20 + 620 * wave ** 2 : 0, wave >= 1 ? 1 : 0);
        s.given[2] = wave >= 1 ? 1 : clamp(wave * 2) * 0.99;

        // The stones have nothing to do any more.
        body.fire = min(body.fire, 0.5 * (1 - ramp(t, 6, 9)));
        body.pale = ramp(t, 7, 9.6);
        order.forEach((i, n) => {
          const st = body.stones[i];
          const at = 9.6 + n * 0.115;
          if (t < at || st.free) return;
          const a = random() * PI * 2;
          st.free = { v: v(sin(a) * 1.3, 0.6, cos(a) * 1.3), w: v(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(2.4) };
          setTimeout(() => {
            if (this.phase !== 'outro') return;
            s.sea.ring(st.p.x, st.p.z, 0.9);
            s.spray.burst({ x: st.p.x, y: 0.05, z: st.p.z }, { count: 46, out: 2, up: 4.6, wide: 0.6, size: 0.045, life: 1.2 });
            if (n % 3 === 0) this.cue(`block${any(2)}`, { gain: 0.42, rate: 0.85 + random() * 0.4, at: { x: st.p.x, y: 0, z: st.p.z }, reach: 22, echo: 0.8 });
          }, max(0, Math.sqrt(max(0.1, st.p.y) / 4.9) * 900 / s.director.rate));
        });
        if (t > 9.6) body.eyes = 0;
        if (t > 14.8) body.group.visible = false;

        // And somebody shakes the water off.
        once(12.6, () => {
          pup.place(body.x, body.z, PI - 0.25, 0);
          pup.damp = 60;
          pup.soaked = 1;
          pup.stay = true;
          pup.sitting = 0;
          pup.lead = { x: body.x, z: body.z, pace: 1 };
          pup.show(true);
          s.companion = null;
          if (s.director.rate < 2) {
            sung = true;
            s.score.little();
          }
        });
        once(15.2, () => pup.shake());
        once(16.9, () => {
          pup.lead = { x: small.x, z: small.z, pace: 1.9 };
        });
        once(18.6, () => s.director.rate < 2 && pup.yap(0.6));
        once(19.1, () => s.ui.say(hunt.hungry, 3.4));
        // One of the visitor's lights, and it is gone in two bites.
        this.spark = ramp(t, 19.4, 20.6);
        once(20.6, () => {
          this.cue('munch', { gain: 0.5, at: { x: pup.x, y: 0.4, z: pup.z }, reach: 9, echo: 0.4 });
          s.spray.burst({ x: pup.x, y: 0.34, z: pup.z - 0.3 }, { count: 26, out: 0.7, up: 0.9, size: 0.018, glow: 1, life: 0.7, weight: 0.5 });
        });
        once(21.9, () => {
          s.ui.say(hunt.shown, 4.2);
          this.cue('iiko', { gain: 0.8, bus: 'voice', echo: 0.9 });
        });
        s.engine.fade = 1 - ramp(t, OUTRO - 0.8, OUTRO - 0.05);
      });
      s.save.pup = (s.save.pup ?? 0) + 1;
      this.home();
      if (!sung) s.score.day(0);
      const { player: me } = s;
      pup.damp = 60;
      pup.place(me.x + sin(me.heading + 2.2) * 1.2, me.z + cos(me.heading + 2.2) * 1.2, me.heading, me.y);
      pup.show(true);
      pup.join();
      s.ui.quiet(false);
      s.ui.skippable(false);
      await s.director.wait(0.3);
      await s.fade(1, 1.2);
    });
  }
}

/** Order in which the stones come up, and in which they fall. */
const RISE = ['foot', 'paw', 'shank', 'fore', 'thigh', 'arm', 'hips', 'chest', 'plate', 'neck', 'tail', 'jaw', 'skull', 'ear'];
const FALL = ['tail', 'plate', 'ear', 'jaw', 'skull', 'neck', 'arm', 'chest', 'hips', 'thigh', 'fore', 'shank', 'paw', 'foot'];
/** Seconds of the opening at which the jaws close. */
const BITES = [12.95, 13.95, 14.95];
/** Steps from the islet to where it rises. */
const STRIDES = 11;
const [p0, p1] = [v(), v()];
