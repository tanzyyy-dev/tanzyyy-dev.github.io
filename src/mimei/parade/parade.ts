import { AdditiveBlending, CircleGeometry, DynamicDrawUsage, Euler, GLSL3, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, Quaternion, ShaderMaterial, Vector3, type Scene } from 'three';
import { clamp, ease, mix } from '../core/director';
import type { Under } from '../core/ground';
import type { View } from '../core/rig';
import { SAFE } from '../core/safe';
import { GLSL, uniforms } from '../core/shared';
import type { Playing } from '../core/sound';
import type { Driven } from '../beast/pup';
import type { Realm, Stage } from '../stage';
import type { Collider } from '../world/kit';
import { AXES, ISLAND, PLAZA, axisAngle } from '../world/plan';
import { APART, ENTER, HOURS, PAPERS, ROUND, SPEED, head, spot, where } from './line';
import { fold, small, type Float } from './papers';

const { sin, cos, PI, hypot, exp, atan2, floor, max, min, abs, random } = Math;
const any = (n: number) => 1 + floor(random() * n);
const SUN = PAPERS.length - 1;
const DOG = PAPERS.indexOf('dog');
const WHALE = PAPERS.indexOf('whale');
/** Colour thrown on the ground by each. */
const HUE: [number, number, number][] = [
  [1, 0.8, 0.5], [1, 0.55, 0.2], [1, 0.5, 0.75], [1, 0.62, 0.3], [1, 0.45, 0.25], [1, 0.85, 0.65], [0.5, 1, 0.5], [0.35, 0.6, 1], [0.9, 0.8, 0.7], [1, 0.5, 0.18],
];
const SCALE = [65, 69, 72, 74, 77, 81];

interface Little {
  /** Metres behind the first one; those on the sea have a place instead. */
  back: number;
  side: number;
  x: number;
  z: number;
  phase: number;
  /** Moment at which it was touched and flew off. */
  gone: number;
}

/**
 * Night comes back to the museum for one round: paper lanterns come in from the
 * sea, go round the plaza until they are a ring, and the last of them is the sun.
 */
export class Parade implements Realm {
  scene: Scene;
  outside = true;
  floors: Under[];
  colliders: Collider[];
  framing = { distance: 7.2, pitch: 0.06, rise: 1.9, fov: 48 };
  pace = 5;
  chase: { view: View; ear: Vector3; lamp: Vector3; leap(): void } | null = null;
  private floats: Float[] = [];
  private pools: Mesh[] = [];
  private littles: Little[] = [];
  private mesh!: InstancedMesh;
  private light!: InstancedBufferAttribute;
  private bodies: Extract<Collider, { kind: 'cyl' }>[];
  private playing: Playing | null = null;
  private from = 0;
  private t = 0;
  private morning = 0;
  private scope: ReturnType<Stage['sound']['scope']> = null;
  private level = 0;
  private shot = -1;
  private since = 0;
  private still = 0;
  private asked = '';
  private driven: Driven = { x: 0, y: 0, z: 0, heading: 0, speed: 0, turning: 0, air: false, rise: 0, dazed: 0 };
  private met = 0;
  private told = 0;

  constructor(private s: Stage) {
    this.scene = s.engine.scene;
    // Only the plaza, the bridge and the island: the works sleep meanwhile.
    this.floors = [
      { kind: 'disc', x: 0, z: 0, r0: PLAZA.r0 + 0.75, r1: PLAZA.r1 - 0.35, y: PLAZA.y },
      { kind: 'disc', x: 0, z: 0, r0: 0, r1: ISLAND.r - 0.35, y: ISLAND.y },
      { kind: 'box', x: 0, z: 8.6, hx: 0.85, hz: 5.3, c: 1, s: 0, y0: ISLAND.y, y1: ISLAND.y },
    ];
    this.bodies = PAPERS.map(() => ({ kind: 'cyl', x: 0, z: 999, r: 1.15, y0: 0, y1: 4 }));
    this.bodies[WHALE].r = 0;
    this.colliders = [...s.world.kit.colliders.filter((c) => hypot(c.x, c.z) < 36), ...this.bodies];
  }

  async prepare() {
    const { s } = this;
    const wait = () => new Promise((r) => setTimeout(r, 0));
    const coarse = s.quality.mobile;
    this.floats = await fold(coarse, wait);
    const disc = new CircleGeometry(1, 40).rotateX(-PI / 2);
    this.pools = this.floats.map((_, i) => {
      const m = new Mesh(disc, glimmer(HUE[i]));
      m.renderOrder = 3;
      m.frustumCulled = false;
      return m;
    });
    // Two rows beside the big ones, and many on the sea.
    const gap = coarse ? 2.5 : 1.75;
    for (let b = -3; b < APART * SUN - 3; b += gap) for (const side of [-1, 1]) this.littles.push({ back: b, side, x: 0, z: 0, phase: random() * 9, gone: -1 });
    for (let i = 0; i < (coarse ? 90 : 170); i++) {
      const a = i * 2.39996;
      const r = 38 + 46 * ((i * 0.618) % 1);
      // Not where the works stand and where the paths run.
      const off = abs(((a / (PI * 2)) * AXES + 7000.5) % 1 - 0.5) * 2;
      if (off < 0.42 && r > 28) continue;
      this.littles.push({ back: 0, side: 0, x: sin(a) * r, z: cos(a) * r, phase: random() * 9, gone: -1 });
    }
    const { geometry, material } = small();
    this.mesh = new InstancedMesh(geometry, material, this.littles.length);
    this.light = new InstancedBufferAttribute(new Float32Array(this.littles.length * 4), 4).setUsage(DynamicDrawUsage);
    geometry.setAttribute('aLight', this.light);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.show(false);
    this.scene.add(this.mesh, ...this.floats, ...this.pools);
    s.sound.preload('parade');
    s.sound.preloadInstrument('glass', 'bell');
    // Compiled out of sight, so that the night can begin without a stop.
    this.show(true);
    const ready = s.engine.gl.compileAsync(this.scene, s.engine.camera).catch(() => {});
    this.show(false);
    await ready;
  }
  private show(on: boolean) {
    for (const m of [this.mesh, ...this.floats, ...this.pools]) m.visible = on;
  }

  /* ----------------------------------------------------- coming and going */

  async enter() {
    const { s } = this;
    await s.director.scene(async () => {
      s.input.release();
      s.ui.say('', 0);
      s.ui.hint(null);
      s.score.songs();
      await s.fade(0, 1.4);
      const got = await Promise.race([s.sound.load('parade'), s.director.wait(9)]);
      s.cross(this);
      this.t = this.morning = this.level = 0;
      this.shot = -1;
      this.met = this.told = 0;
      this.still = 0;
      this.asked = '';
      for (const l of this.littles) l.gone = -1;
      s.dawn(0);
      s.ui.day(false);
      this.show(true);
      const a = axisAngle(3.5) - 0.06;
      s.stand(sin(a) * 24.6, cos(a) * 24.6, a + PI, PLAZA.y);
      s.companion?.come();
      this.from = s.sound.now + 0.2;
      this.playing = got ? s.sound.play('parade', { bus: 'music', echo: 0, gain: 0.75, when: this.from }) : null;
      this.scope = s.sound.scope();
      this.watch();
      await s.fade(1, 2.6);
    });
    if (s.realm === this) s.ui.label(s.text.parade.work);
  }

  left() {
    const { s } = this;
    // The last bars belong to the morning already.
    const seen = this.t >= HOURS.end;
    if (!seen) this.playing?.stop(2);
    this.playing = null;
    this.scope?.close();
    this.scope = null;
    this.chase = null;
    if (s.companion) s.companion.driven = null;
    s.input.strike = null;
    s.rig.view = null;
    s.rig.blendTime = 2.2;
    s.festive = null;
    s.stone.uniforms.uShow.value.set(0, 0, 0);
    s.ringLight = 0;
    this.show(false);
    s.dawn(1);
    s.ui.ask(null);
    s.ui.label(null);
    s.ui.hint(null);
    s.ui.day(true);
    s.score.day(seen ? 13 : 1.5);
    if (!s.score.needs('parade')) s.sound.forget('parade');
  }

  private async back() {
    const { s } = this;
    await s.director.scene(async () => {
      await s.fade(0, 0.8);
      s.arena?.leave();
      s.companion?.come();
      s.persist();
      await s.fade(1, 1);
    });
  }

  /* ------------------------------------------------------- how it is seen */

  /** Sit back and be shown everything. */
  private watch() {
    const { s } = this;
    this.since = 0;
    this.shot = -1;
    s.input.release();
    this.chase = { view: { eye: new Vector3(), at: new Vector3(), fov: 46 }, ear: new Vector3(), lamp: new Vector3(), leap: () => this.walk() };
    s.input.strike = () => this.walk();
    this.film();
  }
  /** Go down there. */
  private walk() {
    const { s } = this;
    if (!this.chase || this.since < 1 || s.director.playing || this.t > HOURS.middle) return;
    this.chase = null;
    s.input.strike = null;
    s.rig.view = null;
    s.rig.cut();
    s.ui.label(null);
    s.ui.hint(null);
    s.ui.say(s.text.parade.touch1, 6);
    this.still = -6;
  }

  private film() {
    const { s, chase, t } = this;
    if (!chase) return;
    const { view } = chase;
    let i = SHOTS.length - 1;
    while (i > 0 && SHOTS[i][0] > t) i--;
    const [from, fov, of] = SHOTS[i];
    const long = (SHOTS[i + 1]?.[0] ?? HOURS.end) - from;
    const calm = s.settings.calm;
    of(t, calm ? 0.5 : (t - from) / long, view, this.floats);
    view.fov = fov;
    if (i !== this.shot) {
      this.shot = i;
      s.rig.view = view;
      s.rig.cut();
    }
    chase.ear.copy(view.eye);
    const { player } = s;
    chase.lamp.set(player.x + 0.45, player.y + 1.9 + 0.04 * sin(t * 1.7), player.z + 0.2);
  }

  private offer(dt: number) {
    const { s } = this;
    const { player } = s;
    const free = s.walking && !s.director.playing && !this.chase && this.t < HOURS.middle;
    this.still = free && hypot(player.vx, player.vz) < 0.2 ? this.still + dt : min(this.still, 0);
    const key = free && this.still > 1.6 ? 'still' : '';
    if (key === this.asked) return;
    this.asked = key;
    const { parade } = s.text;
    if (!key) s.ui.ask(null);
    else s.ui.ask([[parade.watch, () => {
      this.asked = '';
      this.watch();
    }], [parade.back, () => {
      this.asked = '';
      void this.back();
    }]]);
  }

  /* -------------------------------------------------------- every frame */

  tread(what: 'step' | 'jump' | 'land', hard: number) {
    const { sound, player } = this.s;
    const at = { x: player.x, y: player.y, z: player.z };
    if (what === 'land') sound.play('land', { gain: 0.4 * hard, at, echo: 0.8 });
    else sound.play(`stone${any(8)}`, { gain: 0.3, rate: 0.94 + random() * 0.12, at, reach: 9, echo: 0.8 });
  }

  frame(dt: number) {
    const { s } = this;
    this.since += dt;
    // The music keeps the time; without sound the clock on the wall does.
    const now = s.sound.now - this.from;
    this.t = this.playing && s.sound.live && now < HOURS.end - 1 && abs(now - this.t) < 3 ? max(this.t, now) : this.t + dt;
    const { t } = this;
    if (this.scope) {
      const levels = this.scope.read();
      let sum = 0;
      for (let i = 2; i < 90; i++) sum += levels[i] / 255 / 88;
      this.level += (sum - this.level) * (1 - exp(-dt * 7));
    }
    if (this.chase) {
      if (hypot(s.input.move.x, s.input.move.y) > 0.3) this.walk();
      this.film();
      if (!this.told && !s.director.playing && t > 17) {
        this.told = 1;
        s.ui.label(null);
        s.ui.hint(s.text.parade.move);
      } else if (this.told === 1 && t > 25) {
        this.told = 2;
        s.ui.hint(null);
      }
      // Nobody misses how it ends.
    } else if (t > HOURS.middle && s.walking && !s.director.playing) {
      s.ui.ask(null);
      s.ui.say('', 0);
      this.watch();
    }
    this.offer(dt);
    this.carry(t);
    this.drift(t);
    this.follow(dt, t);
    this.sky(t);
    if (t > HOURS.end) this.over();
  }

  /** The morning has come by itself: the visitor is still where they were. */
  private over() {
    const { s } = this;
    const n = (s.save.parade ?? 0) + 1;
    s.arena?.leave();
    s.rig.blendTime = 4;
    s.save.parade = n;
    s.persist();
    s.ui.say(s.text.parade.over, 5.5);
  }

  /** The big ones: along the way, and in the end up into the morning. */
  private carry(t: number) {
    const { floats, pools, bodies } = this;
    const pulse = 0.86 + 0.5 * this.level;
    for (let i = 0; i < floats.length; i++) {
      const m = floats[i];
      const p = where(i, t);
      const r = hypot(p.x, p.z);
      // On the causeway they are held above the stone lanterns.
      const low = clamp((31 - r) / 7);
      let y = mix(2.15, p.y + 0.5, ease(low)) + 0.09 * sin(t * 1.15 + i * 1.9);
      let { x, z, heading } = p;
      let up = 0;
      let size = 1;
      if (i === WHALE) y += 2.6 - 0.4 * low + 0.5 * sin(t * 0.33);
      if (i === SUN) {
        const c = ease(clamp((t - HOURS.closed + 2) / (HOURS.middle - HOURS.closed - 1)));
        z = mix(z, 0, c);
        x = mix(x, 0, c);
        heading = mix(heading > 0 ? heading : heading + PI * 2, PI, c) + c * (t - HOURS.closed) * 0.25;
        const rise = clamp((t - HOURS.middle) / (HOURS.risen - HOURS.middle));
        up = rise * rise * 34;
        y = mix(y, 3.2, c) + up;
        size = 1 + 0.5 * c + 0.7 * rise;
      } else {
        const late = max(0, t - HOURS.middle - 3 - i * 0.55);
        up = 0.16 * late * late;
        y += up;
        heading += up * 0.02;
      }
      const fade = i === SUN ? 1 - 0.9 * clamp((t - HOURS.risen) / 3) : 1 - clamp((t - HOURS.middle - 11 - i * 0.4) / 8);
      m.position.set(x, y, z);
      m.scale.setScalar(size * (i === SUN ? 1 : max(0.01, ease(fade))));
      m.rotation.set(0.02 * sin(t * 0.9 + i), heading, 0.035 * sin(t * 1.15 + i * 1.9 + 1));
      m.visible = fade > 0.02;
      const u = m.material.uniforms;
      u.uPower.value = pulse * (0.35 + 0.65 * fade) * (i === SUN ? 1.15 + 1.6 * clamp((t - HOURS.closed) / 20) : 1) * clamp((t + 1) / 4);
      u.uPhase.value = t * (i === WHALE ? 1.25 : 2.1);
      const pool = pools[i];
      const g = i === SUN && r < 14 ? 0.03 : p.y;
      pool.position.set(x, g + 0.03, z);
      pool.scale.setScalar(4.4 + (i === WHALE ? 1.5 : 0));
      const power = u.uPower.value * exp(-up * 0.35) * low * (i === WHALE ? 0.4 : 1) * (i === SUN ? 1 - clamp((t - HOURS.closed - 1) / 3) : 1);
      (pool.material as ShaderMaterial).uniforms.uPower.value = power;
      pool.visible = power > 0.01;
      const body = bodies[i];
      body.x = x;
      body.z = up > 1.5 ? 999 : z;
    }
  }

  /** The small ones. Whoever comes close sets one free. */
  private drift(t: number) {
    const { s, mesh, light, littles } = this;
    const { player } = s;
    const first = head(t);
    const open = !this.chase && s.walking;
    littles.forEach((l, i) => {
      let [x, y, z, on] = [l.x, 0.16 + 0.05 * sin(t * 1.3 + l.phase * 4), l.z, 1];
      if (l.side) {
        const at = first - l.back;
        const p = spot(at, l.side * 2.15);
        [x, y, z] = [p.x, p.y + 1.5 + 0.1 * sin(t * 1.9 + l.phase * 3), p.z];
        on = clamp(at / 6);
      } else {
        // On the sea they are lit one after another, and go with the slow current.
        on = clamp((t - 6 - l.phase * 5) / 5);
        x += 1.6 * sin(t * 0.05 + l.phase);
        z += 1.6 * cos(t * 0.04 + l.phase * 2);
      }
      const free = HOURS.middle + 1 + l.phase * 0.75;
      if (l.side && l.gone < 0 && open && hypot(x - player.x, z - player.z) < 1.05 && t < free) {
        l.gone = t;
        this.met++;
        s.sound.note('glass', SCALE[this.met % SCALE.length], { gain: 0.2, at: { x, y, z }, echo: 0.9 });
        s.spray.burst({ x, y, z }, { count: 14, out: 0.6, up: 0.8, wide: 0.1, size: 0.022, glow: 1, weight: 0.1, life: 1.2 });
      }
      const flown = max(0, t - (l.gone >= 0 ? l.gone : free));
      if (flown > 0) {
        y += 0.9 * flown + 0.05 * flown * flown;
        x += sin(flown * 0.8 + l.phase) * 0.12 * flown;
        z += cos(flown * 0.7 + l.phase) * 0.12 * flown;
        on *= clamp((l.gone >= 0 ? 26 - flown : 14 - flown) / 5);
      }
      const k = max(0.001, min(1, on * 1.5));
      mesh.setMatrixAt(i, m4.compose(v1.set(x, y, z), q1.setFromEuler(e1.set(0.08 * sin(t * 1.7 + l.phase), l.phase, 0.08 * cos(t * 1.5 + l.phase))), v2.setScalar(k * (l.side ? 1 : 1.35))));
      const c = TONES[i % 7 === 3 ? 1 : i % 11 === 5 ? 2 : 0];
      light.setXYZW(i, c[0], c[1], c[2], on * (0.95 + 0.35 * this.level + 0.08 * sin(t * 5 + l.phase * 7)));
    });
    mesh.instanceMatrix.needsUpdate = light.needsUpdate = true;
  }

  /** The small dog has seen the large one, and goes after it. */
  private follow(dt: number, t: number) {
    const { s, driven: d } = this;
    const { companion } = s;
    if (!companion) return;
    const at = head(t) - DOG * APART - 3.1;
    const on = at > ENTER - 13 && t < HOURS.middle + 9;
    if (!on) {
      if (companion.driven) {
        companion.driven = null;
        companion.come();
      }
      return;
    }
    const p = spot(at, 0.25 * sin(t * 0.7));
    if (!companion.driven) {
      // It is there before anybody looks; from the other side of the plaza it could not run so fast.
      Object.assign(d, { x: p.x, y: p.y, z: p.z, heading: p.heading });
      companion.driven = d;
    }
    const v = t > HOURS.closed - 5 ? SPEED * clamp((HOURS.closed + 5 - t) / 10) : SPEED;
    Object.assign(d, { x: p.x, y: p.y, z: p.z, turning: 0, speed: v });
    d.heading += atan2(sin(p.heading - d.heading), cos(p.heading - d.heading)) * (1 - exp(-dt * 6));
  }

  /** The architecture answers, gate by gate; and in the end it is day. */
  private sky(t: number) {
    const { s } = this;
    const rise = clamp((t - HOURS.middle - 1) / (HOURS.end - HOURS.middle - 3));
    if (rise !== this.morning) {
      if (this.morning < 0.42 && rise >= 0.42) s.ui.day(true);
      this.morning = rise;
      s.dawn(rise);
    }
    const night = 1 - rise;
    const beat = 0.75 + 1.1 * this.level;
    s.festive ??= Array.from({ length: 16 }, () => new Vector3(1, 1, 1));
    const round = (head(t) - ENTER) / ROUND;
    for (let k = 0; k < 16; k++) s.festive[k].setScalar(1);
    s.festive[1].setScalar(1 + 2.5 * night * beat * clamp((t - 14) / 12));
    for (let k = 1; k < AXES; k++) {
      // Lit from the moment at which the moon goes by.
      const lit = ease(clamp((round - axisAngle(k) + 0.12) * 3)) * night;
      const c = HUE[k === 1 ? 1 : k === 2 ? 2 : k === 3 ? 3 : k === 4 ? 7 : k === 5 ? 5 : 6];
      const w = lit * (5 + 7 * beat);
      for (const q of [1 + k, 8 + k]) s.festive[q].set(1 + w * c[0], 1 + w * c[1], 1 + w * c[2]);
    }
    s.stone.uniforms.uShow.value.set(2.3 * night * clamp((t - 9) / 10), round, 0.62 + 0.75 * this.level);
    s.ringLight = night * (0.25 * clamp((t - 45) / 30) + 0.9 * ease(clamp((t - HOURS.closed + 4) / 12)));
  }
}

const TONES = [[1, 0.8, 0.52], [1, 0.45, 0.3], [0.62, 0.78, 1]];
const [m4, q1, e1, v1, v2] = [new Matrix4(), new Quaternion(), new Euler(), new Vector3(), new Vector3()];

/* ----------------------------------------------------------------- the film */

type Shot = [from: number, fov: number, of: (t: number, k: number, v: View, f: Float[]) => void];
const on = (v: Vector3, a: number, r: number, y: number) => v.set(sin(a) * r, y, cos(a) * r);
/** Beside number i, from inside the round, a little ahead of it. */
const beside = (i: number, ahead: number, r: number, y: number, look = 1.9): Shot[2] => (t, k, v) => {
  const p = where(i, t);
  const a = atan2(p.x, p.z);
  on(v.eye, a + ahead - k * 0.1, r, y);
  v.at.set(p.x, p.y + 0.5 + look, p.z);
};
const SHOTS: Shot[] = [
  // Out of the dark, through the great gate.
  [0, 44, (_t, k, v) => {
    v.eye.set(-1.6 + 0.8 * k, 2.3 + 0.5 * k, 15.4 - 1.2 * k);
    v.at.set(0.4, 3.9, 40);
  }],
  [18.5, 46, beside(0, 0.2, 12.2, 2.6)],
  [26.5, 48, beside(1, 0.16, 12.4, 2.1)],
  [34.5, 44, beside(2, 0.24, 12.8, 3.6, 1.2)],
  // All of it from above.
  [41.5, 46, (_t, k, v) => {
    on(v.eye, -2.2 + 0.35 * k, 43, 23);
    v.at.set(2, 2, 4);
  }],
  [48.5, 46, beside(3, 0.2, 12.4, 2.4)],
  [55.5, 46, beside(4, 0.12, 12.2, 2.7, 1.6)],
  [63.5, 46, beside(5, 0.26, 12.6, 2.5)],
  [71.5, 48, beside(6, 0.15, 12.4, 2.3)],
  [78.5, 52, beside(7, 0.3, 11.6, 1.8, 3.2)],
  // The large dog, and who goes behind it.
  [85.5, 46, (t, k, v) => {
    const p = where(DOG, t);
    const a = atan2(p.x, p.z);
    on(v.eye, a - 0.34 + 0.1 * k, 12.6, 2);
    const a1 = a - 0.08;
    v.at.set(sin(a1) * ROUND, 2.5, cos(a1) * ROUND);
  }],
  [93, 50, (_t, k, v) => {
    on(v.eye, 2.5 + 0.3 * k, 40, 17 - 3 * k);
    v.at.set(0, 3, 0);
  }],
  // The last one leaves the round.
  [99.5, 48, (_t, k, v, f) => {
    on(v.eye, PI + 0.5 - 0.25 * k, 11.4, 2.6);
    v.at.copy(f[SUN].position);
    v.at.y += 1.6;
  }],
  [107.5, 56, (_t, k, v, f) => {
    on(v.eye, PI + 0.06 - 0.12 * k, 24.4, 2.3 + 0.5 * k);
    v.at.set(0, mix(4.5, min(15, f[SUN].position.y + 2), 0.9), 0);
  }],
  [121, 52, (_t, k, v) => {
    on(v.eye, PI + 0.35 + 0.2 * k, 46, 15 + 4 * k);
    v.at.set(0, 11, 0);
  }],
];

/** Light on the paving under a lantern. */
function glimmer(hue: [number, number, number]) {
  return new ShaderMaterial({
    glslVersion: GLSL3, transparent: true, depthWrite: false, blending: AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: uniforms({ uHue: { value: hue }, uPower: { value: 0 } }),
    vertexShader: /* glsl */ `${SAFE}
      out vec2 vQ; out vec3 vWorld;
      void main() { vQ = position.xz; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      ${GLSL}
      uniform vec3 uHue; uniform float uPower;
      in vec2 vQ; in vec3 vWorld; out vec4 outColor;
      void main() {
        float d = length(vQ);
        float near = texture(uNoise, vWorld.xz * 0.42).b, wide = texture(uNoise, vWorld.xz * 0.09).b;
        /* It ends where the paving ends. */
        float r = length(vWorld.xz);
        float floorHere = smoothstep(12.9, 13.1, r) * (1.0 - smoothstep(27.8, 28.0, r));
        float k = pow(sat(1.0 - d), 2.2) * (0.6 + 0.8 * near) * (0.75 + 0.5 * wide) * floorHere;
        outColor = vec4(develop(uHue * uHue, vWorld) * k * uPower * 0.34 * (1.0 - fogAmount(vWorld, cameraPosition)), 1.0);
      }`,
  });
}
