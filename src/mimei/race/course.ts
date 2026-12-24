import { clamp, mix } from '../core/director';

/**
 * The race of the small dog, without a picture: where the track lies, what
 * stands on it, and what happens to whoever runs into it. The page draws what
 * this says; the tests let small machines run on it.
 *
 * A place on the track is (s, u, h): metres along it, metres to the right of
 * its middle, and metres above its stones.
 */
const { sin, cos, abs, hypot, atan2, max, min, sign, PI } = Math;

/** From the middle of the track to where the dog can still set its feet. */
export const HALF = 2.15;
const TALL = 0.3;

/* ---------------------------------------------------------- the way round */

/** x, z and the height of the stones: a bay, a hill, a bay, and a long straight towards the sun. */
const POINTS: [number, number, number][] = [
  [44, -28, 1.3], [44, -4, 1.3], [44, 20, 1.3], [41, 44, 1.5], [26, 62, 2.2], [4, 64, 3.0], [-12, 50, 3.4], [-15, 29, 2.6],
  [-28, 13, 1.7], [-47, 8, 1.4], [-62, -7, 1.7], [-61, -30, 2.9], [-44, -44, 4.2], [-24, -38, 4.4], [-7, -27, 3.4],
  [11, -34, 2.2], [15, -54, 1.5], [30, -66, 1.3], [44, -53, 1.3],
];

export interface Spot { x: number; y: number; z: number; heading: number }

/** A closed curve through the points, measured in metres. */
function survey() {
  const n = POINTS.length;
  const at = (t: number) => {
    const i = Math.floor(t);
    const f = t - i;
    const [a, b, c, d] = [-1, 0, 1, 2].map((k) => POINTS[(((i + k) % n) + n) % n]);
    return [0, 2, 1].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * f + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * f * f + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * f * f * f));
  };
  const steps = n * 60;
  // It begins on the straight, where the last stretch ends.
  let fine = Array.from({ length: steps }, (_, i) => at((i / steps) * n + 1));
  // Wide bends: every place moves towards the middle of its neighbours.
  for (let k = 0; k < 3; k++) {
    fine = fine.map((_, i) => [0, 1, 2].map((q) => {
      let sum = 0;
      for (let j = -24; j <= 24; j++) sum += fine[(i + j + steps) % steps][q];
      return sum / 49;
    }));
  }
  fine.push(fine[0]);
  const way = [0];
  for (let i = 0; i <= steps; i++) {
    if (i) way.push(way[i - 1] + hypot(fine[i][0] - fine[i - 1][0], fine[i][2] - fine[i - 1][2]));
  }
  const long = way[steps];
  const table: number[][] = [];
  const count = Math.round(long * 2);
  let j = 0;
  for (let i = 0; i < count; i++) {
    const s = (i / count) * long;
    while (way[j + 1] < s) j++;
    const f = (s - way[j]) / (way[j + 1] - way[j]);
    table.push(fine[j].map((v, q) => mix(v, fine[j + 1][q], f)));
  }
  return { long, table };
}
const { long, table } = survey();
/** Once round. */
export const ROUND = long;

export function spot(s: number, u = 0, h = 0): Spot {
  const n = table.length;
  const t = (((s / ROUND) % 1) + 1) % 1 * n;
  const i = Math.floor(t);
  const f = t - i;
  const p = (k: number, q: number) => table[(((i + k) % n) + n) % n][q];
  const mid = (q: number) => mix(p(0, q), p(1, q), f);
  const dx = mix(p(1, 0) - p(-1, 0), p(2, 0) - p(0, 0), f);
  const dz = mix(p(1, 2) - p(-1, 2), p(2, 2) - p(0, 2), f);
  const heading = atan2(dx, dz);
  // Whoever looks along +z has -x at the right hand.
  return { x: mid(0) - cos(heading) * u, y: mid(1) + h, z: mid(2) + sin(heading) * u, heading };
}

/* ------------------------------------------------------- what is in the way */

export type Obstacle =
  /** A low bar across the whole track. */
  | { kind: 'bar'; s: number; top: number }
  /** A pillar to run around. */
  | { kind: 'post'; s: number; u: number }
  /** A wall with one way past it: it stands from a to b. */
  | { kind: 'wall'; s: number; a: number; b: number }
  /** No stones: water. */
  | { kind: 'gap'; s: number; long: number }
  /** A stone that swings across. */
  | { kind: 'bob'; s: number; period: number; phase: number }
  /** The hand of a clock, turning on a post in the middle. */
  | { kind: 'hand'; s: number; period: number; phase: number }
  /** A ring to leap through: nothing happens to who misses it. */
  | { kind: 'ring'; s: number; u: number; h: number };

export const GATES = 12;
export const gateAt = (i: number) => (ROUND * i) / GATES;
export const BOB = { r: 0.62, wide: 2.35, hook: 5.4, rope: 4.45 };
export const HAND = { r: 1.95, h: 0.42 };
export const RING = 0.95;

/** One idea for each hour; the later ones put two together. `q` is a distance from the gate before. */
const HOURS: [Obstacle['kind'], number, ...number[]][][] = [
  [['bar', 16, 0.42], ['bar', 28, 0.42]],
  [['post', 7, 0.7], ['post', 13, -0.7], ['post', 19, 0.7], ['post', 25, -0.7]],
  [['gap', 9, 2.6], ['ring', 24, 0, 1.15]],
  [['bob', 9, 3.4, 0], ['bob', 21, 3.4, 0.35]],
  [['wall', 7, -9, 0.1], ['wall', 17, -0.1, 9], ['bar', 28, 0.5]],
  [['gap', 6, 2.8], ['gap', 17, 3.0], ['ring', 28, 0.9, 1.2]],
  [['hand', 10, 4.6, 0.1], ['bar', 25, 0.5]],
  [['post', 6, -0.9], ['bob', 14, 3.0, 0.2], ['bob', 24, 3.0, 0.7]],
  [['gap', 7, 3.3], ['wall', 20, -9, 0.2], ['ring', 28, 1.1, 1.15]],
  [['hand', 8, 3.8, 0.4], ['hand', 21, 3.8, 0.0]],
  [['bar', 5, 0.5], ['gap', 14, 3.5], ['bob', 27, 2.8, 0.5]],
  [['bar', 7, 0.5], ['bar', 16, 0.5], ['ring', 25, 0, 1.25]],
];
export const OBSTACLES: Obstacle[] = HOURS.flatMap((list, i) => list.map(([kind, q, a, b]): Obstacle => {
  const s = gateAt(i) + q;
  switch (kind) {
    case 'bar': return { kind, s, top: a };
    case 'post': return { kind, s, u: a };
    case 'wall': return { kind, s, a: max(a, -HALF - 0.4), b: min(b, HALF + 0.4) };
    case 'gap': return { kind, s, long: a };
    case 'ring': return { kind, s, u: a, h: b };
    default: return { kind, s, period: a, phase: b };
  }
}));

/** Where a swinging stone is, so many seconds after the start. */
export const swing = (o: { period: number; phase: number }, t: number) => BOB.wide * sin((t / o.period + o.phase) * PI * 2);
/** How high it hangs there. */
export const hang = (x: number) => BOB.hook - Math.sqrt(BOB.rope ** 2 - x * x);
export const turn = (o: { period: number; phase: number }, t: number) => (t / o.period + o.phase) * PI * 2;

/** Is there stone under this place? */
export const paved = (s: number) => {
  const at = ((s % ROUND) + ROUND) % ROUND;
  return !OBSTACLES.some((o) => o.kind === 'gap' && at > o.s && at < o.s + o.long);
};

/** Small lights along the best way: they lead there, and each of them helps a little. */
export interface Mote { s: number; u: number; h: number }
export const MOTES: Mote[] = (() => {
  const out: Mote[] = [];
  const clear = (s: number) => OBSTACLES.every((o) => o.s + (o.kind === 'gap' ? o.long : 0) + 1.6 < s || o.s - 1.6 > s);
  const arch = (s: number, u: number, top: number) => {
    for (const k of [-1, 0, 1]) out.push({ s: s + k * 1.5, u, h: top - 0.35 * k * k });
  };
  for (const [i, o] of OBSTACLES.entries()) {
    if (o.kind === 'bar') arch(o.s, 0, 1.15);
    else if (o.kind === 'gap') arch(o.s + o.long / 2, 0, 1.2);
    else if (o.kind === 'post') out.push({ s: o.s, u: o.u - sign(o.u) * 1.35, h: 0.45 });
    else if (o.kind === 'wall') out.push({ s: o.s, u: o.a < -HALF ? (o.b + HALF) / 2 : (o.a - HALF) / 2, h: 0.45 });
    const next = OBSTACLES[i + 1];
    if (next && next.s - o.s > 9) for (const f of [0.42, 0.5, 0.58]) {
      const s = mix(o.s, next.s, f);
      if (clear(s)) out.push({ s, u: 1.1 * sin(s * 0.13), h: 0.45 });
    }
  }
  return out.sort((a, b) => a.s - b.s);
})();

/* ------------------------------------------------------------- the running */

const PACE = { least: 8, more: 3.4, brake: 5, start: 6.5 };
const LEAP = 7.4;
const PULL = 23;

export interface Steer {
  /** -1 is left, 1 is right. */
  x: number;
  slow: boolean;
  /** The jump is still held: letting go makes it a small one. */
  hold: boolean;
}
export type Happening =
  | { what: 'gate'; i: number }
  | { what: 'leap' | 'land' | 'splash' | 'back' | 'home' }
  | { what: 'hit'; o: Obstacle }
  | { what: 'clear'; o: Obstacle }
  | { what: 'ring'; o: Obstacle }
  | { what: 'mote'; i: number };

export class Run {
  s = 0;
  u = 0;
  h = 0;
  /** Metres per second: along, sideways, up. */
  v = 0;
  du = 0;
  dh = 0;
  t = 0;
  /** 0 to 1: grows with everything that goes well, and makes it faster. */
  verve = 0;
  air = false;
  /** Seconds left of having bumped into something, and of being under water. */
  dazed = 0;
  under = 0;
  gate = 0;
  hits = 0;
  over = false;
  taken = new Set<number>();
  private next = 0;
  private done = new Set<number>();
  private wish = 0;
  private edge = 0;
  private since = 9;
  private fell = 0;

  constructor(private tell: (e: Happening) => void = () => {}) {}

  jump() {
    this.wish = 0.14;
  }

  /** One small step; always of the same length, so that a run can be repeated. */
  step(dt: number, c: Steer) {
    if (this.over) return;
    this.t += dt;
    this.wish -= dt;
    this.dazed = max(0, this.dazed - dt);
    if (this.under > 0) {
      this.under -= dt;
      this.h = max(-1.2, this.h - dt * 2);
      if (this.under <= 0) {
        // Out of the water on the far side.
        Object.assign(this, { s: this.fell, h: 0, dh: 0, v: 5, du: 0, air: false, dazed: 0.9, u: clamp(this.u, -1, 1) });
        this.tell({ what: 'back' });
      }
      return;
    }
    const most = this.dazed > 0.35 ? 4.6 : c.slow ? PACE.brake : PACE.least + PACE.more * this.verve;
    this.v += clamp(most - this.v, -dt * 11, dt * (this.v < PACE.start ? 12 : 5.5));
    this.verve = max(0, this.verve - dt * 0.012);
    this.du += (clamp(c.x, -1, 1) * 5.6 - this.du) * (1 - Math.exp(-dt * (this.air ? 5 : 13)));
    this.u += this.du * dt;
    if (abs(this.u) > HALF) {
      this.u = sign(this.u) * HALF;
      this.du = 0;
    }
    const before = this.s;
    this.s += this.v * dt;

    this.edge = this.air ? this.edge - dt : 0.09;
    this.since += dt;
    if (this.wish > 0 && this.edge > 0 && this.since > 0.2) {
      this.wish = 0;
      this.edge = 0;
      this.since = 0;
      this.dh = LEAP;
      this.air = true;
      this.tell({ what: 'leap' });
    }
    if (this.air) {
      if (!c.hold && this.dh > 3.4) this.dh = 3.4;
      this.dh -= PULL * dt;
      this.h += this.dh * dt;
      if (this.h <= 0 && this.h > -0.35 && this.dh < 0 && paved(this.s)) {
        this.h = this.dh = 0;
        this.air = false;
        this.tell({ what: 'land' });
      }
    } else if (!paved(this.s)) {
      this.air = true;
      this.dh = 0;
      this.edge = 0.09;
    }
    if (this.h < -0.7) {
      const g = OBSTACLES.find((o) => o.kind === 'gap' && this.s > o.s - 1 && this.s < o.s + o.long + 1.5) as { s: number; long: number } | undefined;
      this.fell = (g ? g.s + g.long : this.s) + 0.9;
      this.under = 0.95;
      this.verve *= 0.35;
      this.hits++;
      this.tell({ what: 'splash' });
      return;
    }
    this.meet(before);
    MOTES.forEach((m, i) => {
      if (abs(m.s - this.s) > 1 || this.taken.has(i) || hypot(m.s - this.s, m.u - this.u, m.h - this.h - TALL) > 0.95) return;
      this.taken.add(i);
      this.verve = min(1, this.verve + 0.014);
      this.tell({ what: 'mote', i });
    });
    while (this.gate < GATES && this.s >= gateAt(this.gate + 1)) {
      this.gate++;
      this.tell({ what: 'gate', i: this.gate });
    }
    if (this.s >= ROUND) {
      this.over = true;
      this.tell({ what: 'home' });
    }
  }

  private meet(before: number) {
    const { s, u, h, t } = this;
    for (let i = this.next; i < OBSTACLES.length; i++) {
      const o = OBSTACLES[i];
      if (o.s > s + 3) break;
      if (this.done.has(i)) continue;
      const across = before < o.s && s >= o.s;
      if (o.kind === 'ring') {
        if (across && hypot(u - o.u, h + TALL - o.h) < RING - 0.12) {
          this.verve = min(1, this.verve + 0.2);
          this.tell({ what: 'ring', o });
        }
      } else if (this.dazed === 0 && this.touches(o, s, u, h, t)) {
        this.dazed = 0.9;
        this.hits++;
        this.v = min(this.v, 2.6);
        this.verve *= 0.45;
        this.dh = min(this.dh, 0);
        // Past it, so that nobody is held there.
        this.tell({ what: 'hit', o });
        this.done.add(i);
        return;
      }
      const end = o.s + (o.kind === 'gap' ? o.long : o.kind === 'hand' ? HAND.r + 0.4 : 0.9);
      if (s > end) {
        this.done.add(i);
        while (this.done.has(this.next)) this.next++;
        if (o.kind !== 'ring' && this.dazed === 0) {
          this.verve = min(1, this.verve + 0.045);
          this.tell({ what: 'clear', o });
        }
      }
    }
  }

  private touches(o: Obstacle, s: number, u: number, h: number, t: number) {
    const ds = s - o.s;
    switch (o.kind) {
      case 'bar': return abs(ds) < 0.24 && h < o.top - 0.08;
      case 'post': return hypot(ds, u - o.u) < 0.62 && h < 1.6;
      case 'wall': return abs(ds) < 0.34 && u > o.a - 0.18 && u < o.b + 0.18 && h < 1.6;
      case 'bob': {
        const x = swing(o, t);
        return hypot(ds, u - x, h + TALL - hang(x)) < BOB.r + 0.2;
      }
      case 'hand': {
        if (h > HAND.h - 0.06) return hypot(ds, u) < 0.3 && h < 1.0;
        const a = turn(o, t);
        // Along the hand, and away from it.
        const [p, q] = [ds * cos(a) + u * sin(a), -ds * sin(a) + u * cos(a)];
        return abs(p) < HAND.r + 0.15 && abs(q) < 0.24;
      }
      default: return false;
    }
  }
}

/** One step of the rules. */
export const TICK = 1 / 120;

/** Somebody who knows the way: looks ahead, leaps in time and swerves. */
export function pilot(r: Run): Steer {
  const { s, u, v, t } = r;
  let goal = 0;
  let slow = false;
  let leap = false;
  let best = Infinity;
  for (const o of OBSTACLES) {
    const d = o.s - s;
    if (d < -1 || d > 14) continue;
    const when = max(0, d) / max(4, v);
    const want = (at: number) => {
      if (d < best) {
        best = d;
        goal = at;
      }
    };
    if (o.kind === 'post') want(o.u - sign(o.u) * 1.3);
    else if (o.kind === 'wall') want(o.a < -HALF ? (o.b + HALF) / 2 : (o.a - HALF) / 2);
    else if (o.kind === 'ring') {
      want(o.u);
      leap ||= d > 0 && d < v * 0.24;
    } else if (o.kind === 'bob') {
      const x = swing(o, t + when);
      want(x > 0 ? -1.5 : 1.5);
      if (abs(x) < 0.45 && d > 3) slow = true;
    } else if (o.kind === 'bar') leap ||= d > 0 && d < v * 0.2;
    else if (o.kind === 'gap') leap ||= d > 0 && d < v * 0.1;
    else if (o.kind === 'hand') {
      want(1.35);
      // The hand can be anywhere between the post and its tip: leap when it is about to pass underneath.
      const a = turn(o, t + 0.2);
      const [ds, du] = [s + v * 0.2 - o.s, u];
      leap ||= abs(-ds * sin(a) + du * cos(a)) < 0.75 && abs(ds) < HAND.r + 0.6;
    }
  }
  if (leap && !r.air) r.jump();
  return { x: clamp((goal - u) * 2.2, -1, 1), slow, hold: true };
}

/** What a run leaves behind: eight places a second, in centimetres. */
export const EVERY = 0.125;
export function trail(run: (r: Run) => Steer) {
  const r = new Run();
  const out: number[] = [];
  let next = 0;
  while (!r.over && r.t < 120) {
    if (r.t >= next) {
      out.push(Math.round(r.s * 100), Math.round(r.u * 100), Math.round(max(0, r.h) * 100));
      next += EVERY;
    }
    r.step(TICK, run(r));
  }
  return { seconds: r.t, places: out, run: r };
}
/** The place of a remembered run after t seconds. */
export function follow(places: number[], t: number) {
  const n = places.length / 3 - 1;
  const q = clamp(t / EVERY, 0, n);
  const i = min(n - 1, Math.floor(q));
  const f = q - i;
  const at = (k: number) => mix(places[i * 3 + k], places[(i + 1) * 3 + k], f) / 100;
  return { s: at(0), u: at(1), h: at(2) };
}
