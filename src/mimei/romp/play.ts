import { clamp } from '../core/director';
import { ARCH, LAND, LOGS, POND, ROUND, SAND, SHADE, SLAB, SOFT, slab, under, wet } from './place';

/**
 * What a dog does when nobody asks anything of it. Nothing is drawn here: an act
 * is a small story, told step by step, that moves the dog and says how it holds
 * itself.
 */
const { sin, cos, atan2, hypot, PI, abs, exp, max, min } = Math;
const wrap = (a: number) => atan2(sin(a), cos(a));
const GRAVITY = 9;

export type Act = 'greet' | 'zoom' | 'tail' | 'flies' | 'splash' | 'dig' | 'roll' | 'sniff' | 'rest' | 'visit' | 'fetch' | 'called' | 'near';
/** How it holds itself; `go` leaves everything to the legs. */
export type Hold = 'go' | 'bow' | 'skid' | 'sniff' | 'crouch' | 'dig' | 'roll' | 'lie' | 'sit' | 'shake' | 'tail' | 'pant';
/** What can be heard or seen of it. */
export type News = 'yap' | 'leap' | 'land' | 'snap' | 'scratch' | 'star' | 'shake' | 'flop' | 'nose' | 'catch' | 'drop' | 'here';
interface Spot { x: number; z: number }
export interface Fly { x: number; y: number; z: number; vx: number; vy: number; vz: number; to: { x: number; y: number; z: number }; t: number; phase: number }
export interface Ball { x: number; y: number; z: number; vx: number; vy: number; vz: number; held: boolean; age: number; /** Goes out: 1 is gone. */ out: number }

/** The first round, so that whoever stays for a few minutes has seen everything; afterwards as it likes. */
const FIRST: Act[] = ['zoom', 'flies', 'roll', 'splash', 'visit', 'dig', 'sniff', 'tail', 'rest'];
const LIVELY: Act[] = ['zoom', 'flies', 'splash', 'dig', 'tail'];
const QUIET: Act[] = ['sniff', 'roll', 'visit', 'rest'];

export class Play {
  x = 0;
  y = 0;
  z = 0;
  heading = 0;
  speed = 0;
  turning = 0;
  air = false;
  rise = 0;
  act: Act = 'greet';
  hold: Hold = 'go';
  /** Seconds in this posture, and how long it will last. */
  t = 0;
  long = 1;
  /** What it looks at. */
  look: { x: number; y: number; z: number } | null = null;
  /** 1 has its eyes shut. */
  drowsy = 0;
  visitor: Spot & { heading?: number } = { x: 0, z: 0 };
  flies: Fly[] = [];
  ball: Ball | null = null;
  /** How often each act has been told to its end. */
  done: Partial<Record<Act, number>> = {};
  private dt = 0;
  private story: Generator<void, void, void>;
  private queue: Act[] = [...FIRST];
  private wished = false;
  private stuck = 0;

  constructor(at: Spot & { heading: number }, private rnd: () => number = Math.random, private news: (what: News) => void = () => {}) {
    Object.assign(this, { x: at.x, z: at.z, heading: at.heading, y: under(at.x, at.z) });
    for (let i = 0; i < 7; i++) {
      const p = this.somewhere();
      this.flies.push({ ...p, vx: 0, vy: 0, vz: 0, to: this.somewhere(), t: rnd() * 3, phase: rnd() * 9 });
    }
    this.story = this.tell('greet');
  }

  /* ------------------------------------------------------- what others do */

  /** Called by its name: it drops everything and comes. */
  call() {
    if (this.act === 'called') return;
    this.wished = true;
  }
  /** Come and sit right in front of whoever kneels there, until it is let go. */
  attend(at: Spot, heading: number) {
    this.seat = { ...at, heading };
    if (this.ball) this.ball.out = max(this.ball.out, 1e-3);
    this.story = this.tell('near');
  }
  dismiss() {
    this.seat = null;
  }
  private seat: (Spot & { heading: number }) | null = null;
  /** It has sat down where it was asked to. */
  seated = false;
  /** Throw the ball of light from one place to another. */
  toss(from: { x: number; y: number; z: number }, to: Spot) {
    const r = hypot(to.x, to.z);
    const k = min(1, (LAND.r - 2.4) / max(r, 1e-3));
    let [x, z] = [to.x * k, to.z * k];
    const far = hypot(x - from.x, z - from.z);
    const most = 13;
    if (far > most) [x, z] = [from.x + ((x - from.x) * most) / far, from.z + ((z - from.z) * most) / far];
    const t = 0.55 + 0.055 * min(far, most);
    this.ball = { ...from, vx: (x - from.x) / t, vy: (under(x, z) - from.y + 0.5 * GRAVITY * t * t) / t, vz: (z - from.z) / t, held: false, age: 0, out: 0 };
    if (this.act !== 'fetch') this.story = this.tell('fetch');
  }

  step(dt: number) {
    this.dt = dt;
    this.t += dt;
    for (const f of this.flies) this.flutter(f);
    this.bowl();
    if (this.wished && !this.air) {
      this.wished = false;
      if (this.ball) this.ball.out = max(this.ball.out, 1e-3);
      this.story = this.tell('called');
    }
    this.turning = 0;
    const was = this.speed;
    this.moved = false;
    if (this.story.next().done) {
      this.done[this.act] = (this.done[this.act] ?? 0) + 1;
      this.story = this.tell(this.choose());
    }
    // Nobody has moved it on: it comes to a stop by itself.
    if (!this.moved) {
      this.speed = was * exp(-dt * 6);
      this.advance();
    }
  }
  private moved = false;

  private choose(): Act {
    if (!this.queue.length) {
      const mixed = (all: Act[]) => all.map((a) => [this.rnd(), a] as const).sort((a, b) => a[0] - b[0]).map(([, a]) => a);
      const [a, b] = [mixed(LIVELY), mixed(QUIET)];
      // Never the same twice in a row, and a rest only after having run.
      if (b[0] === 'rest') b.push(b.shift()!);
      while (a.length || b.length) this.queue.push(...a.splice(0, 1), ...b.splice(0, 1));
      if (this.queue[0] === this.act) this.queue.push(this.queue.shift()!);
    }
    return this.queue.shift()!;
  }

  /* --------------------------------------------------------- the stories */

  private stories: Record<Act, () => Generator<void, void, void>> = {
    greet: () => this.greet(),
    zoom: () => this.zoom(),
    tail: () => this.tail(),
    flies: () => this.hunt(),
    splash: () => this.splash(),
    dig: () => this.dig(),
    roll: () => this.roll(),
    sniff: () => this.sniff(),
    rest: () => this.rest(),
    visit: () => this.visit(),
    fetch: () => this.fetch(),
    called: () => this.called(),
    near: () => this.near(),
  };

  private *tell(act: Act): Generator<void, void, void> {
    this.act = act;
    this.look = null;
    this.drowsy = 0;
    this.take('go');
    while (this.air) {
      this.advance();
      this.moved = true;
      yield;
    }
    yield* this.stories[act]();
    this.look = null;
    this.drowsy = 0;
    this.take('go');
  }

  private *greet() {
    yield* this.turn(() => this.visitor);
    this.look = this.eyes();
    yield* this.stay('bow', 1.5, (t, was) => {
      if (was < 0.55 && t >= 0.55) this.news('yap');
    });
  }

  /** Flat out, round and round, for no reason at all. */
  private *zoom() {
    const { rnd } = this;
    const way = rnd() < 0.5 ? 1 : -1;
    let a = atan2(this.x, this.z);
    const n = 5 + Math.floor(rnd() * 3);
    const gate = Math.floor(rnd() * 3) + 1;
    for (let i = 0; i < n; i++) {
      if (i === gate) {
        // Through between the pillars.
        const side = (this.x - ARCH.x) * sin(ARCH.a) + (this.z - ARCH.z) * cos(ARCH.a) > 0 ? 1 : -1;
        for (const k of [2.6 * side, -2.6 * side]) yield* this.to(() => ({ x: ARCH.x + sin(ARCH.a) * k, z: ARCH.z + cos(ARCH.a) * k }), 7.4, 0.9);
        a = atan2(this.x, this.z);
        continue;
      }
      a += way * (0.95 + rnd() * 0.8);
      const r = 6.5 + rnd() * 5;
      const g = { x: sin(a) * r, z: cos(a) * r };
      yield* this.to(() => g, 8.4, 1.4);
    }
    yield* this.stay('skid', 0.75);
    this.look = this.eyes();
    yield* this.stay(rnd() < 0.5 ? 'pant' : 'bow', 1.6);
  }

  /** Something is following it, and it is its own tail. */
  private *tail() {
    const { rnd } = this;
    const spot = SOFT[Math.floor(rnd() * SOFT.length)];
    yield* this.to(() => spot, 3.6, 0.8);
    for (const way of rnd() < 0.5 ? [1, -1] : [-1, 1]) {
      const [from, turns] = [this.heading, way * PI * 2 * (2 + Math.floor(rnd() * 2))];
      yield* this.stay('tail', abs(turns) / 7.6, (t) => {
        const k = clamp(t / this.long);
        const to = from + turns * k * k * (3 - 2 * k);
        this.turning = clamp((to - this.heading) / max(this.dt, 1e-3), -12, 12);
        this.heading = to;
      }, way);
      this.look = this.eyes();
      yield* this.stay('sit', 1.1);
      this.look = null;
    }
  }
  /** Which way it goes round. */
  way = 1;

  private *pounce(f: Fly) {
    yield* this.to(() => f, 3.8, 1.15, 7);
    this.look = f;
    yield* this.stay('crouch', 0.75, () => this.toward(f, 3));
    const d = hypot(f.x - this.x, f.z - this.z);
    if (d > 2.4) return;
    this.take('go');
    this.leap(2.6 + 1.3 * clamp(f.y - this.y - 0.4), min(2.4, d * 1.9));
    let snapped = false;
    while (this.air) {
      this.advance();
      this.moved = true;
      if (!snapped && this.rise < 0.4) {
        snapped = true;
        this.news('snap');
        // It is always a little quicker.
        const a = this.heading + (this.rnd() - 0.5) * 2;
        Object.assign(f, { vx: sin(a) * 2.6, vz: cos(a) * 2.6, vy: 2.2, t: 3, to: { x: f.x + sin(a) * 3, y: under(f.x, f.z) + 1.9, z: f.z + cos(a) * 3 } });
      }
      yield;
    }
  }
  private *hunt() {
    for (let i = 0; i < 3; i++) {
      const f = this.flies.reduce((a, b) => (hypot(a.x - this.x, a.z - this.z) + (wet(a.x, a.z) ? 9 : 0) < hypot(b.x - this.x, b.z - this.z) + (wet(b.x, b.z) ? 9 : 0) ? a : b));
      yield* this.pounce(f);
      this.look = f;
      yield* this.stay('go', 0.5);
    }
    // It sits down and looks after it, as if nothing had been the matter.
    yield* this.stay('sit', 2.6);
  }

  private *splash() {
    const from = atan2(this.x - POND.x, this.z - POND.z);
    const way = this.rnd() < 0.5 ? 1 : -1;
    for (let i = 0; i < 7; i++) {
      const a = from + way * i * 1.15;
      yield* this.to(() => ({ x: POND.x + sin(a) * 1.9, z: POND.z + cos(a) * 1.9 }), i ? 4.6 : 7.5, 0.8, 5);
    }
    yield* this.stay('bow', 0.9);
    this.leap(2.4, 1.2);
    yield* this.fly();
    // Out again, and as near to the visitor as it can get before it shakes itself.
    yield* this.to(() => this.beside(1.7), 5.2, 0.4);
    this.news('shake');
    yield* this.stay('shake', 1.5);
  }

  private *dig() {
    const spot = SAND.reduce((a, b) => (hypot(a.x - this.x, a.z - this.z) < hypot(b.x - this.x, b.z - this.z) ? a : b));
    yield* this.to(() => spot, 4.4, 0.4);
    yield* this.stay('sniff', 1.1, (t, was) => {
      if (was < 0.2 && t >= 0.2) this.news('nose');
    });
    for (const long of [2.6, 1.9]) {
      let next = 0.25;
      yield* this.stay('dig', long, (t) => {
        if (t < next || t > long - 0.2) return;
        next += 0.23;
        this.news('scratch');
      });
      yield* this.stay('sniff', 0.7);
    }
    // There was a light down there.
    this.news('star');
    this.look = { x: this.x + sin(this.heading) * 0.5, y: this.y + 2.4, z: this.z + cos(this.heading) * 0.5 };
    yield* this.stay('sit', 2.4, (t, was) => {
      if (was < 0.9 && t >= 0.9) this.news('yap');
    });
  }

  /** On its back, with all four feet in the air. */
  private *roll() {
    const spot = SOFT.reduce((a, b) => (hypot(a.x - this.x, a.z - this.z) < hypot(b.x - this.x, b.z - this.z) ? a : b));
    yield* this.to(() => spot, 3.2, 0.5);
    yield* this.stay('sniff', 0.9);
    this.news('flop');
    yield* this.stay('roll', 4.6, (t, was) => {
      if (Math.floor(t / 1.2) !== Math.floor(was / 1.2) && t < 4) this.news('flop');
    }, this.rnd() < 0.5 ? 1 : -1);
    this.news('shake');
    yield* this.stay('shake', 1.2);
  }

  /** Somebody else has been here. */
  private *sniff() {
    let a = this.heading;
    for (let i = 0; i < 4; i++) {
      a += (this.rnd() - 0.5) * 1.9;
      const out = hypot(this.x, this.z) > 9 ? atan2(-this.x, -this.z) : a;
      const g = { x: this.x + sin(out) * 1.7, z: this.z + cos(out) * 1.7 };
      this.take('sniff', 9);
      yield* this.to(() => g, 0.95, 0.45, 3.4, 'sniff');
      this.news('nose');
      yield* this.stay('sniff', 0.9 + this.rnd() * 0.8);
      if (i % 2) {
        this.look = this.eyes();
        yield* this.stay('go', 0.9);
        this.look = null;
      }
    }
  }

  private *rest() {
    if (this.rnd() < 0.6) {
      // Up onto the warm stone.
      const a = atan2(this.x - SLAB.x, this.z - SLAB.z);
      yield* this.to(() => ({ x: SLAB.x + sin(a) * 2, z: SLAB.z + cos(a) * 2 }), 3.4, 0.35);
      yield* this.turn(() => SLAB);
      this.leap(3.1, 0);
      this.speed = (hypot(this.x - SLAB.x, this.z - SLAB.z) - 0.15) / 0.55;
      yield* this.fly();
      yield* this.turn(() => this.visitor);
    } else yield* this.to(() => SHADE, 2.6, 0.4);
    yield* this.stay('pant', 1.6);
    yield* this.stay('lie', 9.5, (t) => {
      this.drowsy = clamp((t - 2.5) / 1.5) * clamp((this.long - 0.8 - t) / 0.5);
    });
    this.drowsy = 0;
    // A long stretch.
    yield* this.stay('bow', 1.6);
  }

  private *visit() {
    yield* this.to(() => this.beside(1.15), 6, 0.35);
    this.look = this.eyes();
    yield* this.turn(() => this.visitor);
    yield* this.stay('sit', 3.4, (t, was) => {
      this.look = this.eyes();
      if (was < 1.4 && t >= 1.4) this.news('yap');
    });
    yield* this.stay('bow', 0.8);
  }

  private *called() {
    yield* this.to(() => this.beside(1.15), 7.4, 0.4);
    this.look = this.eyes();
    yield* this.turn(() => this.visitor);
    this.news('here');
    yield* this.stay('sit', 2.4, () => {
      this.look = this.eyes();
    });
  }

  private *near() {
    const { seat } = this;
    if (!seat) return;
    yield* this.to(() => ({ x: seat.x, z: seat.z }), 5.2, 0.3, 6);
    this.look = this.eyes();
    // The last hand's breadth it is drawn there, so that a paw finds the hand.
    this.take('sit', 1);
    while (this.seat) {
      const k = 1 - exp(-this.dt * 5);
      this.x += (seat.x - this.x) * k;
      this.z += (seat.z - this.z) * k;
      this.heading += wrap(seat.heading - this.heading) * k;
      this.speed = 0;
      this.y = under(this.x, this.z);
      this.moved = true;
      this.seated ||= hypot(seat.x - this.x, seat.z - this.z) < 0.03 && abs(wrap(seat.heading - this.heading)) < 0.1;
      yield;
    }
    this.seated = false;
    this.look = this.eyes();
    yield* this.stay('shake', 1.2, (t, was) => {
      if (was === 0 && t > 0) this.news('shake');
      // A step back: she needs the place to stand up.
      this.x -= sin(this.heading) * this.dt * 0.35;
      this.z -= cos(this.heading) * this.dt * 0.35;
    });
    yield* this.stay('bow', 1.2, (t, was) => {
      if (was < 0.4 && t >= 0.4) this.news('yap');
    });
  }

  private *fetch() {
    const caught = () => !this.ball || this.ball.held;
    let t = 0;
    while (this.ball && !this.ball.held && t < 14) {
      const b: Ball = this.ball;
      t += this.dt;
      this.look = b;
      const d = hypot(b.x - this.x, b.z - this.z);
      // It waits for the throw to come down, but not patiently.
      if (d < 0.42 && b.y - this.y < 0.75) {
        b.held = true;
        this.news('catch');
        break;
      }
      this.steer(b.x + b.vx * 0.15, b.z + b.vz * 0.15, 8.6);
      yield;
    }
    if (!caught() || !this.ball) return;
    this.look = null;
    yield* this.to(() => this.beside(1.2), 5.4, 0.35);
    yield* this.turn(() => this.visitor);
    if (!this.ball) return;
    this.put();
    this.look = this.eyes();
    // Again! Again!
    yield* this.stay('bow', 2.6, (t, was) => {
      if (was < 0.5 && t >= 0.5) this.news('yap');
    });
    if (this.ball && !this.ball.held) this.ball.out = max(this.ball.out, 1e-3);
  }
  private put() {
    const b = this.ball!;
    Object.assign(b, { held: false, x: this.x + sin(this.heading) * 0.42, z: this.z + cos(this.heading) * 0.42, vx: 0, vy: 0.4, vz: 0 });
    b.y = under(b.x, b.z) + 0.25;
    this.news('drop');
  }

  /* ----------------------------------------------------------- the parts */

  private take(hold: Hold, long = 1, way = 1) {
    this.hold = hold;
    this.t = 0;
    this.long = long;
    this.way = way;
  }
  private eyes() {
    return { x: this.visitor.x, y: under(this.visitor.x, this.visitor.z) + 1.45, z: this.visitor.z };
  }
  /** A place next to the visitor, on the side it comes from; not right in front, where the eyes behind the visitor could not see it. */
  private beside(r: number): Spot {
    const { visitor: v } = this;
    const from = atan2(this.x - v.x, this.z - v.z);
    const at = (a: number) => ({ x: v.x + sin(a) * r, z: v.z + cos(a) * r });
    if (v.heading === undefined) return at(from);
    const side = wrap(from - v.heading) < 0 ? -1 : 1;
    for (const a of [side, -side]) {
      const p = at(v.heading + a * 1.15);
      if (hypot(p.x, p.z) < LAND.r - 1.6 && [...ROUND, SLAB].every((o) => hypot(p.x - o.x, p.z - o.z) > o.r + 0.4)) return p;
    }
    return at(from);
  }
  private *stay(hold: Hold, long: number, each?: (t: number, was: number) => void, way = 1) {
    this.take(hold, long, way);
    let was = 0;
    while (this.t < long) {
      each?.(this.t, was);
      was = this.t;
      yield;
    }
  }
  private toward(g: Spot, quick: number) {
    const a = wrap(atan2(g.x - this.x, g.z - this.z) - this.heading);
    this.turning = clamp(a * 6, -quick, quick);
    this.heading += this.turning * this.dt;
    return abs(a);
  }
  private *turn(g: () => Spot) {
    this.take('go');
    for (let t = 0; t < 1.6 && this.toward(g(), 5) > 0.12; t += this.dt) yield;
  }
  private *to(goal: () => Spot, pace: number, near: number, most = 9, hold: Hold = 'go') {
    if (this.hold !== hold) this.take(hold);
    this.stuck = 0;
    for (let t = 0; t < most; t += this.dt) {
      const g = goal();
      const d = hypot(g.x - this.x, g.z - this.z);
      if (d < near && !this.air) return;
      this.steer(g.x, g.z, near > 0.7 ? pace : min(pace, 0.7 + (d - near) * 2.6));
      yield;
    }
  }
  private leap(rise: number, speed: number) {
    this.air = true;
    this.rise = rise;
    this.speed = speed;
    this.news('leap');
  }
  private *fly() {
    this.take('go');
    while (this.air) {
      this.advance();
      this.moved = true;
      yield;
    }
  }

  private steer(gx: number, gz: number, pace: number) {
    const { dt } = this;
    this.moved = true;
    if (!this.air) {
      let a = atan2(gx - this.x, gz - this.z);
      const far = hypot(gx - this.x, gz - this.z);
      // Whatever stands in the way is passed on the nearer side.
      const ahead = min(far, 1 + this.speed * 0.42);
      const things = [...ROUND, { ...this.visitor, r: 0.36 }, ...(this.y > slab - 0.1 ? [] : [SLAB])];
      for (const o of things) {
        const [dx, dz] = [o.x - this.x, o.z - this.z];
        const along = dx * sin(a) + dz * cos(a);
        const side = dx * cos(a) - dz * sin(a);
        const room = o.r + 0.34;
        if (along < 0 || along > ahead + o.r || abs(side) > room) continue;
        if (hypot(gx - o.x, gz - o.z) < room) continue;
        const d = hypot(dx, dz);
        const b = d > room ? Math.asin(room / d) : PI / 2;
        a = atan2(dx, dz) + (side > 0 ? -b : b);
      }
      const off = wrap(a - this.heading);
      this.turning = clamp(off * 7, -5.4, 5.4);
      this.heading += this.turning * dt;
      const want = pace * max(0.16, cos(off)) * (wet(this.x, this.z) ? 0.8 : 1);
      this.speed += (want - this.speed) * (1 - exp(-dt * (want > this.speed ? 4.2 : 7)));
      for (const l of LOGS) {
        const [dx, dz] = [this.x - l.x, this.z - l.z];
        const v = dx * cos(l.a) - dz * sin(l.a);
        const u = dx * sin(l.a) + dz * cos(l.a);
        const go = sin(this.heading - l.a);
        // How it lies to the way: near, on this side of it, and really across.
        const t = -v / (go || 1e-6);
        if (t < 0 || t > 0.35 + this.speed * 0.24 || abs(u + cos(this.heading - l.a) * t) > l.long + 0.25) continue;
        if (abs(go) < 0.45) continue;
        this.leap(3.5, max(this.speed, 3.4));
        break;
      }
    }
    this.advance();
  }

  private advance() {
    const { dt } = this;
    const [x, z] = [this.x, this.z];
    this.x += sin(this.heading) * this.speed * dt;
    this.z += cos(this.heading) * this.speed * dt;
    const things = this.air || this.y > slab - 0.1 ? ROUND : [...ROUND, SLAB];
    for (const o of things) {
      const d = hypot(this.x - o.x, this.z - o.z);
      const r = o.r + 0.15;
      if (d >= r) continue;
      this.x = o.x + ((this.x - o.x) / (d || 1)) * r;
      this.z = o.z + ((this.z - o.z) / (d || 1)) * r;
    }
    if (!this.air) for (const l of LOGS) {
      const [dx, dz] = [this.x - l.x, this.z - l.z];
      const v = dx * cos(l.a) - dz * sin(l.a);
      const u = dx * sin(l.a) + dz * cos(l.a);
      const [rv, ru] = [l.r + 0.13 - abs(v), l.long + 0.13 - abs(u)];
      if (rv <= 0 || ru <= 0) continue;
      const [pv, pu] = rv < ru ? [v < 0 ? -rv : rv, 0] : [0, u < 0 ? -ru : ru];
      this.x += pv * cos(l.a) + pu * sin(l.a);
      this.z += -pv * sin(l.a) + pu * cos(l.a);
    }
    const r = hypot(this.x, this.z);
    const edge = LAND.r - 1.2;
    if (r > edge) {
      this.x *= edge / r;
      this.z *= edge / r;
    }
    const on = hypot(this.x - SLAB.x, this.z - SLAB.z) < SLAB.r && this.y > slab - 0.12;
    const floor = on ? slab : under(this.x, this.z);
    if (this.air) {
      this.rise -= GRAVITY * dt;
      this.y += this.rise * dt;
      if (this.rise < 0 && this.y <= floor) {
        this.y = floor;
        this.air = false;
        this.rise = 0;
        this.news('land');
      }
    } else if (this.y - floor > 0.2) {
      this.air = true;
      this.rise = 0.6;
    } else this.y += (floor - this.y) * (1 - exp(-dt * 45));
    // Against something that does not move: turn aside.
    if (!this.air && this.speed > 1 && hypot(this.x - x, this.z - z) < this.speed * dt * 0.3) this.stuck += dt;
    else this.stuck = 0;
    if (this.stuck > 0.25) this.heading += dt * 9;
  }

  /* ------------------------------------------------- what it plays with */

  private somewhere() {
    const [a, r] = [this.rnd() * PI * 2, 3 + this.rnd() * 7.5];
    const [x, z] = [sin(a) * r, cos(a) * r];
    return { x, y: under(x, z) + 0.45 + this.rnd() * 0.75, z };
  }
  private flutter(f: Fly) {
    const { dt } = this;
    f.t -= dt;
    if (f.t < 0) {
      f.t = 2 + this.rnd() * 3.5;
      const p = this.somewhere();
      // From flower to flower, not across the whole island.
      const d = hypot(p.x - f.x, p.z - f.z);
      const k = min(1, 3.2 / d);
      const [x, z] = [f.x + (p.x - f.x) * k, f.z + (p.z - f.z) * k];
      f.to = { x, y: under(x, z) + 0.42 + this.rnd() * 0.7, z };
    }
    const k = 1 - exp(-dt * 1.7);
    const pull = (to: number, at: number) => clamp((to - at) * 1.1, -1.3, 1.3);
    f.vx += (pull(f.to.x, f.x) - f.vx) * k;
    f.vy += (pull(f.to.y, f.y) - f.vy) * k;
    f.vz += (pull(f.to.z, f.z) - f.vz) * k;
    f.phase += dt;
    f.x += (f.vx + 0.35 * sin(f.phase * 3.1)) * dt;
    f.y += (f.vy + 0.6 * sin(f.phase * 6.7)) * dt;
    f.z += (f.vz + 0.35 * cos(f.phase * 2.7)) * dt;
    f.y = clamp(f.y, under(f.x, f.z) + 0.2, under(f.x, f.z) + 2.6);
  }
  private bowl() {
    const { ball: b, dt } = this;
    if (!b) return;
    b.age += dt;
    if (b.out) b.out = min(1, b.out + dt * 1.6);
    if (b.out >= 1) {
      this.ball = null;
      return;
    }
    if (b.held) return;
    b.vy -= GRAVITY * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
    for (const o of [...ROUND, ...(b.y < slab + 0.3 ? [SLAB] : [])]) {
      const d = hypot(b.x - o.x, b.z - o.z) || 1;
      const r = o.r + 0.12;
      if (d >= r) continue;
      const [nx, nz] = [(b.x - o.x) / d, (b.z - o.z) / d];
      const v = b.vx * nx + b.vz * nz;
      [b.x, b.z] = [o.x + nx * r, o.z + nz * r];
      if (v < 0) [b.vx, b.vz] = [b.vx - 1.5 * v * nx, b.vz - 1.5 * v * nz];
    }
    const floor = under(b.x, b.z) + 0.07;
    if (b.y < floor) {
      b.y = floor;
      if (b.vy < -1) this.bounced = true;
      b.vy = b.vy < -0.9 ? -b.vy * 0.42 : 0;
      const k = exp(-dt * 3.2);
      b.vx *= k;
      b.vz *= k;
    }
    const r = hypot(b.x, b.z);
    const edge = LAND.r - 1.7;
    if (r > edge) [b.x, b.z, b.vx, b.vz] = [(b.x * edge) / r, (b.z * edge) / r, 0, 0];
  }
  /** The ball has just touched the ground; whoever has heard it puts this back. */
  bounced = false;
}
