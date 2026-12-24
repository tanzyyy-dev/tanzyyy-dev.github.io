import { clamp, mix } from '../core/director';
import { mulberry } from '../world/kit';

/**
 * The rules of the encounter, without a picture: what the beast does and when,
 * what touches the visitor, and what the visitor's light undoes. The same code
 * is played by small machines in the tests, so that it stays possible and fair.
 */
export const ARENA = { x: -33, z: 122, r: 23 };
/** One knot for each property of the world, in the order in which they come undone. */
export const KNOTS = 6;
export const FLAMES = 5;

export type Trick = 'paw' | 'paws' | 'fetch' | 'speak' | 'shake' | 'spin' | 'howl' | 'leap' | 'stay';
export type Act = Trick | 'ready' | 'reel' | 'over';

/** The visitor, as far as the fight is concerned. */
export interface Visitor {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
}
/** Something is going to come down here. */
export interface Mark {
  /** `echo` is a print of its paw that rises once more, `leap` the place where all of it comes down. */
  kind: 'paw' | 'word' | 'drop' | 'echo' | 'leap';
  x: number;
  z: number;
  r: number;
  /** Seconds since it can be seen, and until it lands. */
  t: number;
  land: number;
  n: number;
  /** Which way a print points. */
  a?: number;
}
/** A ring that runs outwards over the water; it must be jumped. */
export interface Wave {
  x: number;
  z: number;
  r: number;
  speed: number;
  t: number;
  passed: boolean;
  by: Trick;
}
export type Happening =
  | { is: 'trick'; trick: Trick }
  | { is: 'slam'; x: number; z: number; side: number }
  | { is: 'bark'; mark: Mark }
  | { is: 'landed'; mark: Mark }
  | { is: 'thrown'; marks: Mark[] }
  | { is: 'run' }
  | { is: 'stop' }
  | { is: 'song'; n: number }
  | { is: 'up' }
  | { is: 'burn' }
  | { is: 'open' }
  | { is: 'hit'; open: boolean }
  | { is: 'undone'; knot: number }
  | { is: 'hurt'; by: Trick; x: number; z: number; flames: number }
  | { is: 'out' }
  | { is: 'over' };

const { sin, cos, hypot, atan2, max, min, abs, PI } = Math;
const wrap = (a: number) => atan2(sin(a), cos(a));

/** What is left of a light that meets a knot still closed. */
const CLOSED = 0.12;
/** What makes one encounter harder than another; every list has an entry for each knot. */
export interface Rules {
  flames: number;
  /** How much light every knot takes. */
  strength: number[];
  /** What it can do by then; the first one is new and comes first. */
  tricks: Trick[][];
  /** How many tricks it does in one breath, and only then is it out of it. */
  chain: number[];
  /** Whether the prints of its paws rise a second time. */
  echo: boolean[];
  /** How fast it is at the first knot, how much faster at each further one, and the seconds between two breaths. */
  pace: [number, number];
  breath: [number, number];
}
export const WAKING: Rules = {
  flames: FLAMES,
  strength: [6, 10, 11, 12, 13, 16],
  tricks: [
    ['paw'],
    ['fetch', 'paw'],
    ['speak', 'fetch', 'paw'],
    ['paws', 'speak', 'fetch'],
    ['spin', 'shake', 'paws', 'fetch'],
    ['howl', 'spin', 'speak', 'shake', 'paws', 'fetch'],
  ],
  chain: [1, 1, 1, 1, 1, 1],
  echo: [false, false, false, false, false, false],
  pace: [1, 0.03],
  breath: [0.95, 0.07],
};
/** The small dog dreams of having been large: more in one breath, and two tricks nobody has seen yet. */
export const DREAM: Rules = {
  flames: 3,
  strength: [8, 11, 12, 14, 15, 20],
  tricks: [
    ['leap', 'paw'],
    ['fetch', 'paw', 'leap'],
    ['stay', 'speak', 'fetch', 'paw'],
    ['paws', 'leap', 'speak', 'stay'],
    ['spin', 'shake', 'fetch', 'paws', 'leap'],
    ['howl', 'stay', 'leap', 'spin', 'speak', 'shake', 'paws', 'fetch'],
  ],
  chain: [1, 2, 2, 3, 3, 4],
  echo: [false, true, true, true, true, true],
  pace: [1.08, 0.026],
  breath: [0.8, 0.05],
};
/** Seconds that each letter of a bark flies. */
const FLIGHT = 1.05;
/** Metres per second, on foot and as a ring on the water. */
const SPEED = { run: 23, wave: 10.5, song: 11 };
/** A jump lasts 1.14 s: waves follow each other slowly enough to land in between. */
const BETWEEN = 1.55;
/** Metres around a paw that comes down, and seconds until the first one does. */
const PAW = 2.25;
/** The trick that a mark belongs to. */
const BY: Record<Mark['kind'], Trick> = { paw: 'paw', echo: 'paw', word: 'speak', drop: 'shake', leap: 'leap' };
const RAISED = 1.05;
/** Off the water, coming down, metres around the place where it does. */
const LEAP = { off: 0.8, down: 2.9, r: 3.3, still: 0.85, pace: 5.5 };
/** Seconds until the sea burns, for how long, metres of the circle that does not, and how fast that wanders off. */
const STAY = { burn: 1.5, stand: 2.2, end: 4.3, r: 1.9, pace: 2.0 };

export class Fight {
  x = ARENA.x;
  z = ARENA.z + 9;
  heading = PI;
  vx = 0;
  vz = 0;
  turning = 0;
  act: Act = 'ready';
  /** Seconds into the act, in the beast's own time, and what is done of it: blows, runs, words, rings. */
  t = 0;
  step = 0;
  time = 0;
  /** Knots undone so far, and what is left of the present one. */
  stage = 0;
  left: number;
  flames: number;
  /** Blows taken, over all of it. */
  blows = 0;
  /** Metres above the water. */
  y = 0;
  /** The only place that does not burn, and how far the fire is on its way (1: it burns). */
  calm: { x: number; z: number; r: number; near: number } | null = null;
  /** The knot lies bare for this many seconds. */
  open = 0;
  /** Nothing can touch the visitor for this long after a blow. */
  guard = 0;
  marks: Mark[] = [];
  waves: Wave[] = [];
  /** The way it is going to run: start, direction, length, how far it has got. */
  lane: { x: number; z: number; a: number; length: number; done: number; from: number } | null = null;
  /** What the picture has to know about the present act. */
  side = 0;
  down = 0;
  way = 1;
  beats: number[] = [];
  readonly news: Happening[] = [];
  private wait = 1.6;
  private bag: Trick[] = [];
  private last: Trick | null = null;
  private aim = { x: 0, z: 0 };
  private rnd: () => number;

  /** `mercy` grows with every defeat: it slows the beast and loosens the knots. */
  constructor(seed: number, private letters: number, private mercy = 0, stage = 0, readonly rules = WAKING) {
    this.rnd = mulberry(seed);
    this.flames = rules.flames;
    this.stage = stage;
    this.left = this.strength;
  }

  get strength() {
    return this.rules.strength[min(this.stage, KNOTS - 1)] * (1 - 0.13 * min(3, this.mercy));
  }
  private get pace() {
    return (this.rules.pace[0] + this.rules.pace[1] * this.stage) * (1 - 0.08 * min(3, this.mercy));
  }

  /** A place in the beast's own space, in the world. */
  private at(x: number, z: number) {
    const [c, s] = [cos(this.heading), sin(this.heading)];
    return { x: this.x + x * c + z * s, z: this.z - x * s + z * c };
  }
  /** And the other way round. */
  local(x: number, z: number): [number, number] {
    const [c, s] = [cos(this.heading), sin(this.heading)];
    const [dx, dz] = [x - this.x, z - this.z];
    return [dx * c - dz * s, dx * s + dz * c];
  }
  private inside(x: number, z: number, edge: number) {
    const [dx, dz] = [x - ARENA.x, z - ARENA.z];
    const d = hypot(dx, dz);
    const most = ARENA.r - edge;
    return d > most ? { x: ARENA.x + (dx / d) * most, z: ARENA.z + (dz / d) * most } : { x, z };
  }

  private begin(act: Act) {
    this.act = act;
    this.t = this.step = 0;
    this.open = 0;
    this.lane = null;
    this.vx = this.vz = this.y = this.pull = 0;
    this.calm = null;
    // The picture asks for these before the act has taken its first step.
    const row = (count: number, first: number, gap: number) => Array.from({ length: count }, (_, i) => first + i * gap);
    this.beats = act === 'speak' ? row(this.letters, 0.75, this.letters > 3 ? 0.46 : 0.58) : act === 'howl' ? row(3, 1.15, BETWEEN * 1.08) : [0];
    this.down = RAISED;
    if (act !== 'ready' && act !== 'reel' && act !== 'over') this.news.push({ is: 'trick', trick: act });
  }

  private choose(): Trick {
    const all = this.rules.tricks[min(this.stage, KNOTS - 1)];
    if (!this.bag.length) {
      this.bag = [...all];
      if (this.fresh) this.fresh = false;
      else {
        for (let i = this.bag.length - 1; i > 0; i--) {
          const j = Math.floor(this.rnd() * (i + 1));
          [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]];
        }
        if (this.bag.length > 1 && this.bag[0] === this.last) this.bag.push(this.bag.shift()!);
      }
    }
    return (this.last = this.bag.shift()!);
  }
  private fresh = true;

  /** Turn towards a place, no faster than this many radians per second. */
  private turnTo(x: number, z: number, most: number, dt: number) {
    const d = wrap(atan2(x - this.x, z - this.z) - this.heading);
    const w = clamp(d * 4, -most, most);
    this.turning = w;
    this.heading += w * dt;
    return abs(d);
  }

  update(dt: number, me: Visitor) {
    this.time += dt;
    this.guard = max(0, this.guard - dt);
    const own = dt * this.pace;
    this.t += own;
    this.turning = 0;
    if (this.open > 0) {
      this.open = max(0, this.open - dt);
      if (!this.open) this.rest();
    }
    const [x0, z0] = [this.x, this.z];

    switch (this.act) {
      case 'ready': this.ready(own, me); break;
      case 'paw':
      case 'paws': this.paw(own, me, this.act === 'paws' ? 2 : 1); break;
      case 'fetch': this.fetch(own, me); break;
      case 'speak': this.speak(own, me); break;
      case 'shake': this.shake(me); break;
      case 'spin': this.spin(own, me); break;
      case 'howl': this.howl(own, me); break;
      case 'leap': this.leap(own, me); break;
      case 'stay': this.stay(own, me); break;
      case 'reel':
        if (this.t > 2.7) this.rest(0.5);
        break;
      case 'over': break;
    }
    const p = this.inside(this.x, this.z, 4);
    this.x = p.x;
    this.z = p.z;
    if (dt > 0) {
      this.vx = (this.x - x0) / dt;
      this.vz = (this.z - z0) / dt;
    }

    for (const w of this.waves) {
      const before = w.r;
      w.r += w.speed * dt;
      w.t += dt;
      const d = hypot(me.x - w.x, me.z - w.z);
      if (!w.passed && d < w.r + 0.25 && d > before - 0.35) {
        if (me.y < 0.32) this.hurt(w.by, w.x, w.z);
        else if (d < before) w.passed = true;
      }
    }
    this.waves = this.waves.filter((w) => w.r < ARENA.r * 2);
    for (const m of [...this.marks]) {
      m.t += dt;
      if (m.kind === 'paw' || m.kind === 'leap' || m.t < m.land) continue;
      this.marks.splice(this.marks.indexOf(m), 1);
      this.news.push({ is: 'landed', mark: m });
      const by = BY[m.kind];
      if (hypot(me.x - m.x, me.z - m.z) < m.r + 0.1 && me.y < 2) this.hurt(by, m.x, m.z);
      if (m.kind === 'echo') this.waves.push({ x: m.x, z: m.z, r: 1.6, speed: SPEED.wave, t: 0, passed: false, by });
    }
  }

  /** Get the breath back; `extra` seconds longer than usual. */
  private rest(extra = 0) {
    this.begin('ready');
    const [first, less] = this.rules.breath;
    this.wait = first - less * this.stage + extra + 0.25 * min(3, this.mercy);
    this.row = 0;
  }
  /** Tricks done in this breath. */
  private row = 0;
  /** Whether it is going to be out of breath after this one. */
  private get spent() {
    return this.row + 1 >= this.rules.chain[min(this.stage, KNOTS - 1)] - (this.mercy > 1 ? 1 : 0);
  }
  private get echoes() {
    return this.spent && this.rules.echo[min(this.stage, KNOTS - 1)];
  }
  /** Out of breath: the knot lies bare. Unless it has breath left for one more. */
  private tire(seconds: number) {
    if (this.open > 0) return;
    if (!this.spent) {
      this.row++;
      this.begin(this.choose());
      return;
    }
    this.open = seconds + 0.3 * min(3, this.mercy);
    this.news.push({ is: 'open' });
  }

  private ready(dt: number, me: Visitor) {
    this.turnTo(me.x, me.z, 1.7, dt);
    const d = hypot(me.x - this.x, me.z - this.z);
    const v = d > 11 ? min(6, (d - 11) * 2) : d < 6.5 ? -3.2 : 0;
    this.x += sin(this.heading) * v * dt;
    this.z += cos(this.heading) * v * dt;
    if (this.t > this.wait && abs(wrap(atan2(me.x - this.x, me.z - this.z) - this.heading)) < 0.7) this.begin(this.choose());
  }

  private paw(dt: number, me: Visitor, times: number) {
    const n = this.step;
    if (n >= times) {
      // Two prints take their time to rise: it is out of breath until they have.
      if (this.t > this.down + 0.3) this.tire(times > 1 && this.echoes ? 3.1 : 2.35);
      return;
    }
    const up = n ? BETWEEN - 0.12 : RAISED;
    const start = this.beats[0];
    this.down = start + up;
    if (n === 0 && this.t < dt * 1.5) this.side = this.local(me.x, me.z)[0] < 0 ? 1 : 0;
    const free = this.down - (n ? 0.4 : 0.55 - 0.03 * this.stage) - 0.05 * min(3, this.mercy);
    if (this.t < free) {
      // It comes close enough, and follows the visitor with its paw, a little late.
      this.turnTo(me.x, me.z, 1.9, dt);
      const [lx, lz] = this.local(me.x, me.z);
      const go = clamp((lz - 6.6) * 3, -4, 13);
      this.x += sin(this.heading) * go * dt;
      this.z += cos(this.heading) * go * dt;
      const k = this.t < start + 0.1 ? 1 : 1 - Math.exp(-dt * 7);
      this.aim.x += (clamp(lx, -3.2, 3.2) - this.aim.x) * k;
      this.aim.z += (clamp(lz, 4.4, 8.2) - this.aim.z) * k;
    }
    const over = this.at(this.aim.x, this.aim.z);
    const m = this.inside(over.x, over.z, 0.5);
    let mark = this.marks.find((q) => q.kind === 'paw');
    if (!mark) this.marks.push((mark = { kind: 'paw', x: m.x, z: m.z, r: PAW, t: 0, land: up / this.pace, n }));
    mark.x = m.x;
    mark.z = m.z;
    if (this.t < this.down) return;
    this.marks = this.marks.filter((q) => q !== mark);
    this.news.push({ is: 'slam', x: m.x, z: m.z, side: this.side });
    if (hypot(me.x - m.x, me.z - m.z) < PAW && me.y < 2) this.hurt(this.act as Trick, this.x, this.z);
    this.waves.push({ x: m.x, z: m.z, r: 1.6, speed: SPEED.wave, t: 0, passed: false, by: this.act as Trick });
    // The prints rise in the same order and at the same distance after the last blow, while it is out of breath:
    // whoever only thinks of throwing is caught by them. Between two tricks nobody could jump all of it.
    if (this.echoes) this.marks.push({ kind: 'echo', x: m.x, z: m.z, r: PAW, t: 0, land: ((BETWEEN + 0.05) * times) / this.pace, n, a: this.heading });
    this.step++;
    if (this.step < times) {
      this.side = 1 - this.side;
      this.beats = [this.down + 0.12];
    }
  }
  /** The paw's goal in the beast's own space, for the picture. */
  get reach(): [number, number] {
    return [this.aim.x, this.aim.z];
  }
  /** Seconds since this paw began to rise. */
  get lifted() {
    return this.t - this.beats[0];
  }

  private fetch(dt: number, me: Visitor) {
    const times = this.stage >= 4 ? 2 : 1;
    if (this.step >= times) {
      if (this.t > 0.75) this.tire(2.5);
      return;
    }
    const bow = this.step ? 0.8 : 1.15;
    if (this.t < bow) {
      if (this.t < bow - 0.3) this.turnTo(me.x, me.z, this.step ? 5 : 2.6, dt);
      // Up to the far edge, along the present heading.
      const [ux, uz] = [sin(this.heading), cos(this.heading)];
      const [ox, oz] = [this.x - ARENA.x, this.z - ARENA.z];
      const b = ox * ux + oz * uz;
      const most = ARENA.r - 4;
      const length = -b + Math.sqrt(max(0, b * b - (ox * ox + oz * oz) + most * most));
      this.lane = { x: this.x, z: this.z, a: this.heading, length, done: 0, from: bow };
      return;
    }
    const lane = this.lane!;
    if (lane.done === 0) this.news.push({ is: 'run' });
    const v = min(SPEED.run, 5 + (this.t - bow) * 75);
    lane.done = min(lane.length, lane.done + v * dt);
    this.x = lane.x + sin(lane.a) * lane.done;
    this.z = lane.z + cos(lane.a) * lane.done;
    const [lx, lz] = this.local(me.x, me.z);
    if (abs(lx) < 1.95 && lz > -3.6 && lz < 5.8 && me.y < 3.2) this.hurt('fetch', this.x - cos(lane.a) * lx, this.z + sin(lane.a) * lx);
    if (lane.done < lane.length) return;
    this.news.push({ is: 'stop' });
    this.lane = null;
    this.step++;
    this.t = this.step < times ? -0.35 : 0;
  }

  private speak(dt: number, me: Visitor) {
    const count = this.letters;
    if (this.t < this.beats[count - 1]) this.turnTo(me.x, me.z, 1.7, dt);
    while (this.step < count && this.t >= this.beats[this.step]) {
      // Where the visitor is going to be, more or less.
      const a = this.rnd() * PI * 2;
      const off = this.step ? 0.4 + this.rnd() * 0.9 : 0;
      const p = this.inside(me.x + me.vx * 0.5 + sin(a) * off, me.z + me.vz * 0.5 + cos(a) * off, 1.4);
      const mark: Mark = { kind: 'word', ...p, r: 1.55, t: 0, land: FLIGHT / this.pace, n: this.step };
      this.marks.push(mark);
      this.news.push({ is: 'bark', mark });
      this.step++;
    }
    if (this.t > this.beats[count - 1] + FLIGHT + 0.15) this.tire(2.3);
  }

  private shake(me: Visitor) {
    const LENGTH = Fight.shakes;
    if (this.step === 0 && this.t > 0.55) {
      this.step = 1;
      const made: Mark[] = [];
      // Never so close together that nobody fits between them.
      for (let i = 0; i < 400 && made.length < 24; i++) {
        const near = made.length < 5;
        const a = this.rnd() * PI * 2;
        const r = near ? 0.5 + this.rnd() * 3.4 : 5.5 + this.rnd() * 15;
        const from = near ? me : this;
        const [x, z] = [from.x + sin(a) * r, from.z + cos(a) * r];
        if (hypot(x - ARENA.x, z - ARENA.z) > ARENA.r - 1 || hypot(x - this.x, z - this.z) < 4) continue;
        if (made.some((m) => hypot(m.x - x, m.z - z) < 3.3)) continue;
        made.push({ kind: 'drop', x, z, r: 1.12, t: 0, land: (1.0 + this.rnd() * 1.1) / this.pace, n: made.length });
      }
      this.marks.push(...made);
      this.news.push({ is: 'thrown', marks: made });
    }
    if (this.t > LENGTH + 0.85) this.tire(2.0);
  }
  static readonly shakes = 2.0;

  private spin(dt: number, me: Visitor) {
    const LENGTH = Fight.spins;
    if (this.step === 0) {
      this.step = 1;
      this.way = this.rnd() < 0.5 ? -1 : 1;
    }
    if (this.t < 0.85) {
      this.turnTo(me.x, me.z, 1.2, dt);
      return;
    }
    if (this.t < LENGTH) {
      const k = clamp((this.t - 0.85) / 0.5) * clamp((LENGTH - this.t) / 0.25);
      this.turning = this.way * 7.2 * k;
      this.heading += this.turning * dt;
      const [dx, dz] = [me.x - this.x, me.z - this.z];
      const d = hypot(dx, dz) || 1;
      this.x += (dx / d) * 4.3 * k * dt;
      this.z += (dz / d) * 4.3 * k * dt;
      // The wind of it draws the visitor closer.
      this.pull = 2.0 * k * clamp((16 - d) / 6);
      if (d < 4.7 && me.y < 3 && k > 0.4) this.hurt('spin', this.x, this.z);
      return;
    }
    this.pull = 0;
    this.tire(3.3);
  }
  static readonly spins = 4.2;
  /** Metres per second at which the visitor is drawn towards the beast. */
  pull = 0;

  private howl(dt: number, me: Visitor) {
    if (this.t < 1) this.turnTo(me.x, me.z, 1.6, dt);
    const n = this.beats.filter((b) => b <= this.t).length;
    while (this.step < n) {
      this.waves.push({ x: this.x, z: this.z, r: 2, speed: SPEED.song, t: 0, passed: false, by: 'howl' });
      this.news.push({ is: 'song', n: this.step });
      this.step++;
    }
    if (this.t > this.beats[2] + 1.5) this.tire(2.5);
  }

  /** Out of sight, and down again where the visitor is by then. */
  private leap(dt: number, me: Visitor) {
    const { off, down, r, still, pace } = LEAP;
    if (this.step === 2) {
      if (this.t > down + 0.75) this.tire(2.4);
      return;
    }
    if (this.t < off) {
      this.turnTo(me.x, me.z, 2, dt);
      return;
    }
    let mark = this.marks.find((q) => q.kind === 'leap');
    if (!mark) {
      this.step = 1;
      this.news.push({ is: 'up' });
      this.marks.push((mark = { kind: 'leap', x: this.x, z: this.z, r, t: 0, land: (down - off) / this.pace, n: 0 }));
    }
    const u = clamp((this.t - off) / (down - off));
    this.y = 21 * (u < 0.5 ? 1 - (1 - 2 * u) ** 2 : 1 - (2 * u - 1) ** 3);
    // Its shadow hurries after the visitor, and stays where it is shortly before the end.
    if (this.t < down - still) {
      const p = this.inside(me.x, me.z, 4.2);
      const [dx, dz] = [p.x - mark.x, p.z - mark.z];
      const d = hypot(dx, dz);
      const go = min(d, pace * (1 + 0.18 * max(0, d - 4)) * dt);
      if (d > 1e-6) {
        mark.x += (dx / d) * go;
        mark.z += (dz / d) * go;
      }
    }
    const k = 1 - Math.exp(-dt * 6);
    this.x += (mark.x - this.x) * k;
    this.z += (mark.z - this.z) * k;
    if (this.t < down) return;
    this.marks = this.marks.filter((q) => q !== mark);
    [this.x, this.z, this.y] = [mark.x, mark.z, 0];
    this.step = 2;
    this.news.push({ is: 'slam', x: mark.x, z: mark.z, side: 2 });
    if (hypot(me.x - mark.x, me.z - mark.z) < r && me.y < 3) this.hurt('leap', mark.x, mark.z);
    this.waves.push({ x: mark.x, z: mark.z, r: 1.2, speed: SPEED.wave, t: 0, passed: false, by: 'leap' });
  }
  static readonly leaps = LEAP;

  /** All of the sea is going to burn but for a circle around the visitor, and after a while that goes for a walk. */
  private stay(dt: number, me: Visitor) {
    const { burn, stand, end, r, pace } = STAY;
    if (this.open > 0) return;
    if (!this.calm) {
      const p = this.inside(me.x, me.z, 4);
      this.calm = { ...p, r, near: 0 };
      // Away from the beast's feet and from the edge, whichever way that is.
      this.drift = atan2(ARENA.x - p.x, ARENA.z - p.z) + (this.rnd() < 0.5 ? -1 : 1) * (0.7 + 0.5 * this.rnd());
      this.way = this.rnd() < 0.5 ? -1 : 1;
    }
    this.turnTo(me.x, me.z, 1.2, dt);
    const { calm } = this;
    calm.near = clamp(this.t / burn);
    if (this.t > stand && this.t < end) {
      this.drift += this.way * 0.45 * dt;
      const go = pace * clamp((this.t - stand) / 0.5) * dt;
      Object.assign(calm, this.inside(calm.x + sin(this.drift) * go, calm.z + cos(this.drift) * go, 2.4));
    }
    if (this.step === 0 && this.t >= burn) {
      this.step = 1;
      this.news.push({ is: 'burn' });
    }
    if (this.step === 1 && hypot(me.x - calm.x, me.z - calm.z) > r + 0.15) this.hurt('stay', me.x + (me.x - calm.x), me.z + (me.z - calm.z));
    if (this.t < end) return;
    this.calm = null;
    this.tire(2.2);
  }
  static readonly stays = STAY;
  private drift = 0;

  private hurt(by: Trick, x: number, z: number) {
    if (this.guard > 0 || this.act === 'reel' || this.act === 'over' || this.flames <= 0) return;
    this.guard = 1.7;
    this.flames--;
    this.blows++;
    this.news.push({ is: 'hurt', by, x, z, flames: this.flames });
    if (this.flames <= 0) this.news.push({ is: 'out' });
  }

  /** The visitor's light has reached the knot. */
  strike() {
    if (this.act === 'reel' || this.act === 'over' || this.flames <= 0 || this.y > 1) return;
    const open = this.open > 0;
    this.news.push({ is: 'hit', open });
    this.left -= open ? 1 : CLOSED;
    if (this.left > 1e-6) return;
    this.news.push({ is: 'undone', knot: this.stage });
    this.stage++;
    this.marks = [];
    this.waves = [];
    this.bag = [];
    this.fresh = true;
    this.pull = this.row = 0;
    this.flames = min(this.rules.flames, this.flames + 1);
    this.guard = max(this.guard, 1);
    this.left = this.strength;
    if (this.stage >= KNOTS) {
      this.begin('over');
      this.news.push({ is: 'over' });
    } else this.begin('reel');
  }
}

/** Speed at which the visitor is pulled at this place. */
export function pulled(f: Fight, x: number, z: number): [number, number] {
  if (!f.pull) return [0, 0];
  const [dx, dz] = [f.x - x, f.z - z];
  const d = hypot(dx, dz) || 1;
  const k = f.pull * mix(0, 1, clamp(d / 3));
  return [(dx / d) * k, (dz / d) * k];
}
