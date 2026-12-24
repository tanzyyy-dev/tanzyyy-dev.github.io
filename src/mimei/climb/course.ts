import type { Player } from '../core/player';
import type { Collider, Floor } from '../world/kit';

const { sin, cos, hypot, exp, max, min, abs, acos, atan2, PI } = Math;
const clamp = (x: number, a = 0, b = 1) => min(b, max(a, x));
export const wrap = (a: number) => atan2(sin(a), cos(a));

/**
 * What grows out of the trunk. A shelf of wood carries, a leaf gives way after
 * a moment, a tuft of down drifts to and fro, a bud throws one up, a bough is
 * long and narrow, and a knot is a place to rest.
 */
export type Kind = 'shelf' | 'leaf' | 'down' | 'bud' | 'bough' | 'knot';
export interface Hop {
  kind: Kind;
  /** Air between this one and the one before, in metres. */
  gap: number;
  /** How much higher it lies. */
  up: number;
  /** Distance from the middle of the tree. */
  r: number;
  size: number;
  /** For whatever drifts: along the way, outwards, upwards; seconds for once round, and where it begins. */
  drift?: [along: number, out: number, up: number, time: number, from: number];
  /** A drop of dew: how far on the way to this place it hangs (1 is above it), and how high. */
  dew?: [on: number, high: number, out?: number];
}
const hop = (kind: Kind, gap: number, up: number, r: number, size: number, more: Partial<Hop> = {}): Hop => ({ kind, gap, up, r, size, ...more });

/** Six turns round the trunk; each brings something new, and the last asks for all of it. */
export const TURNS: Hop[][] = [
  [
    hop('shelf', 0.9, 0.55, 6.0, 1.5), hop('shelf', 1.1, 0.7, 5.8, 1.45, { dew: [0.5, 1.5] }), hop('shelf', 1.2, 0.8, 6.2, 1.4), hop('shelf', 1.3, 0.85, 5.6, 1.35),
    hop('bough', 1.2, 0.8, 6.2, 1.9, { dew: [1.2, 1.0, 0.9] }), hop('shelf', 1.4, 0.85, 5.8, 1.3), hop('shelf', 1.5, 0.9, 6.5, 1.3, { dew: [1, 1, 1.5] }), hop('knot', 1.3, 0.8, 5.4, 1.9),
  ],
  [
    hop('leaf', 1.1, 0.7, 6.0, 1.45), hop('leaf', 1.2, 0.75, 6.4, 1.4, { dew: [0.5, 2.1, 0.8] }), hop('shelf', 1.3, 0.8, 5.8, 1.3), hop('leaf', 1.3, 0.8, 6.3, 1.35), hop('leaf', 1.4, 0.85, 6.7, 1.3, { dew: [1, 1, 1.5] }),
    hop('leaf', 1.4, 0.85, 6.1, 1.3), hop('shelf', 1.3, 0.8, 5.6, 1.25), hop('leaf', 1.5, 0.9, 6.3, 1.25, { dew: [0.5, 1.7] }), hop('knot', 1.4, 0.8, 5.4, 1.85),
  ],
  [
    hop('shelf', 1.2, 0.8, 5.9, 1.3), hop('down', 1.5, 0.6, 6.4, 1.35, { drift: [1.1, 0, 0, 5, 0] }), hop('shelf', 1.5, 0.8, 6.0, 1.25, { dew: [0.5, 1.9, -0.9] }), hop('down', 1.5, 1.3, 6.4, 1.35, { drift: [0, 0, 1.1, 5.4, 0.25] }),
    hop('down', 1.4, 1.6, 6.6, 1.3, { drift: [0, 0, 1.1, 5.4, 0.75], dew: [1, 1.2, 0.8] }), hop('shelf', 1.4, 0.9, 5.8, 1.25), hop('down', 1.4, 0.6, 6.6, 1.3, { drift: [0, 1.4, 0, 5, 0], dew: [1, 1, 1.3] }), hop('knot', 1.4, 0.8, 5.5, 1.85),
  ],
  [
    hop('shelf', 1.2, 0.8, 6.0, 1.25), hop('bud', 1.2, 0.4, 6.2, 1.15), hop('shelf', 1.5, 3.1, 6.0, 1.4, { dew: [0.35, 3.4] }), hop('leaf', 1.4, 0.8, 6.4, 1.3), hop('bud', 1.3, 0.3, 6.1, 1.1),
    hop('bud', 1.7, 2.6, 6.5, 1.15, { dew: [0.4, 3.5] }), hop('shelf', 1.6, 3.0, 6.0, 1.35), hop('bough', 1.3, 0.7, 6.1, 1.7, { dew: [0.8, 1.0, 1.1] }), hop('knot', 1.3, 0.8, 5.5, 1.85),
  ],
  [
    hop('shelf', 1.2, 0.8, 6.2, 1.3), hop('shelf', 3.9, 0.3, 6.6, 1.5, { dew: [1, 1.9, -1.3] }), hop('bough', 1.3, 0.8, 6.2, 1.8), hop('shelf', 4.0, 0.3, 6.7, 1.45), hop('leaf', 1.3, 0.8, 6.3, 1.35, { dew: [1, 1, 1.5] }),
    hop('shelf', 1.4, 0.8, 6.0, 1.35), hop('shelf', 4.0, 0.4, 6.7, 1.5, { dew: [0.5, 1.5] }), hop('knot', 1.4, 0.9, 5.5, 1.85),
  ],
  [
    hop('leaf', 1.3, 0.8, 6.0, 1.3), hop('down', 1.5, 0.7, 6.5, 1.3, { drift: [1.2, 0, 0, 4.6, 0.1] }), hop('leaf', 1.5, 0.8, 6.1, 1.25, { dew: [1, 1, 1.5] }), hop('bud', 1.3, 0.3, 6.3, 1.1), hop('leaf', 1.6, 3.0, 6.0, 1.35, { dew: [0.4, 3.5] }),
    hop('down', 1.4, 1.5, 6.5, 1.3, { drift: [0, 0, 1.0, 4.8, 0.4] }), hop('down', 1.5, 0.7, 6.8, 1.3, { drift: [1.0, 0.6, 0, 4.8, 0.2] }), hop('bud', 1.5, 0.5, 6.2, 1.1), hop('bud', 1.7, 2.6, 6.5, 1.1, { dew: [0.4, 3.6] }), hop('knot', 1.5, 3.0, 4.6, 2.5),
  ],
];
/** Where the first turn begins: a root that reaches out of the sea. */
export const ROOT = { a: 0, r: 5.6, y: 0.9, size: 2.1 };
export const DEW = TURNS.flat().filter((h) => h.dew).length;
/** The turn in which the wind goes along with whoever climbs: still, a warning, and the gust, in seconds. */
export const WIND = { turn: 4, still: 2.4, warn: 0.9, blow: 1.9, push: 9 };
export const BUD = 8.35;
/** How fast one walks up here, and how well one steers in the air. */
export const PACE = 3.5;
export const REINS = { hold: 4.2, loose: 2.6 };
/** Seconds a leaf carries somebody, and how long it is gone. */
export const LEAF = { hold: 1.7, gone: 2.2 };
/** Whoever falls this far below the last place where they stood is caught. */
export const CATCH = 4.6;
const WIDTH = 0.52;
/** Within the trunk nobody can stand; it grows thinner upwards. */
export const trunk = (y: number) => 1.15 + 1.75 * exp(-max(0, y) / 26) + 1.5 * exp(-max(0, y) / 1.6);

export interface Pad extends Hop {
  id: number;
  turn: number;
  /** Angle round the trunk, and height at rest. */
  a: number;
  rest: number;
  x: number;
  y: number;
  z: number;
  /** From bud to its full size. */
  grown: number;
  /** Seconds until it begins to grow. */
  wait: number;
  /** Weight that has rested on it for so long. */
  load: number;
  /** Seconds since it gave way, or -1. */
  gone: number;
  /** Springs back: 1 at the moment of a landing. */
  give: number;
  /** Size now, a little more after every fall. */
  wide: number;
  floor: Floor;
}
export interface Drop {
  id: number;
  x: number;
  y: number;
  z: number;
  turn: number;
  taken: boolean;
}

export type Happening =
  | { is: 'turn'; n: number }
  | { is: 'grow' | 'land' | 'bounce' | 'shake' | 'drop' | 'back'; pad: Pad }
  | { is: 'dew'; drop: Drop; n: number }
  | { is: 'knot'; pad: Pad; n: number }
  | { is: 'warn' | 'gust' }
  | { is: 'fall'; pad: Pad }
  | { is: 'top' };

/** Lay the whole way out, once: every place by its gap from the one before. */
export function lay(): Pad[] {
  const first: Pad = {
    ...hop('knot', 0, 0, ROOT.r, ROOT.size), id: 0, turn: 0, a: ROOT.a, rest: ROOT.y, x: 0, y: 0, z: 0, grown: 1, wait: 0, load: 0, gone: -1, give: 0, wide: ROOT.size,
    floor: { kind: 'disc', x: 0, z: 0, r0: 0, r1: ROOT.size, y: ROOT.y },
  };
  const all = [first];
  TURNS.forEach((hops, turn) => {
    for (const h of hops) {
      const p = all[all.length - 1];
      const d = h.gap + h.size + p.size;
      const c = clamp((p.r ** 2 + h.r ** 2 - d ** 2) / (2 * p.r * h.r), -1, 1);
      const a = p.a + acos(c);
      const box = h.kind === 'bough';
      const floor: Floor = box ? { kind: 'box', x: 0, z: 0, hx: WIDTH, hz: h.size, c: cos(a + PI / 2), s: sin(a + PI / 2), y0: -999, y1: -999 } : { kind: 'disc', x: 0, z: 0, r0: 0, r1: h.size, y: -999 };
      all.push({ ...h, id: all.length, turn, a, rest: p.rest + h.up, x: 0, y: 0, z: 0, grown: 0, wait: 1e9, load: 0, gone: -1, give: 0, wide: h.size, floor });
    }
  });
  for (const p of all) {
    [p.x, p.y, p.z] = [sin(p.a) * p.r, p.rest, cos(p.a) * p.r];
    Object.assign(p.floor, { x: p.x, z: p.z });
  }
  return all;
}

/** The climb, without a picture of it. The visitor is the real one; only what is under their feet is decided here. */
export class Course {
  pads = lay();
  drops: Drop[] = [];
  /** The knots, the root first and the top last. */
  knots = this.pads.filter((p) => p.kind === 'knot');
  colliders: Collider[] = [];
  /** Clock of everything that drifts, and of the one who climbs. */
  time = 0;
  taken = 0;
  falls = 0;
  /** Falls since the last knot: they make everything a little wider and kinder. */
  mercy = 0;
  /** The knot to which one comes back. */
  knot = 0;
  /** Where one stood last. */
  at = 0;
  /** What one touched last; unlike `at`, that may have been a bud. */
  touched = 0;
  over = false;
  caught = false;
  /** How hard it blows, 0 to 1, and how near the next gust is. */
  gust = 0;
  omen = 0;
  news: Happening[] = [];
  private blowing = 0;
  private aloft = false;

  constructor() {
    this.pads.forEach((p, i) => {
      if (!p.dew) return;
      const [on, high, out = 0] = p.dew;
      const q = this.pads[i - 1];
      const a = q.a + (p.a - q.a) * on;
      const r = q.r + (p.r - q.r) * on + out;
      const y = (on < 1 ? q.rest : p.rest) + high;
      this.drops.push({ id: this.drops.length, x: sin(a) * r, y, z: cos(a) * r, turn: p.turn, taken: false });
    });
    for (let y = 0; y < this.top + 14; y += 3) this.colliders.push({ kind: 'cyl', x: 0, z: 0, r: trunk(y + 1.5) + 0.1, y0: y - 1, y1: y + 3 } as Collider);
  }
  get floors() {
    return this.pads.map((p) => p.floor);
  }
  get top() {
    return this.pads[this.pads.length - 1].rest;
  }
  get kind() {
    return 1 + 0.09 * min(5, this.mercy);
  }

  /** The next turn unfolds from the trunk, one place after the other. */
  grow(turn: number) {
    let n = 0;
    for (const p of this.pads) if (p.turn === turn && p.id && !p.grown && p.wait > 1e6) p.wait = 0.35 + 0.2 * n++;
    this.news.push({ is: 'turn', n: turn });
  }

  step(dt: number, me: Player) {
    if (!dt) return;
    this.time += dt;
    const on = this.under(me);
    for (const p of this.pads) this.move(p, dt, p === on ? me : null);
    this.wind(dt, me);
    if (this.over) return;
    if (!me.air && this.aloft && on && on.id >= this.knots[this.knot].id) this.land(on, me);
    this.aloft = me.air;
    // What lies below the last knot has been climbed: nobody has to do it twice.
    const low = !me.air && on && on.id < this.knots[this.knot].id;
    if (!me.air && on && on.kind !== 'bud' && !low) this.at = on.id;
    for (const d of this.drops) {
      if (d.taken || d.turn > this.knots[this.knot].turn + (this.knot ? 1 : 0)) continue;
      if (hypot(d.x - me.x, d.z - me.z) > 0.95 || abs(d.y - me.y - 0.9) > 1.25) continue;
      d.taken = true;
      this.news.push({ is: 'dew', drop: d, n: ++this.taken });
    }
    if (!this.caught && (me.sunk || low || me.y < max(0.12, this.pads[this.at].y - CATCH))) {
      this.caught = true;
      this.falls++;
      this.mercy++;
      this.news.push({ is: 'fall', pad: this.pads[this.at] });
    }
  }

  /** Back at the last knot, after a fall. */
  again(): Pad {
    this.caught = false;
    const k = this.knots[this.knot];
    this.at = this.touched = k.id;
    this.aloft = false;
    for (const p of this.pads) {
      if (p.gone >= 0) Object.assign(p, { gone: -1, grown: 1 });
      p.load = 0;
    }
    return k;
  }

  /** Which of them the visitor stands on. */
  under(me: { x: number; y: number; z: number; air: boolean }): Pad | null {
    if (me.air) return null;
    let best: Pad | null = null;
    for (const p of this.pads) {
      if (p.grown < 0.55 || abs(me.y - p.y) > 0.75) continue;
      const [dx, dz] = [me.x - p.x, me.z - p.z];
      const f = p.floor;
      const inside = f.kind === 'disc' ? hypot(dx, dz) <= f.r1 + 0.1 : abs(dx * f.c - dz * f.s) <= f.hx + 0.1 && abs(dx * f.s + dz * f.c) <= f.hz + 0.1;
      if (inside && (!best || abs(me.y - p.y) < abs(me.y - best.y))) best = p;
    }
    return best;
  }

  /** Where it is going to be after so many seconds. */
  drift(p: Pad, later = 0): [number, number, number] {
    if (!p.drift) return [p.a, p.r, p.rest];
    const [along, out, up, long, from] = p.drift;
    const s = sin(((this.time + later) / long + from) * 2 * PI);
    return [p.a + (along * s) / p.r, p.r + out * s, p.rest + up * s];
  }

  private move(p: Pad, dt: number, me: Player | null) {
    if (p.wait < 1e6 && p.grown < 1 && p.gone < 0) {
      p.wait -= dt;
      if (p.wait < 0) {
        if (!p.grown) this.news.push({ is: 'grow', pad: p });
        p.grown = min(1, p.grown + dt / 0.65);
      }
    }
    const [x0, y0, z0] = [p.x, p.y, p.z];
    const [a, r, rest] = this.drift(p);
    p.give *= exp(-dt * 3.2);
    let y = rest - (p.kind === 'shelf' || p.kind === 'knot' ? 0.05 : 0.16) * p.give;
    if (p.kind === 'leaf') {
      if (p.gone >= 0) {
        p.gone += dt;
        p.grown = max(0, 1 - p.gone / 0.5);
        if (p.gone > LEAF.gone) {
          p.gone = -1;
          p.load = p.grown = 0;
          p.wait = 0;
          this.news.push({ is: 'back', pad: p });
        }
      } else {
        const hold = LEAF.hold * (1 + 0.25 * min(4, this.mercy));
        const before = p.load;
        p.load = me ? p.load + dt : max(0, p.load - dt * 1.5);
        if (before < hold - 0.65 && p.load >= hold - 0.65) this.news.push({ is: 'shake', pad: p });
        y -= 0.34 * (1 - exp(-p.load * 2.2));
        if (p.load > hold) {
          p.gone = 0;
          this.news.push({ is: 'drop', pad: p });
          me?.drop();
        }
      }
    }
    if (p.id && p.kind !== 'knot') p.wide += (p.size * (p.turn === this.turn ? this.kind : 1) - p.wide) * (1 - exp(-dt * 2));
    [p.x, p.y, p.z] = [sin(a) * r, y, cos(a) * r];
    const f = p.floor;
    [f.x, f.z] = [p.x, p.z];
    const h = p.grown >= 0.55 && p.gone < 0 ? p.y : -999;
    if (f.kind === 'disc') {
      f.y = h;
      f.r1 = p.wide;
    } else {
      f.y0 = f.y1 = h;
      f.hz = p.wide;
      f.hx = (WIDTH * p.wide) / p.size;
    }
    if (me && !me.air) {
      me.x += p.x - x0;
      me.y += p.y - y0;
      me.z += p.z - z0;
    }
  }
  /** The turn one is climbing now. */
  get turn() {
    return min(TURNS.length - 1, this.knot);
  }

  private land(p: Pad, me: Player) {
    p.give = 1;
    this.touched = p.id;
    if (p.kind === 'bud') {
      me.bounce(BUD);
      this.news.push({ is: 'bounce', pad: p });
      return;
    }
    this.news.push({ is: 'land', pad: p });
    const n = this.knots.indexOf(p);
    if (n <= this.knot) return;
    this.knot = n;
    this.mercy = 0;
    this.news.push({ is: 'knot', pad: p, n });
    if (n === this.knots.length - 1) {
      this.over = true;
      this.news.push({ is: 'top' });
    } else this.grow(n);
  }

  private wind(dt: number, me: Player) {
    const here = this.turn === WIND.turn && !this.over;
    if (!here) {
      this.blowing = 0;
      this.gust = this.omen = 0;
      return;
    }
    const before = this.blowing;
    const round = WIND.still + WIND.warn + WIND.blow;
    this.blowing = (this.blowing + dt) % round;
    const t = this.blowing;
    this.omen = clamp((t - WIND.still) / WIND.warn);
    const on = t - WIND.still - WIND.warn;
    this.gust = on > 0 ? clamp(on / 0.2) * clamp((WIND.blow - on) / 0.3) : 0;
    if (before < WIND.still && t >= WIND.still) this.news.push({ is: 'warn' });
    if (before < WIND.still + WIND.warn && on >= 0) this.news.push({ is: 'gust' });
    if (!this.gust || !me.air) return;
    const a = atan2(me.x, me.z);
    me.vx += cos(a) * WIND.push * this.gust * dt;
    me.vz -= sin(a) * WIND.push * this.gust * dt;
  }
}

/** A hand that climbs: it walks to the edge, waits for its moment, and jumps. Used by the tests, and to try things out. */
export class Pilot {
  private rest = 0;
  constructor(private c: Course, private how: { run?: boolean; late?: number; wild?: number } = {}) {}
  act(dt: number, me: Player): { x: number; z: number; jump: boolean; run: boolean } {
    const { c } = this;
    const { wild = 0, late = 0.12 } = this.how;
    const on = c.under(me);
    const next = c.pads[min(c.pads.length - 1, c.touched + 1)];
    const to = (x: number, z: number, near: number) => {
      const [dx, dz] = [x - me.x, z - me.z];
      const d = hypot(dx, dz) || 1;
      const k = clamp(d / near);
      return { x: (dx / d) * k, z: (dz / d) * k };
    };
    const here = c.pads[c.touched];
    const far = hypot(next.x - here.x, next.z - here.z) - here.wide - next.wide;
    if (me.air) {
      this.rest = 0;
      // Aim at where it will be when one comes down.
      const [a, r, y] = c.drift(next, 0.35);
      const run = !!this.how.run || (far > 2.6 && c.gust < 0.3);
      if (me.vy > 5 && y > me.y + 1.6) return { x: 0, z: 0, jump: false, run: false };
      return { ...to(sin(a) * r, cos(a) * r, 1.1), jump: false, run };
    }
    if (!on || on === c.pads[c.pads.length - 1]) return { x: 0, z: 0, jump: false, run: false };
    this.rest += dt;
    const [dx, dz] = [next.x - on.x, next.z - on.z];
    const d = hypot(dx, dz) || 1;
    const reach = on.kind === 'bough' ? on.wide - 0.35 : on.wide - 0.42;
    const edge = [on.x + (dx / d) * reach, on.z + (dz / d) * reach];
    const left = hypot(edge[0] - me.x, edge[1] - me.z);
    // It has to be there, near enough, and not too high.
    const [, , y] = c.drift(next, 0.7);
    const wind = far > 2.6 ? c.gust > 0.6 || (!!this.how.run && this.rest > 0.1) : true;
    const good = next.grown > 0.9 && next.gone < 0 && y - me.y < (next.drift ? 1.15 : 1.3) && far < (next.drift ? 2 : 9) && wind;
    const jump = left < 0.3 + wild && good && this.rest > late;
    return { ...to(edge[0], edge[1], 0.5), jump, run: !!this.how.run && far > 2.6 };
  }
}
