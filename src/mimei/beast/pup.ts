import { BufferAttribute, DynamicDrawUsage, GLSL3, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Vector3 } from 'three';
import { clamp, mix } from '../core/director';
import { SAFE } from '../core/safe';
import { GLSL, shared, uniforms } from '../core/shared';
import type { Stage } from '../stage';
import { chase, face, howl, lie, paw, rest, shudder, sit, speak } from './acts';
import { Body } from './body';
import type { Trick } from './fight';
import { YOUNG } from './form';
import { looksOf } from './looks';

/** Of the giant's height; a miniature schnauzer's shoulder reaches a visitor's knee. */
export const SMALL = 0.078;
const { sin, cos, hypot, atan2, PI, max, min, abs } = Math;
const wrap = (a: number) => atan2(sin(a), cos(a));
const any = (n: number) => 1 + Math.floor(Math.random() * n);

/** The tricks it does when it is asked, in this order, and how long each takes. */
const TRICKS: [Trick, number][] = [['paw', 2.1], ['paws', 2.1], ['spin', 1.5], ['speak', 1.2], ['shake', 1.3], ['howl', 2.8]];

/* ------------------------------------------------------- wet paw prints */

const PRINTS = 96;

class Prints {
  mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private at = new InstancedBufferAttribute(new Float32Array(PRINTS * 4), 4).setUsage(DynamicDrawUsage);
  private info = new InstancedBufferAttribute(new Float32Array(PRINTS * 2).fill(-1e3), 2).setUsage(DynamicDrawUsage);
  private next = 0;

  constructor() {
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1]), 3));
    g.setIndex([0, 2, 1, 0, 3, 2]);
    g.setAttribute('aPrint', this.at);
    g.setAttribute('aInfo', this.info);
    g.instanceCount = PRINTS;
    this.mesh = new Mesh(g, new ShaderMaterial({
      glslVersion: GLSL3, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, uniforms: uniforms({}),
      vertexShader: /* glsl */ `${SAFE}
        uniform float uTime;
        in vec4 aPrint; in vec2 aInfo; /* moment, wetness */
        out vec2 vQ; out vec3 vWorld; out float vWet;
        void main() {
          float c = cos(aPrint.w), s = sin(aPrint.w);
          vec2 p = position.xz * 0.034;
          vWorld = aPrint.xyz + vec3(p.x * c + p.y * s, 0.012, -p.x * s + p.y * c);
          vQ = position.xz;
          vWet = aInfo.y * (1.0 - smoothstep(16.0, 40.0, uTime - aInfo.x));
          gl_Position = vWet > 0.01 ? projectionMatrix * viewMatrix * vec4(vWorld, 1.0) : vec4(0.0, 0.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        in vec2 vQ; in vec3 vWorld; in float vWet; out vec4 outColor;
        void main() {
          float d = length((vQ - vec2(0.0, -0.28)) / vec2(0.52, 0.42)) - 1.0;
          vec2 q = vec2(abs(vQ.x), vQ.y);
          d = min(d, length((q - vec2(0.22, 0.60)) / vec2(0.17, 0.25)) - 1.0);
          d = min(d, length((q - vec2(0.60, 0.26)) / vec2(0.16, 0.24)) - 1.0);
          float wet = (1.0 - smoothstep(-0.12, 0.12, d)) * vWet * (0.45 + 0.4 * texture(uNoise, vWorld.xz * 0.8).b);
          outColor = vec4(develop(atmosphere(vec3(0.0, 0.6, -0.8)) * 0.05, vWorld), wet * (1.0 - fogAmount(vWorld, cameraPosition)));
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
  }
  add(x: number, y: number, z: number, heading: number, wet: number) {
    const i = this.next;
    this.next = (i + 1) % PRINTS;
    this.at.setXYZW(i, x, y, z, heading);
    this.info.setXY(i, shared.uTime.value, wet);
    this.at.needsUpdate = this.info.needsUpdate = true;
  }
}

/** Somebody else decides where it runs. `rise` is its speed upwards in the air, `dazed` 1 after a bump. */
export interface Driven { x: number; y: number; z: number; heading: number; speed: number; turning: number; air: boolean; rise: number; dazed: number; /** How it holds itself meanwhile, if not simply on its way. */ pose?: ((b: Body, time: number) => void) | null }

/* --------------------------------------------------------------- the dog */

/**
 * What was left of the beast: a small dog. It goes where the visitor goes, sits
 * down when they stand still, and does a trick when asked.
 */
export class Pup {
  group = new Group();
  body = new Body(SMALL, YOUNG);
  x = 0;
  y = 0;
  z = 0;
  heading = 0;
  /** A place a scene sends it to, and what it does there; without one it follows the visitor. */
  lead: { x: number; z: number; pace: number } | null = null;
  /** 0 stands, 1 sits. */
  sitting = 0;
  /** Stays where it is, sitting. */
  stay = false;
  damp = 0;
  /** Wet through, until it shakes itself. */
  soaked = 0;
  shown = false;
  /** Carried along by something: it sits where it is put. */
  held: { x: number; y: number; z: number; heading: number } | null = null;
  driven: Driven | null = null;
  /** Somebody else than the visitor for whom it does its tricks and whom it looks at; it may do them while it is driven, too. */
  audience: { x: number; y: number; z: number } | null = null;
  /** While it is held: 1 lies there with its eyes shut. */
  asleep = 0;
  /** Let loose: who calls it is answered by somebody else. */
  loose: (() => void) | null = null;
  private speed = 0;
  private prints = new Prints();
  private trick: { name: Trick; t: number; long: number } | null = null;
  private turn = 0;
  private spun = 0;
  private idle = 0;
  private tilt = 0;
  private hop: { t: number; long: number; from: Vector3; to: Vector3 } | null = null;
  private crumbs: { x: number; y: number; z: number; floor: boolean }[] = [];
  private seen = new Vector3(NaN, 0, 0);
  private bark = 0;

  constructor(private s: Stage) {
    this.body.fire = this.body.eyes = this.body.sun = 0;
    this.body.onFoot = (x, z) => this.step(x, z);
    this.group.add(this.body.group, this.prints.mesh);
    this.group.visible = false;
  }

  async build(wait: () => Promise<unknown>) {
    await this.body.build(0.12, wait, looksOf(this.s.save.dog));
  }

  place(x: number, z: number, heading: number, y = 1) {
    this.x = x;
    this.z = z;
    this.heading = heading;
    this.y = this.s.ground.height(x, z, y, 2, 3)?.y ?? y;
    this.speed = 0;
    this.hop = null;
    this.crumbs = [];
    this.sync(0);
    this.body.settle();
  }
  show(on: boolean) {
    this.shown = this.group.visible = on;
    if (!on) shared.uPup.value.y = -99;
  }

  /** From now on it belongs to the visitor. */
  join() {
    this.lead = null;
    this.stay = false;
    this.s.companion = this;
    // The visitor may have gone through a lantern while it was still being made.
    this.s.engine.scene.add(this.group);
    this.crumbs = [];
  }

  /** A finger or a click on it. */
  touch(o: Vector3, d: Vector3) {
    if (!this.shown) return false;
    const p = at.set(this.x, this.y + 0.32, this.z).sub(o);
    const along = p.dot(d);
    if (along < 0 || p.addScaledVector(d, -along).length() > max(0.38, along * 0.03)) return false;
    this.call();
    return true;
  }
  call() {
    if (this.loose) this.loose();
    else this.ask();
  }
  /** Asked for a trick: it shows what the beast could do, one after another. */
  ask() {
    const { s } = this;
    if (!this.shown || this.trick || this.hop || this.lead) return;
    if (hypot(s.player.x - this.x, s.player.z - this.z) > 9) {
      this.yap();
      return;
    }
    const [name, long] = TRICKS[this.turn++ % TRICKS.length];
    this.trick = { name, t: -0.35, long };
    this.idle = 0;
    s.ui.cry(s.text.hunt.tricks[name][0]);
  }

  /** In the middle of a trick. */
  get busy() {
    return !!this.trick;
  }
  /** How loud it is just now. */
  get voice() {
    return this.bark;
  }
  private get who() {
    const { player } = this.s;
    return this.audience ?? { x: player.x, y: player.y + 1.4, z: player.z };
  }

  /** The middle of its head. */
  crown(out: Vector3) {
    return this.body.on('skull', 0, 0.15, 0.75, out);
  }

  /** Shakes itself from nose to tail. */
  shake() {
    this.trick = { name: 'shake', t: 0, long: 1.3 };
  }

  private get spot() {
    return { x: this.x, y: this.y + 0.3, z: this.z };
  }
  yap(gain = 0.5) {
    this.bark = 1;
    this.s.sound.play(`yap${any(3)}`, { gain, rate: 0.97 + Math.random() * 0.08, at: this.spot, reach: 6, echo: 0.6 });
  }

  private step(x: number, z: number) {
    if (!this.shown) return;
    const f = this.s.ground.height(x, z, this.y, 0.3, 0.4);
    const wet = !!f?.wet;
    if (wet) {
      this.damp = 60;
      if (Math.random() < 0.4) this.s.sea.ring(x, z, 0.09);
    } else if (this.damp > 0 && f && !this.s.realm?.soft) this.prints.add(x, f.y, z, this.heading, clamp(this.damp-- / 34));
    if (!wet && this.s.realm?.soft) {
      if (Math.random() < 0.4) this.s.sound.play(`grass${any(4)}`, { gain: 0.10, rate: 1.35 + Math.random() * 0.3, at: this.spot, reach: 5, echo: 0.2 });
    } else if (Math.random() < 0.55) this.s.sound.play(wet ? `water${any(5)}` : `stone${any(8)}`, { gain: wet ? 0.13 : 0.11, rate: wet ? 1.7 : 2.1 + Math.random() * 0.3, at: this.spot, reach: 5, echo: 0.6 });
  }

  update(dt: number) {
    if (!this.shown) return;
    const { s, body } = this;
    const time = s.time * 1.7;
    const { player } = s;
    this.remember();
    if (!this.held) body.shut = 0;
    const away = hypot(player.x - this.x, player.z - this.z);

    if (this.driven && !(this.trick && this.audience)) this.run(this.driven, time);
    else if (this.held) {
      Object.assign(this, this.held);
      this.speed = 0;
      this.sitting = 1;
      this.trick = this.hop = null;
      const p = this.asleep > 0.3 ? lie(body, time * 0.6, 1) : sit(body, time, 1);
      p.wag = 0.5 * sin(s.time * 9) * (1 - this.asleep);
      p.ears = -0.3;
      if (this.asleep > 0.3) {
        // The chin comes down on its paws, and the flanks go on rising and falling.
        const k = clamp((this.asleep - 0.3) / 0.7);
        p.neck -= 0.75 * k;
        p.head += 0.1 * k;
        p.jaw = 0.02;
        p.ears = -0.15 + 0.25 * max(0, sin(s.time * 0.9)) ** 12;
        body.quick = 3.2;
      }
      body.shut = clamp(this.asleep * 1.6 - 0.6);
      this.crumbs = [];
    } else if (player.afloat && this.sink(dt, time)) this.trick = this.hop = null;
    else if (this.trick) this.perform(dt, time);
    else if (this.hop) this.fly(dt);
    else {
      this.travel(dt, away);
      const p = this.sitting > 0.02 ? sit(body, time, this.sitting) : rest(body, time, 0.5);
      if (this.speed > 3.4) {
        p.neck = 0.7;
        p.ears = -0.6;
        p.jaw = 0.4;
      }
      p.wag = (0.35 + 0.4 * clamp(1 - away / 3)) * sin(s.time * (this.speed > 0.5 ? 13 : 9));
      if (away < 6 && this.speed < 1.2) {
        face(body, player.x, player.y + 1.45, player.z, 0.9);
        // Now and then it hears something interesting.
        this.idle += dt;
        const want = this.idle % 9 > 6.8 ? 0.42 * (Math.floor(this.idle / 9) % 2 ? 1 : -1) : 0;
        this.tilt += (want - this.tilt) * (1 - Math.exp(-dt * 7));
        p.headRoll = this.tilt;
        p.ears += abs(this.tilt);
      }
      if (this.bark > 0) {
        p.head += 0.45 * this.bark;
        p.jaw += 0.9 * this.bark;
        p.surge += 0.5 * this.bark;
      }
    }
    this.bark *= Math.exp(-dt * 6);
    this.sync(dt);
  }

  private run(d: Driven, time: number) {
    const { body } = this;
    [this.x, this.y, this.z, this.heading, this.speed] = [d.x, d.y, d.z, d.heading, d.air ? d.speed * 0.25 : d.speed];
    this.sitting = this.idle = 0;
    this.trick = this.hop = null;
    this.crumbs = [];
    body.turning = d.air ? 0 : d.turning;
    if (d.pose) {
      d.pose(body, time);
      return;
    }
    const p = rest(body, time, 0.5);
    if (d.speed > 3) Object.assign(p, { neck: 0.7, ears: -0.6, jaw: 0.4 });
    p.wag = 0.3 * sin(this.s.time * 13);
    if (this.audience) face(body, this.audience.x, this.audience.y, this.audience.z, 0.8);
    if (d.air) {
      p.pitch = clamp(d.rise * 0.075, -0.45, 0.5);
      p.ears = clamp(-d.rise * 0.16, -0.9, 0.7);
      // Stretched out: forepaws ahead, hind paws behind.
      const k = clamp(0.4 + d.rise * 0.1);
      body.feet.forEach((f, i) => Object.assign(f, { x: body.form.feet[i][0], y: i < 2 ? 1.5 + k : 1.3 - k, z: body.form.feet[i][1] + (i < 2 ? 1.5 : -1.5) * k, w: 1 }));
    }
    if (d.dazed > 0) {
      p.headRoll = 0.5 * sin(this.s.time * 22) * d.dazed;
      p.head -= 0.3 * d.dazed;
      p.ears = 0.6 * d.dazed;
    }
  }

  /** Under water it paddles down to the ground, at the visitor's side. */
  private sink(dt: number, time: number) {
    const { player, ground } = this.s;
    const g = ground.height(this.x, this.z, this.y, 1, 99);
    if (!g || this.y < g.y + 0.12) return false;
    this.y = max(g.y, this.y - dt * 1.5);
    this.sitting = 0;
    this.crumbs = [];
    const k = 1 - Math.exp(-dt * 0.8);
    this.x += (player.x + sin(player.heading + 2) * 1.5 - this.x) * k;
    this.z += (player.z + cos(player.heading + 2) * 1.5 - this.z) * k;
    this.heading += wrap(player.heading - this.heading) * k;
    this.speed = 1.1;
    const p = rest(this.body, time, 0.5);
    p.neck = 0.9;
    p.ears = -0.5;
    p.wag = 0.4 * sin(time * 3);
    return true;
  }

  private sync(dt: number) {
    const b = this.body;
    [b.x, b.y, b.z, b.heading] = [this.x, this.y, this.z, this.heading];
    shared.uPup.value.set(this.x, this.y, this.z, this.heading);
    const { camera, quality } = this.s.engine;
    const far = camera.position.distanceTo(at.set(this.x, this.y + 0.3, this.z));
    if (b.coat) b.coat.fluff = 1 - 0.85 * this.soaked;
    b.coat?.layers((0.55 * shared.uResolution.value.y) / (2 * far * Math.tan((camera.fov * PI) / 360)), quality.mobile ? 12 : 20);
    b.vx = sin(this.heading) * this.speed;
    b.vz = cos(this.heading) * this.speed;
    if (dt) b.update(dt);
  }

  /** Crumbs of the way the visitor took, for when the straight way is barred. */
  private remember() {
    const { player } = this.s;
    const jump = hypot(player.x - this.seen.x, player.z - this.seen.z);
    if (Number.isNaN(this.seen.x) || jump > 0.6) {
      if (jump > 7 && !this.lead) this.come();
      this.seen.set(player.x, player.y, player.z);
      const floor = !player.air && !player.sunk && !!this.s.ground.height(player.x, player.z, player.y);
      this.crumbs.push({ x: player.x, y: player.y, z: player.z, floor });
      if (this.crumbs.length > 160) this.crumbs.shift();
    }
  }
  /** The visitor was carried off by the plan, or has gone to another world: it is there already. */
  come() {
    const { player, ground } = this.s;
    for (const a of [2.4, -2.4, 2.9, -1.6, 1.6, 0.4, 0]) {
      const [x, z] = [player.x + sin(player.heading + a) * 1.3, player.z + cos(player.heading + a) * 1.3];
      const f = ground.height(x, z, player.y, 0.4, 0.6);
      if (!f) continue;
      this.place(x, z, player.heading, f.y);
      return;
    }
    const side = player.afloat ? 1.3 : 0;
    this.place(player.x + sin(player.heading + 2) * side, player.z + cos(player.heading + 2) * side, player.heading, player.y);
  }

  private travel(dt: number, away: number) {
    const { player } = this.s;
    const h = player.heading;
    let goal = this.lead ? { x: this.lead.x, z: this.lead.z } : null;
    let stop = 0.06;
    let most = this.lead?.pace ?? 9.6;
    const calm = player.speed < 0.3;
    if (!goal && !this.stay) {
      // At heel: a step behind and to the left.
      if (away < 3.2 || !this.crumbs.length) {
        this.crumbs = [];
        const side = [player.x + sin(h + 2.0) * 1.15, player.z + cos(h + 2.0) * 1.15];
        goal = { x: side[0], z: side[1] };
        stop = calm ? 0.5 : 0.12;
        if (away > 0.75 && away < 1.9 && calm) goal = null;
      } else {
        while (this.crumbs.length > 1 && (!this.crumbs[0].floor || hypot(this.crumbs[0].x - this.x, this.crumbs[0].z - this.z) < 0.7)) this.crumbs.shift();
        // Straight ahead if there is a floor all the way.
        goal = this.open(player.x, player.z) ? player : this.crumbs[0];
        most = clamp(player.speed * 1.12 + (away - 2.4) * 1.5, 1.2, 10.5);
      }
    }
    let want = 0;
    let turn = 0;
    if (goal) {
      const [dx, dz] = [goal.x - this.x, goal.z - this.z];
      const d = hypot(dx, dz);
      if (d > stop) {
        const a = wrap(atan2(dx, dz) - this.heading);
        want = min(most, (d - stop) * 2.6 + 0.35) * max(0.12, cos(a));
        turn = clamp(a * 8, -9, 9);
      }
    }
    if (want < 0.1 && this.speed < 0.3 && this.sitting < 0.5 && !this.lead && away < 5) {
      const a = wrap(atan2(player.x - this.x, player.z - this.z) - this.heading);
      if (abs(a) > 0.7) turn = clamp(a * 3, -3, 3);
    }
    const rests = want < 0.1 && this.speed < 0.25 && (this.stay || (calm && !this.lead && this.idle > 1.1));
    this.sitting = clamp(this.sitting + (rests ? dt * 2.4 : -dt * 4));
    if (this.sitting > 0.3) want = 0;
    if (want > 0.1) this.idle = 0;
    this.body.turning = turn;
    this.heading += turn * dt;
    this.speed += (want - this.speed) * (1 - Math.exp(-dt * 7));
    const step = this.speed * dt;
    if (step < 1e-5) return;
    for (const a of [0, 0.4, -0.4, 0.9, -0.9]) {
      const [nx, nz] = [this.x + sin(this.heading + a) * step, this.z + cos(this.heading + a) * step];
      const f = this.s.ground.height(nx, nz, this.y, 0.55, 1.3);
      if (!f) continue;
      const [rx, rz] = this.s.ground.resolve(nx, nz, f.y - 0.3, 0.15);
      const g = this.s.ground.height(rx, rz, this.y, 0.55, 1.3);
      if (!g) continue;
      this.x = rx;
      this.z = rz;
      this.y += (g.y - this.y) * (1 - Math.exp(-dt * 18));
      return;
    }
    // No floor ahead: take it in one leap, like the visitor did.
    this.speed = 0;
    const c = this.crumbs.find((q) => q.floor && hypot(q.x - this.x, q.z - this.z) > 0.9);
    if (c && !this.lead) {
      const d = hypot(c.x - this.x, c.z - this.z);
      if (d < 6) this.hop = { t: 0, long: 0.28 + d * 0.11, from: new Vector3(this.x, this.y, this.z), to: new Vector3(c.x, c.y, c.z) };
      else if (away > 14) this.come();
    }
  }
  /** Whether one could walk straight to this place. */
  private open(x: number, z: number) {
    const d = hypot(x - this.x, z - this.z);
    if (d > 14) return false;
    let { y } = this;
    for (let q = 0.4; q < d; q += 0.4) {
      const [px, pz] = [mix(this.x, x, q / d), mix(this.z, z, q / d)];
      const f = this.s.ground.height(px, pz, y, 0.55, 1.2);
      if (!f) return false;
      const [rx, rz] = this.s.ground.resolve(px, pz, f.y - 0.3, 0.15);
      if (hypot(rx - px, rz - pz) > 0.05) return false;
      ({ y } = f);
    }
    return true;
  }
  private fly(dt: number) {
    const h = this.hop!;
    h.t = min(1, h.t + dt / h.long);
    const p = rest(this.body, this.s.time);
    p.neck = 0.8;
    p.pitch = 0.5 - h.t;
    p.ears = -0.7;
    this.heading = atan2(h.to.x - h.from.x, h.to.z - h.from.z);
    this.x = mix(h.from.x, h.to.x, h.t);
    this.z = mix(h.from.z, h.to.z, h.t);
    this.y = mix(h.from.y, h.to.y, h.t) + 4 * 0.55 * h.t * (1 - h.t);
    this.sitting = 0;
    if (h.t >= 1) this.hop = null;
  }

  private perform(dt: number, time: number) {
    const q = this.trick!;
    const { body, s } = this;
    const { who } = this;
    const before = q.t;
    q.t += dt;
    this.speed *= Math.exp(-dt * 12);
    body.turning = 0;
    const { t } = q;
    const at0 = (m: number) => before < m && t >= m;
    if (q.name !== 'spin') {
      const a = wrap(atan2(who.x - this.x, who.z - this.z) - this.heading);
      const w = clamp(a * 7, -7, 7);
      this.heading += w * dt;
      body.turning = abs(a) > 0.1 ? w : 0;
    }
    this.sitting = max(0, this.sitting - dt * 5);
    if (q.name === 'paw' || q.name === 'paws') {
      const side = q.name === 'paw' ? 1 : 0;
      paw(body, time, clamp(t, 0, 0.55), side, 0.3, 99, 0, 5);
      const k = clamp(t / 0.25) * clamp((q.long - t) / 0.3);
      const p = sit(body, time, k);
      const f = body.feet[side];
      Object.assign(f, { x: side ? -1.1 : 1.1, y: 3.3 * k + 0.25 * sin(time * 3) * k, z: 3.6, w: k });
      p.wag = 0.7 * sin(s.time * 14);
      face(body, who.x, who.y, who.z, 0.9);
    } else if (q.name === 'spin') {
      if (at0(0)) this.spun = this.heading;
      const k = clamp(t / q.long);
      chase(body, time, max(0, t), q.long, 1);
      this.heading = this.spun + PI * 4 * k * k * (3 - 2 * k);
      body.turning = t > 0 ? 9 * sin(PI * k) : 0;
    } else if (q.name === 'speak') {
      speak(body, t, max(0, t), [0.12, 0.62]);
      if (at0(0.12)) this.yap(0.6);
    } else if (q.name === 'shake') {
      shudder(body, time * 1.25, max(0, t), q.long);
      if (t > 0.1) this.soaked *= Math.exp(-dt * 4.5);
      if (at0(0.05)) {
        s.sound.play('shakesmall', { gain: 0.45, at: this.spot, reach: 5, echo: 0.4 });
        if (this.damp > 0) s.spray.burst({ x: this.x, y: this.y + 0.3, z: this.z }, { count: this.soaked > 0.5 ? 110 : 46, out: 1.5, up: 1.1, wide: 0.1, size: 0.012, life: 0.7 });
      }
    } else {
      const k = clamp(t / 0.4) * clamp((q.long - t) / 0.4);
      howl(body, time, k, clamp((t - 0.4) / 0.3) * clamp((q.long - 0.3 - t) / 0.3));
      if (at0(0.45)) s.sound.play(`whine${any(3)}`, { gain: 0.5, rate: 0.9, at: this.spot, reach: 6, echo: 0.9 });
    }
    if (t > q.long) {
      this.trick = null;
      this.idle = 0;
    }
  }
}
const at = new Vector3();
