import { clamp } from '../core/director';
import { mulberry } from '../world/kit';

/**
 * The rules of the scattered writing, without a picture: where spilled letters
 * come up, how they gather round the visitor, and what a thrown light undoes.
 * The page draws what this says; the tests let small machines play it.
 *
 * The place is a round of shallow water about the origin. A poem has five
 * lines, and each of them lasts as long as its letters keep coming.
 */
const { sin, cos, hypot, atan2, max, min, abs, floor, PI } = Math;

export const FIELD = 21;
export const FLAMES = 5;
export const LINES = 5;
/** Seconds that each line lasts, and to breathe in before the next. */
export const LONG = 30;
export const BREATH = 2.6;
/** As many letters as a poem has sounds are a song. */
export const SONG = 31;
export const TICK = 1 / 60;
/** The most that are ever on the water at once. */
export const MOST = 130;

export type Kind = 'kana' | 'great';
export type Mood = 'rise' | 'roam' | 'aim' | 'leap' | 'spent' | 'march';

export interface Foe {
  id: number;
  kind: Kind;
  /** Which letter of the present line it is. */
  ch: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  mood: Mood;
  /** Seconds in this mood. */
  t: number;
  /** Lights that it takes; a small one written with more ink takes two. */
  life: number;
  /** Where it is going to come down. */
  tx: number;
  tz: number;
  /** Its own idea of how near one goes, and round which side. */
  near: number;
  side: number;
  /** 1 just after a light has touched it without undoing it. */
  hit: number;
  row: Row | null;
  /** Its place in the row. */
  nth: number;
}
/** A line of letters that runs across the water, one behind the other. */
export interface Row {
  x: number;
  z: number;
  a: number;
  length: number;
  /** Seconds since it can be seen; before zero it is still being announced. */
  t: number;
  n: number;
}
/** A ring on the water; it must be jumped. */
export interface Ripple {
  x: number;
  z: number;
  r: number;
  t: number;
  passed: boolean;
}
export interface Me {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
}
export type Happening =
  | { is: 'line'; n: number }
  | { is: 'written'; n: number }
  | { is: 'well'; x: number; z: number; kind: Kind }
  | { is: 'row'; row: Row }
  | { is: 'dash'; row: Row }
  | { is: 'aim'; foe: Foe }
  | { is: 'leap'; foe: Foe }
  | { is: 'slam'; foe: Foe }
  | { is: 'cast'; at: { x: number; y: number; z: number }; long: number; foe: number; wide: boolean }
  | { is: 'burst'; x: number; z: number; n: number; wide: boolean }
  | { is: 'freed'; foe: Foe; sung: boolean }
  | { is: 'knock'; foe: Foe }
  | { is: 'broken'; foe: Foe }
  | { is: 'full' }
  | { is: 'song'; x: number; z: number }
  | { is: 'hurt'; x: number; z: number; flames: number; by: 'kana' | 'row' | 'great' | 'ripple' }
  | { is: 'out' }
  | { is: 'over' };

/**
 * For each line of the poem: how many there are at once, how many may come at the visitor at once and how soon after each other,
 * seconds between two wells, the share of letters written with more ink, seconds between two rows, and large letters.
 */
const PLAN = [
  { crowd: 42, bold: 1, every: 1.6, pause: 1.7, bolder: 0, rows: 0, great: 0 },
  { crowd: 56, bold: 2, every: 1.35, pause: 1.5, bolder: 0.1, rows: 9, great: 0 },
  { crowd: 70, bold: 3, every: 1.1, pause: 1.4, bolder: 0.2, rows: 0, great: 1 },
  { crowd: 86, bold: 3, every: 0.9, pause: 1.3, bolder: 0.3, rows: 8, great: 1 },
  { crowd: 102, bold: 4, every: 0.75, pause: 1.1, bolder: 0.4, rows: 7, great: 2 },
];
/** Seconds of the small ones: to aim, in the air, out of breath. */
const AIM = 0.56;
const LEAP = 0.46;
const SPENT = 1;
const REACH = 3.3;
const TOUCH = 0.72;
/** The large ones. */
export const GREAT = { life: 12, r: 2.3, aim: 1.15, spent: 2.4, frees: 6.5 };
/** The rows: seconds of warning, metres per second, metres between two letters. */
export const ROW = { warn: 1.35, speed: 12.5, gap: 1.05, n: 7 };
export const RIPPLE = 9.5;
/** The light: how often, how far, and how wide it bursts. */
export const CAST = { every: 0.34, reach: 12, burst: 0.8, wide: 1.05, fan: 3 };
/** The song: how fast it goes out, and how far. */
export const SING = { speed: 19, r: 15, great: 7 };

export class Swarm {
  foes: Foe[] = [];
  rows: Row[] = [];
  ripples: Ripple[] = [];
  /** The songs that are going out over the water. */
  songs: { x: number; z: number; r: number }[] = [];
  line = 0;
  /** Seconds into the line; negative while everybody breathes in. */
  t = -BREATH;
  time = 0;
  flames = FLAMES;
  guard = 0;
  freed = 0;
  /** Letters gathered for the next song. */
  held = 0;
  over = false;
  readonly news: Happening[] = [];
  private bolts: { t: number; foe: Foe; x: number; z: number; wide: boolean }[] = [];
  private nth = 0;
  private ids = 0;
  private wait = 0;
  private rest = 0;
  private nextRow = 5;
  private cooled = 0;
  private rnd: () => number;

  /** `letters`: how many different letters each line has. `mercy` grows with every defeat. */
  constructor(seed: number, private letters: number[], private mercy = 0) {
    this.rnd = mulberry(seed);
  }

  get plan() {
    return PLAN[min(this.line, LINES - 1)];
  }
  /** How far the present line has got, 0 to 1. */
  get written() {
    return clamp(this.t / LONG);
  }

  private add(kind: Kind, x: number, z: number, more: Partial<Foe> = {}): Foe {
    const { rnd } = this;
    const f: Foe = {
      id: this.ids++, kind, ch: floor(rnd() * this.letters[this.line]), x, y: 0, z, vx: 0, vz: 0, mood: 'rise', t: -0.5 * rnd(), life: kind === 'great' ? GREAT.life : 1 + (rnd() < this.plan.bolder ? 1 : 0),
      tx: x, tz: z, near: 2.3 + 3.6 * rnd() ** 1.5, side: rnd() < 0.5 ? -1 : 1, hit: 0, row: null, nth: 0, ...more,
    };
    this.foes.push(f);
    return f;
  }

  /** A place on the water at a distance from the visitor. */
  private somewhere(me: Me, least: number, most: number) {
    for (let i = 0; i < 40; i++) {
      const a = this.rnd() * PI * 2;
      const r = least + (most - least) * this.rnd();
      const [x, z] = [me.x + sin(a) * r, me.z + cos(a) * r];
      if (hypot(x, z) < FIELD - 2) return { x, z };
    }
    const d = hypot(me.x, me.z) || 1;
    return { x: (-me.x / d) * 6, z: (-me.z / d) * 6 };
  }

  private spawn(dt: number, me: Me) {
    const { plan } = this;
    this.wait -= dt;
    const small = this.foes.filter((f) => f.kind === 'kana').length;
    if (this.t < 0 || this.t > LONG - 2) return;
    // The emptier the water, the sooner they come: whoever is quick meets more of them.
    if (this.wait <= 0 && small < min(plan.crowd, MOST - 12)) {
      const p = this.somewhere(me, 7.5, 15);
      const n = min(MOST - 4 - this.foes.length, 10 + floor(this.rnd() * 6) + this.line);
      this.news.push({ is: 'well', ...p, kind: 'kana' });
      for (let i = 0; i < n; i++) {
        const a = i * 2.4;
        this.add('kana', p.x + sin(a) * 0.52 * i ** 0.6, p.z + cos(a) * 0.52 * i ** 0.6);
      }
      this.wait = plan.pause * (0.5 + 1.5 * (small / plan.crowd) ** 2);
    }
    if (plan.great && this.t > 4 && this.foes.filter((f) => f.kind === 'great').length < plan.great && (this.rest -= dt) <= 0) {
      const p = this.somewhere(me, 9, 13);
      this.news.push({ is: 'well', ...p, kind: 'great' });
      this.add('great', p.x, p.z, { t: 0 });
      this.rest = 5;
    }
    if (plan.rows && this.t > this.nextRow && this.t < LONG - 5) {
      this.nextRow = this.t + plan.rows + (this.mercy ? 2 : 0);
      this.march(me);
    }
  }

  /** A row lines up at the edge, with the visitor in its way. */
  private march(me: Me) {
    const a0 = this.rnd() * PI * 2;
    const [x, z] = [sin(a0) * (FIELD - 0.5), cos(a0) * (FIELD - 0.5)];
    const a = atan2(me.x - x, me.z - z);
    // Straight on until the other edge.
    const b = x * sin(a) + z * cos(a);
    const length = -b + Math.sqrt(max(0, b * b - (x * x + z * z) + FIELD * FIELD));
    const row: Row = { x, z, a, length: max(8, length), t: -ROW.warn, n: ROW.n };
    this.rows.push(row);
    for (let i = 0; i < ROW.n; i++) this.add('kana', x - sin(a) * i * ROW.gap, z - cos(a) * i * ROW.gap, { mood: 'march', row, nth: i, t: 0, ch: i % this.letters[this.line] });
    this.news.push({ is: 'row', row });
  }

  /** One small step of always the same length. */
  step(dt: number, me: Me) {
    if (this.over) return;
    this.time += dt;
    this.guard = max(0, this.guard - dt);
    this.cooled -= dt;
    const before = this.t;
    this.t += dt;
    if (before < 0 && this.t >= 0) this.news.push({ is: 'line', n: this.line });
    if (this.t >= LONG) {
      this.news.push({ is: 'written', n: this.line });
      if (this.line === LINES - 1) {
        // The poem is whole: whatever is left belongs to it.
        this.over = true;
        for (const f of [...this.foes]) this.free(f, true);
        this.rows = [];
        this.ripples = [];
        this.news.push({ is: 'over' });
        return;
      }
      this.line++;
      this.t = -BREATH;
      this.nextRow = 4.5;
      this.rest = 0;
      this.flames = min(FLAMES, this.flames + 1);
    }
    this.spawn(dt, me);
    this.fly(dt);
    this.crowd(dt, me);
    for (const r of this.rows) {
      const waiting = r.t < 0;
      r.t += dt;
      if (waiting && r.t >= 0) this.news.push({ is: 'dash', row: r });
    }
    this.rows = this.rows.filter((r) => r.t * ROW.speed < r.length + ROW.n * ROW.gap);
    for (const w of this.ripples) {
      const old = w.r;
      w.r += RIPPLE * dt;
      w.t += dt;
      const d = hypot(me.x - w.x, me.z - w.z);
      if (w.passed || d > w.r + 0.25 || d < old - 0.35) continue;
      if (me.y < 0.3) this.hurt(w.x, w.z, 'ripple');
      if (d < old) w.passed = true;
    }
    // It loses itself after a while.
    this.ripples = this.ripples.filter((w) => w.r < 11);
    for (const s of this.songs) {
      s.r += SING.speed * dt;
      for (const f of [...this.foes]) {
        const d = hypot(f.x - s.x, f.z - s.z);
        if (d > s.r || d < s.r - SING.speed * dt * 1.5) continue;
        if (f.kind === 'great') this.touch(f, SING.great, true);
        else this.free(f, true);
      }
    }
    this.songs = this.songs.filter((s) => s.r < SING.r);
  }

  private crowd(dt: number, me: Me) {
    const { foes, rnd } = this;
    let bold = foes.filter((f) => f.kind === 'kana' && (f.mood === 'aim' || f.mood === 'leap')).length;
    const most = max(1, this.plan.bold - min(2, this.mercy));
    const calm = this.t < 0;
    for (const f of foes) {
      f.t += dt;
      f.hit = max(0, f.hit - dt * 5);
      const [dx, dz] = [me.x - f.x, me.z - f.z];
      const d = hypot(dx, dz) || 1e-3;
      if (f.mood === 'march') {
        const { row } = f;
        const go = row!.t * ROW.speed - f.nth * ROW.gap;
        const on = row!.t < 0 ? -f.nth * ROW.gap : go;
        f.x = row!.x + sin(row!.a) * on;
        f.z = row!.z + cos(row!.a) * on;
        f.vx = row!.t < 0 ? 0 : sin(row!.a) * ROW.speed;
        f.vz = row!.t < 0 ? 0 : cos(row!.a) * ROW.speed;
        if (row!.t > 0 && hypot(me.x - f.x, me.z - f.z) < TOUCH && me.y < 0.5) this.hurt(f.x, f.z, 'row');
        if (go > row!.length) Object.assign(f, { mood: 'spent', t: -0.5, row: null, vx: f.vx * 0.2, vz: f.vz * 0.2 });
        continue;
      }
      if (f.mood === 'rise') {
        if (f.t > (f.kind === 'great' ? 1.1 : 0.55)) Object.assign(f, { mood: 'roam', t: 0 });
        continue;
      }
      const great = f.kind === 'great';
      if (f.mood === 'roam') {
        // Close, but not on top of the visitor: round and round, each at its own distance.
        const near = great ? 3.2 : calm ? f.near + 2 : f.near;
        const inward = clamp((d - near) * 0.9, -1, 1);
        const round = great ? 0 : f.side * 0.55 * clamp(1.6 - abs(d - near) / 3);
        const v = great ? 1.7 : (d > 9 ? 4.4 : 3) + 0.25 * this.line;
        const [wx, wz] = [((dx / d) * inward + (dz / d) * round) * v, ((dz / d) * inward - (dx / d) * round) * v];
        const k = 1 - Math.exp(-dt * 5);
        f.vx += (wx - f.vx) * k;
        f.vz += (wz - f.vz) * k;
        if (great) {
          if (d < 5.2 && f.t > 0.8 && !calm) {
            Object.assign(f, { mood: 'aim', t: 0 });
            this.news.push({ is: 'aim', foe: f });
          }
        } else if (!calm && bold < most && this.cooled <= 0 && d < REACH + 0.7 && f.t > 0.4 && rnd() < dt * 6) {
          Object.assign(f, { mood: 'aim', t: 0 });
          bold++;
          this.cooled = this.plan.every * (1 + 0.4 * min(3, this.mercy));
          this.news.push({ is: 'aim', foe: f });
        }
      } else if (f.mood === 'aim') {
        const long = great ? GREAT.aim : AIM + 0.1 * min(3, this.mercy);
        f.vx *= Math.exp(-dt * 9);
        f.vz *= Math.exp(-dt * 9);
        // It looks where the visitor is until shortly before.
        if (f.t < long - (great ? 0.45 : 0.22)) {
          const far = min(d, great ? 4.6 : REACH);
          f.tx = f.x + (dx / d) * far;
          f.tz = f.z + (dz / d) * far;
        }
        if (f.t >= long) {
          Object.assign(f, { mood: 'leap', t: 0, vx: (f.tx - f.x) / LEAP, vz: (f.tz - f.z) / LEAP });
          this.news.push({ is: 'leap', foe: f });
        }
      } else if (f.mood === 'leap') {
        const u = min(1, f.t / LEAP);
        f.y = (great ? 2.4 : 1.1) * 4 * u * (1 - u);
        if (!great && u > 0.35 && d < TOUCH && abs(me.y - f.y) < 0.95) this.hurt(f.x, f.z, 'kana');
        if (u >= 1) {
          f.y = 0;
          Object.assign(f, { mood: 'spent', t: 0, vx: 0, vz: 0 });
          if (great) {
            this.news.push({ is: 'slam', foe: f });
            if (d < GREAT.r && me.y < 1.8) this.hurt(f.x, f.z, 'great');
            this.ripples.push({ x: f.x, z: f.z, r: 1.4, t: 0, passed: false });
          }
        }
      } else if (f.mood === 'spent') {
        f.vx *= Math.exp(-dt * 6);
        f.vz *= Math.exp(-dt * 6);
        if (f.t > (great ? GREAT.spent : SPENT)) Object.assign(f, { mood: 'roam', t: 0 });
      }
      f.x += f.vx * dt;
      f.z += f.vz * dt;
      const e = hypot(f.x, f.z);
      if (e > FIELD) {
        f.x *= FIELD / e;
        f.z *= FIELD / e;
      }
    }
    // Nobody stands on anybody else.
    for (let i = 0; i < foes.length; i++) {
      const a = foes[i];
      if (a.mood === 'march' || a.mood === 'leap') continue;
      for (let j = i + 1; j < foes.length; j++) {
        const b = foes[j];
        if (b.mood === 'march' || b.mood === 'leap') continue;
        const least = a.kind === 'great' || b.kind === 'great' ? 1.7 : 0.82;
        const [dx, dz] = [b.x - a.x, b.z - a.z];
        if (abs(dx) > least || abs(dz) > least) continue;
        const d = hypot(dx, dz) || 1e-3;
        if (d >= least) continue;
        const push = ((least - d) / d) * 0.5 * min(1, dt * 14);
        const [ka, kb] = [a.kind === 'great' ? 0.1 : 1, b.kind === 'great' ? 0.1 : 1];
        a.x -= dx * push * ka;
        a.z -= dz * push * ka;
        b.x += dx * push * kb;
        b.z += dz * push * kb;
      }
    }
  }

  private fly(dt: number) {
    for (const b of [...this.bolts]) {
      b.t -= dt;
      if (this.foes.includes(b.foe)) {
        b.x = b.foe.x;
        b.z = b.foe.z;
      }
      if (b.t > 0) continue;
      this.bolts.splice(this.bolts.indexOf(b), 1);
      const r = b.wide ? CAST.wide : CAST.burst;
      let n = 0;
      for (const f of [...this.foes]) {
        if (f.mood === 'rise' && f.t < 0.1) continue;
        if (hypot(f.x - b.x, f.z - b.z) > r + (f.kind === 'great' ? 0.6 : 0)) continue;
        n++;
        this.touch(f, 1, false);
      }
      this.news.push({ is: 'burst', x: b.x, z: b.z, n, wide: b.wide });
    }
  }

  private touch(f: Foe, much: number, sung: boolean) {
    if (!this.foes.includes(f)) return;
    f.life -= much;
    f.hit = 1;
    if (f.life <= 0) this.free(f, sung);
    else this.news.push({ is: 'knock', foe: f });
  }

  private free(f: Foe, sung: boolean) {
    const i = this.foes.indexOf(f);
    if (i < 0) return;
    this.foes.splice(i, 1);
    this.freed++;
    this.news.push({ is: 'freed', foe: f, sung });
    if (!sung && this.held < SONG && ++this.held === SONG) this.news.push({ is: 'full' });
    if (f.kind !== 'great') return;
    // What was written large takes everything around along with it.
    this.news.push({ is: 'broken', foe: f });
    for (const g of [...this.foes]) if (g.kind === 'kana' && hypot(g.x - f.x, g.z - f.z) < GREAT.frees) this.free(g, true);
  }

  /** The visitor throws: the light finds the nearest letter by itself, and every fourth time several of them. */
  cast(me: Me) {
    if (this.over || this.flames <= 0) return false;
    const [ux, uz] = [sin(me.heading), cos(me.heading)];
    const seen = this.foes.map((f) => {
      const [dx, dz] = [f.x - me.x, f.z - me.z];
      const d = hypot(dx, dz) || 1e-3;
      // Rather what lies ahead, and first of all what is about to jump.
      return { f, d, rank: d - 1.6 * ((dx * ux + dz * uz) / d) - (f.mood === 'aim' && f.kind === 'kana' ? 1 : 0) };
    }).filter((q) => q.d < CAST.reach && !(q.f.mood === 'rise' && q.f.t < 0)).sort((a, b) => a.rank - b.rank);
    const wide = ++this.nth % 4 === 0;
    const aims: Foe[] = [];
    for (const { f } of seen) {
      if (aims.length >= (wide ? CAST.fan : 1)) break;
      if (aims.some((g) => hypot(g.x - f.x, g.z - f.z) < CAST.wide * 1.3)) continue;
      // Two lights for the same small letter are one too many.
      if (!wide && f.kind === 'kana' && this.bolts.some((b) => hypot(b.x - f.x, b.z - f.z) < 1)) continue;
      aims.push(f);
    }
    for (const f of aims) {
      const long = 0.16 + 0.013 * hypot(f.x - me.x, f.z - me.z);
      this.bolts.push({ t: long, foe: f, x: f.x, z: f.z, wide });
      this.news.push({ is: 'cast', at: { x: f.x, y: f.kind === 'great' ? 1.5 : 0.5, z: f.z }, long, foe: f.id, wide });
    }
    return true;
  }

  /** The visitor's feet come down: the letters around start back, and if enough have been gathered they become a song. */
  land(me: Me) {
    if (this.over) return;
    for (const f of this.foes) {
      const [dx, dz] = [f.x - me.x, f.z - me.z];
      const d = hypot(dx, dz) || 1e-3;
      if (f.kind === 'great' || f.mood === 'march' || f.mood === 'rise' || d > 2.6) continue;
      Object.assign(f, { mood: 'spent', t: 0.3, y: 0, vx: (dx / d) * 7, vz: (dz / d) * 7 });
    }
    if (this.held < SONG) return;
    this.held = 0;
    this.songs.push({ x: me.x, z: me.z, r: 0 });
    this.guard = max(this.guard, 1);
    this.ripples = [];
    this.news.push({ is: 'song', x: me.x, z: me.z });
  }

  private hurt(x: number, z: number, by: 'kana' | 'row' | 'great' | 'ripple') {
    if (this.guard > 0 || this.flames <= 0 || this.t < 0) return;
    this.guard = 2;
    this.flames--;
    this.news.push({ is: 'hurt', x, z, by, flames: this.flames });
    if (this.flames > 0) return;
    this.over = true;
    this.news.push({ is: 'out' });
  }
}
