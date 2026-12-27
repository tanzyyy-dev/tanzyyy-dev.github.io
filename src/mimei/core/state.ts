import { looksOf, type Looks } from '../beast/looks';
import { looksOf as mine, type Looks as Mine } from '../wear/me';

/** What the museum remembers of a visitor. It never leaves the browser. */
export interface Save {
  v: 1;
  /** Axes of the works that have woken, in order. */
  awake: number[];
  /** Second of the visit at which each of them woke. */
  when: number[];
  done: boolean;
  at: [number, number, number, number];
  /** Flat list of x, z, seconds. */
  path: number[];
  steps: number;
  metres: number;
  seconds: number;
  poem: number[];
  /** Bit per sounded figure of the sand plate. */
  posts: number;
  glass: number[];
  walked: number;
  tree: string;
  started: string;
  /** How often what was sealed has been set free. */
  pup?: number;
  /** What has been met on the floor of the sea, one bit each; missing for whoever has never been there. */
  sea?: number;
  /** The race of the small dog: the quickest time in seconds, how often it was run, and the way of the quickest run. */
  race?: { best: number; runs: number; way: number[] };
  /** The ring of stones: which of them have been heard, one bit each, and the piece wished for in the morning. */
  songs?: { heard: number; tune?: string };
  /** How often the procession of lanterns has been seen to its end. */
  parade?: number;
  /** The scattered writing: the most letters undone in one poem, and how many poems were begun and brought to an end. */
  words?: { best: number; runs: number; whole: number };
  /** The great tree: the quickest climb in seconds, the most dew gathered in one, and how often its top was reached. */
  climb?: { best: number; dew: number; runs: number };
  /** The dream of the small dog: the quickest end in seconds, the fewest blows taken in one, and how often it was dreamt to its end. */
  dream?: { best: number; blows: number; runs: number };
  /** How many mornings the small dog has been let loose on the meadow. */
  romp?: number;
  /** What the small dog looks like, once somebody has changed it. */
  dog?: Looks;
  /** What the visitor wears, once they have changed. */
  me?: Mine;
}

const KEY = 'mimei';
export const blank = (): Save => ({
  v: 1, awake: [], when: [], done: false, at: [0, 103, Math.PI, 0.55], path: [], steps: 0, metres: 0, seconds: 0, poem: [], posts: 0, glass: [], walked: 0, tree: '',
  started: new Date().toISOString(),
});

/**
 * With `#dawn` behind the address the museum opens on the last minutes of the
 * night, so that the finale can be seen again, or on another device. Whatever
 * is remembered of a real visit is neither changed nor forgotten. `#morning`
 * does the same for the time after that, with the small dog already there, and
 * `#dress` leads from there straight into the dressing room. What is put on in
 * that room is kept for whoever has really brought the morning.
 */
const query = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
/** Looking for a fault: whatever is remembered of a real visit is only read. */
export const debugging = query.has('debug');
const wish = typeof location === 'undefined' ? '' : debugging ? ({ finale: '#dawn', morning: '#morning' }[query.get('scene') ?? ''] ?? '') : location.hash;
/** Straight into the dressing room, without the way there. */
export const dressing = wish === '#dress';
export const again = debugging || dressing || wish === '#dawn' || wish === '#morning';
export function evening(s: Save | null, morning = dressing || wish === '#morning'): Save {
  if (debugging && !wish && !morning) return s ?? blank();
  const e = s?.awake.length === 6 && s.path.length ? s : { ...blank(), awake: [1, 2, 3, 4, 5, 6], when: [60, 200, 330, 480, 640, 800], poem: [0, 1, 2, 3, 4], ...stroll() };
  if (morning) return { ...e, done: true, pup: e.pup || 1, at: [2, 21, Math.PI, 1.2] };
  return { ...e, done: false, at: [0, 10.5, Math.PI, 1.2] };
}
/** A walk from the shore through all six works. */
function stroll() {
  const path: number[] = [];
  const legs = [[0, 103], [0, 30]];
  for (let k = 1; k < 7; k++) for (const r of [24, 60, 64, 24]) legs.push([Math.sin((k * Math.PI * 2) / 7) * r, Math.cos((k * Math.PI * 2) / 7) * r]);
  let [x, z, t, metres] = [0, 103, 0, 0];
  for (const [gx, gz] of legs) {
    const far = Math.hypot(gx - x, gz - z);
    const n = Math.max(1, Math.ceil(far / 1.2));
    for (let i = 1; i <= n; i++) path.push(x + ((gx - x) * i) / n + Math.sin((t += 0.6) * 0.7) * 0.35, z + ((gz - z) * i) / n + Math.cos(t * 0.5) * 0.35, t);
    metres += far;
    [x, z] = [gx, gz];
  }
  return { path, seconds: t, metres, steps: Math.round(metres * 1.4) };
}

export function load(): Save | null {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (raw?.v !== 1 || !Array.isArray(raw.awake) || !Array.isArray(raw.path)) return null;
    const s: Save = { ...blank(), ...raw };
    s.awake = s.awake.filter((k, i) => Number.isInteger(k) && k > 0 && k < 7 && s.awake.indexOf(k) === i);
    if (!Array.isArray(s.when)) s.when = [];
    if (!s.at.every(Number.isFinite) || s.path.some((v) => !Number.isFinite(v))) return null;
    const r = s.race;
    if (r && !(r.best > 0 && r.runs > 0 && Array.isArray(r.way) && r.way.length > 5 && r.way.length % 3 === 0 && r.way.every(Number.isFinite))) delete s.race;
    if (s.songs && !Number.isInteger(s.songs.heard)) delete s.songs;
    if (s.words && !(s.words.best >= 0 && s.words.runs > 0 && s.words.whole >= 0)) delete s.words;
    if (s.climb && !(s.climb.best > 0 && s.climb.dew >= 0 && s.climb.runs > 0)) delete s.climb;
    if (s.dream && !(s.dream.best > 0 && s.dream.blows >= 0 && s.dream.runs > 0)) delete s.dream;
    if (s.romp !== undefined && !(Number.isInteger(s.romp) && s.romp > 0)) delete s.romp;
    if (s.dog) s.dog = looksOf(s.dog);
    if (s.me) s.me = mine(s.me);
    return s;
  } catch {
    return null;
  }
}

/** Only the looks of two visits are joined: the rest of the real one stays as it was. */
export function dressed(real: Save | null, s: Save): Save | null {
  return real?.done && real.pup ? { ...real, me: s.me ?? real.me, dog: s.dog ?? real.dog } : null;
}

export function store(s: Save) {
  const keep = dressing ? dressed(load(), s) : again ? null : s;
  if (!keep) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(keep));
  } catch {
    // Private windows may refuse; the visit simply is not remembered.
  }
}

export function forget() {
  if (again) return;
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing to forget.
  }
}

export interface Settings {
  volume: number;
  calm: boolean;
  quality: 'auto' | 'high' | 'low';
  /** Running and jumping have been explained. */
  moves: boolean;
}
export function loadSettings(): Settings {
  const base: Settings = { volume: 0.9, calm: matchMedia('(prefers-reduced-motion: reduce)').matches, quality: 'auto', moves: false };
  try {
    const raw = JSON.parse(localStorage.getItem(`${KEY}-settings`) ?? '{}');
    if (typeof raw.volume === 'number') base.volume = Math.min(1, Math.max(0, raw.volume));
    if (typeof raw.calm === 'boolean') base.calm = raw.calm;
    if (['auto', 'high', 'low'].includes(raw.quality)) base.quality = raw.quality;
    base.moves = raw.moves === true;
  } catch {
    // Defaults are fine.
  }
  return base;
}
export function storeSettings(s: Settings) {
  if (debugging) return;
  try {
    localStorage.setItem(`${KEY}-settings`, JSON.stringify(s));
  } catch {
    // See store().
  }
}

/** The visitor's path: a point per stride, and one more on leaving a resting place. */
export class Trace {
  /** x, z, seconds */
  points: number[];
  version = 0;
  private lx = NaN;
  private lz = NaN;
  constructor(points: number[] = []) {
    this.points = points;
    const n = points.length;
    if (n >= 3) {
      this.lx = points[n - 3];
      this.lz = points[n - 2];
    }
  }
  get count() {
    return this.points.length / 3;
  }
  get end() {
    return this.points.length ? this.points[this.points.length - 1] : 0;
  }
  add(x: number, z: number, seconds: number) {
    const r = (v: number) => Math.round(v * 20) / 20;
    const moved = Math.hypot(x - this.lx, z - this.lz);
    if (moved < 0.55) return;
    if (seconds - this.end > 1.2 && this.points.length) this.points.push(this.lx, this.lz, r(seconds - 0.2));
    // A jump (travelling by the plan) breaks the thread instead of crossing the sea.
    this.points.push(r(x), r(z), r(seconds));
    this.lx = r(x);
    this.lz = r(z);
    this.version++;
    if (this.points.length > 3 * 3600) this.thin();
  }
  private thin() {
    const p = this.points;
    const out: number[] = [];
    for (let i = 0; i < p.length; i += 3) if (i % 6 === 0 || i >= p.length - 3) out.push(p[i], p[i + 1], p[i + 2]);
    this.points = out;
    this.version++;
  }
}
