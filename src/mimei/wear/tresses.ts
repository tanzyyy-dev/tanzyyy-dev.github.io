import { clamp } from '../core/director';
import { mulberry } from '../world/kit';
import type { Looks } from './me';

/**
 * Hairstyles. Every lock starts where one of her own hairs starts and finds its
 * way over the head step by step. Metres from the middle between the eyes: x is
 * her left, y up, z forwards.
 */
const { sin, cos, PI, hypot, floor, max, min, abs, atan2, asin, sqrt } = Math;
type P = [number, number, number];
export interface Tresses {
  /** Places of all knots, lock after lock. */
  knot: Float32Array;
  /** How much of the sky each knot sees, 0 to 255. */
  glow: Uint8Array;
  knots: number;
  /** Half the width of a lock. */
  wide: number;
}
const step = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const unit = (v: P): P => {
  const l = hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** The middle of the skull, and how far the skin is from it in every direction. */
const C: P = [0, 0, -0.085];
const [ACROSS, UP] = [72, 44];
export type Skull = (p: P) => number;
/** The face has no back to its head: there the roots of her hair say where the skin is. `cap` closes it. */
export function skull(at: ArrayLike<number>, tri: ArrayLike<number>, own: Tresses) {
  const size = ACROSS * UP;
  const far = new Float32Array(size);
  for (let i = 0; i < tri.length; i += 3) {
    const [a, b, c] = [tri[i] * 3, tri[i + 1] * 3, tri[i + 2] * 3];
    // Below the jaw there is the neck, which keeps nothing away.
    if (min(at[a + 1], at[b + 1], at[c + 1]) < -0.112) continue;
    // Hair goes behind the ears.
    if (max(abs(at[a]), abs(at[b]), abs(at[c])) > 0.081) continue;
    for (let u = 0; u <= 4; u++) for (let v = 0; v <= 4 - u; v++) {
      const w = 4 - u - v;
      const p = [0, 1, 2].map((k) => (at[a + k] * u + at[b + k] * v + at[c + k] * w) / 4 - C[k]) as P;
      const r = hypot(...p);
      const n = cell(p, r);
      far[n] = max(far[n], r);
    }
  }
  const skin = far.slice();
  const sum = new Float32Array(size);
  const many = new Float32Array(size);
  for (let i = 0; i < own.knot.length; i += own.knots * 3) {
    const p: P = [own.knot[i] - C[0], own.knot[i + 1] - C[1], own.knot[i + 2] - C[2]];
    const r = hypot(...p);
    const n = cell(p, r);
    sum[n] += r;
    many[n]++;
  }
  for (let n = 0; n < size; n++) if (!far[n] && many[n]) far[n] = sum[n] / many[n];
  const near = (from: Float32Array, i: number, j: number) => [from[((i + 1) % ACROSS) + ACROSS * j], from[((i + ACROSS - 1) % ACROSS) + ACROSS * j], from[i + ACROSS * min(UP - 1, j + 1)], from[i + ACROSS * max(0, j - 1)]].filter(Boolean);
  // Close what nothing has touched, then make the closed part even.
  for (let pass = 0; pass < 30; pass++) {
    const was = far.slice();
    for (let j = 0; j < UP; j++) for (let i = 0; i < ACROSS; i++) {
      const n = i + ACROSS * j;
      if (pass < 24 ? was[n] : skin[n]) continue;
      const all = near(was, i, j);
      if (pass >= 24) all.push(was[n]);
      if (all.length) far[n] = all.reduce((q, r) => q + r, 0) / all.length;
    }
  }
  const pick: Skull = (p) => {
    const d: P = [p[0] - C[0], p[1] - C[1], p[2] - C[2]];
    const r = hypot(...d) || 1e-6;
    const x = (atan2(d[0], d[2]) / (2 * PI) + 0.5) * ACROSS - 0.5;
    const y = clamp((asin(d[1] / r) / PI + 0.5) * UP - 0.5, 0, UP - 1.001);
    const [i, j] = [floor(x), floor(y)];
    const f = (a: number, b: number) => far[((i + a + ACROSS) % ACROSS) + ACROSS * (j + b)];
    const [s, t] = [x - i, y - j];
    return (f(0, 0) * (1 - s) + f(1, 0) * s) * (1 - t) + (f(0, 1) * (1 - s) + f(1, 1) * s) * t;
  };
  const cap = { at: [] as number[], normal: [] as number[], tri: [] as number[], tone: [] as number[] };
  const [m, k] = [48, 26];
  for (let j = 0; j <= k; j++) for (let i = 0; i <= m; i++) {
    const [a, b] = [(i / m) * 2 * PI, -0.98 + (j / k) * (PI / 2 + 0.98)];
    const d: P = [sin(a) * cos(b), sin(b), cos(a) * cos(b)];
    // In front it dives under the forehead, at the ears behind them.
    const r = pick([C[0] + d[0], C[1] + d[1], C[2] + d[2]]) * (0.985 - 0.30 * step(0.10, 0.45, d[2] - 0.55 * max(0, d[1])) - 0.40 * step(0.22, 0.45, -d[1]) * step(-0.80, -0.55, d[2]));
    cap.at.push(C[0] + d[0] * r, C[1] + d[1] * r, C[2] + d[2] * r);
    cap.normal.push(...d);
    cap.tone.push(0.8, 2);
    if (i < m && j < k) {
      const n = i + (m + 1) * j;
      cap.tri.push(n, n + 1, n + m + 2, n, n + m + 2, n + m + 1);
    }
  }
  // The face has no nape either.
  const rows = [[-0.045, 0.054, 0.056, -0.074], [-0.085, 0.043, 0.044, -0.076], [-0.130, 0.042, 0.043, -0.077], [-0.155, 0.045, 0.048, -0.082], [-0.180, 0.066, 0.054, -0.094], [-0.205, 0.086, 0.058, -0.104]];
  const first = cap.at.length / 3;
  rows.forEach(([y, rx, rz, z], j) => {
    for (let i = 0; i <= 16; i++) {
      const a = PI * (0.56 + (i / 16) * 0.88);
      cap.at.push(sin(a) * rx, y, z + cos(a) * rz);
      cap.normal.push(...unit([sin(a) / rx, j > 2 ? 9 : 0, cos(a) / rz]));
      cap.tone.push(0.85, -1);
      if (i < 16 && j) {
        const n = first + i + 17 * j;
        cap.tri.push(n, n + 1, n - 17, n + 1, n - 16, n - 17);
      }
    }
  });
  return { far: pick, cap };
}
function cell(p: P, r: number) {
  return min(ACROSS - 1, floor((atan2(p[0], p[2]) / (2 * PI) + 0.5) * ACROSS)) + ACROSS * min(UP - 1, floor((asin(p[1] / (r || 1)) / PI + 0.5) * UP));
}

interface Lock {
  root: P;
  /** 0 lies on the skin, 1 is the outermost. */
  u: number;
  /** Something of its own. */
  a: number;
  b: number;
}
interface Way {
  /** Where it wants to go from here, after `s` metres. */
  to(p: P, s: number, l: Lock): P;
  /** Distance from the skin there. */
  lift(s: number, l: Lock, p: P): number;
  long(l: Lock): number;
  /** It is cut off here. */
  end?(p: P, l: Lock): boolean;
  /** 0 is only pushed out of the head, 1 lies on it all the way. */
  cling?: number;
  /** Below the jaw it hangs free instead of following the throat. */
  free?: boolean;
}

const KNOTS = 14;
/** The knot at the back of the head, and where a braid begins. */
export const BUN: P = [0, 0.046, -0.172];
const NAPE: P = [0, -0.078, -0.130];
/** Combed back: from the forehead over the top first, not across the face. */
const back = (p: P, to: P): P => {
  const front = step(-0.10, -0.045, p[2]);
  const d = unit([to[0] - p[0], to[1] - p[1], to[2] - p[2]]);
  return [d[0] * (1 - front) + front * p[0] * 5, d[1] * (1 - front) + front * 0.25 * step(0.02, 0.07, p[1]), d[2] * (1 - front) - front];
};

const WAYS: Record<Exclude<Looks['hair'], 'own' | Long>, Way> = {
  /** To the jaw, with a fringe over the brows. */
  bob: {
    to(p, s, { root, a }) {
      if (fringe(root)) return [root[0] * 1.6 + (a - 0.5) * 0.10, -1, p[2] < 0.010 && s < 0.05 ? 1.5 : 0.05];
      const side = root[0] || a - 0.5;
      const out = step(0.09, 0.0, abs(p[0]));
      const tuck = step(-0.055, -0.10, p[1]);
      return [Math.sign(side) * (1.5 * out * step(0.02, 0.07, p[1]) + 0.10 - 0.55 * tuck), -1, -0.10 + 0.45 * step(-0.02, -0.09, p[1]) * step(-0.16, -0.06, p[2]) + (a - 0.5) * 0.12];
    },
    lift: (s, { u, root }, p) => (fringe(root) ? 0.004 + 0.007 * u : 0.004 + 0.012 * u * step(0, 0.03, s) + 0.014 * step(0.05, 0.075, abs(p[0])) * step(0.05, 0.02, p[1]) + 0.006 * step(-0.02, -0.07, p[1])),
    long: ({ root, a }) => (fringe(root) ? 0.082 + 0.012 * a : 0.30),
    end: (p, { root, a }) => p[1] < (fringe(root) ? 0.022 + 0.008 * a + 0.10 * abs(p[0]) : -0.098 - 0.012 * a + 0.08 * max(0, -0.10 - p[2])),
  },
  /** Cut close at the nape, loose above. */
  short: {
    to(p, s, { root, a, b }) {
      const x = p[0] - 0.02;
      const z = p[2] + 0.125;
      const l = hypot(x, z) + 0.02;
      const low = step(0.075, 0.02, p[1]);
      const front = step(-0.075, -0.02, root[2]) * step(0.02, 0.06, root[1]);
      return [(x / l) * 0.8 * (1 - front) + (a - 0.5) * 0.7 + front * (0.95 + 0.5 * a), -0.55 - 1.0 * low - 6 * s, (z / l) * (1 - 0.8 * low) + (b - 0.5) * 0.5 - 0.7 * low * step(0.03, -0.03, root[2])];
    },
    lift: (s, { u, a }, p) => 0.002 + (0.011 * u + 0.006 * a * u) * step(0, 0.02, s) * (0.25 + 0.75 * step(-0.03, 0.05, p[1])),
    long: ({ root, a }) => (0.026 + 0.050 * step(-0.02, 0.07, root[1])) * (0.75 + 0.5 * a),
    cling: 0.4,
    end: (p, { a }) => (p[2] > -0.015 && p[1] < 0.036 + 0.012 * a) || (p[2] > -0.085 && p[1] < 0.004 - 0.012 * a) || p[1] < -0.066,
  },
  /** Combed back and tied to a knot. */
  up: {
    to: (p) => back(p, BUN),
    lift: (s, { u }) => 0.0025 + 0.0085 * u * step(0, 0.03, s),
    long: () => 0.40,
    end: (p) => hypot(p[0] - BUN[0], p[1] - BUN[1], p[2] - BUN[2]) < 0.026,
    cling: 0.8,
  },
  /** Combed to the nape, and braided from there. */
  braid: {
    to: (p) => back(p, NAPE),
    lift: (s, { u }) => 0.003 + 0.010 * u * step(0, 0.03, s),
    long: () => 0.42,
    end: (p) => hypot(p[0] - NAPE[0], p[1] - NAPE[1], p[2] - NAPE[2]) < 0.017,
    cling: 0.75,
  },
};
/** Parted over her right eye: from there it runs along the forehead to both sides, longer the further it goes. */
const PART = -0.026;
const SWEPT: Way = {
  to(p, s, { root, a }) {
    const side = root[0] < PART ? -1 : 1;
    const away = abs(p[0] - PART);
    return [side * (1.5 * step(0.075, 0.03, away) + 0.12) + (a - 0.5) * 0.3, -0.75 - 0.6 * step(0.03, 0.08, away), p[2] < 0.004 && s < 0.03 ? 1.3 : -0.25 - 0.4 * step(0.04, 0.07, abs(p[0]))];
  },
  lift: (s, { u }) => 0.004 + 0.008 * u + 0.005 * step(0, 0.02, s) * step(0.07, 0.03, s),
  long: ({ a }) => 0.150 + 0.05 * a,
  end: (p, { a }) => p[1] < 0.047 - 0.72 * abs(p[0] - PART) + 0.012 * (a - 0.5) - 0.055 * a * step(0.060, 0.085, abs(p[0] - PART)),
};
/** Long hair with a fringe: what is combed over the brow, and how. Her own hair falls behind it. */
type Long = 'fringe' | 'wisp' | 'swept' | 'wave' | 'tail';
const LONG: Record<Long, { front: Way; many: number; wisps: number; wide: number }> = {
  fringe: { front: brow(0.0215, 0.10), many: 3, wisps: 210, wide: 1 },
  wisp: { front: brow(0.0170, 0.30), many: 0.24, wisps: 180, wide: 0.8 },
  swept: { front: SWEPT, many: 2.0, wisps: 170, wide: 1 },
  wave: { front: brow(0.0210, 0.30), many: 1.3, wisps: 260, wide: 1 },
  tail: { front: brow(0.0190, 0.22), many: 1.7, wisps: 60, wide: 0.95 },
};
/** `low`: where it is cut, `loose`: how unevenly it falls. */
function brow(low: number, loose: number): Way {
  return {
    to: (p, s, { root, a }) => [root[0] * 2.0 + (a - 0.5) * loose * 1.6, -1, p[2] < 0.012 && s < 0.05 ? 1.45 : 0.04],
    lift: (s, { u }) => (0.0045 + 0.0075 * u) * (0.25 + 0.75 * step(0, 0.045, s)) + 0.004 * step(0.01, 0.045, s) * step(0.09, 0.05, s),
    long: ({ a }) => 0.090 + 0.022 * a,
    end: (p, { a, b }) => p[1] < low + 0.064 * loose * (a - 0.5) * (b < 0.5 ? 1 : 0.4) + 0.05 * abs(p[0]),
  };
}
/** What frames the face: from the temples down before the ears. */
const framing = (long: number): Way => ({
  to(p, s, { root, a, b }) {
    const side = Math.sign(root[0]);
    const below = step(-0.02, -0.12, p[1]);
    return [side * (0.55 * step(0.03, 0.0, s) + 0.05 - 0.10 * below) + (a - 0.5) * 0.26, -1, 0.30 * step(0.04, 0.0, s) - 0.06 * (1 - below) + 0.30 * step(-0.12, -0.2, p[1]) + (b - 0.5) * 0.34];
  },
  lift: (s, { u }) => 0.004 + 0.008 * u + 0.004 * step(0, 0.04, s),
  long: ({ a }) => long * (0.72 + 0.42 * a),
  free: true,
});
const TAIL: P = [0, 0.060, -0.176];
const fringe = (r: P) => r[2] > -0.062 && abs(r[0]) < 0.052 && r[1] > 0.055;

/** Evenly spaced knots along a line. */
function even(line: P[], n: number): P[] {
  const far = [0];
  for (let i = 1; i < line.length; i++) far.push(far[i - 1] + hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1], line[i][2] - line[i - 1][2]));
  const all = far[far.length - 1];
  let j = 1;
  return Array.from({ length: n }, (_, k) => {
    const want = (all * k) / (n - 1);
    while (j < line.length - 1 && far[j] < want) j++;
    const t = clamp((want - far[j - 1]) / (far[j] - far[j - 1] || 1));
    return [0, 1, 2].map((c) => line[j - 1][c] + (line[j][c] - line[j - 1][c]) * t) as P;
  });
}

/** The way of one strand of a braid: `s` metres down, strand 0 to 2. */
function braidAt(s: number, k: number, back: number): P {
  const q = s * 78 + (k * 2 * PI) / 3;
  const w = 0.0150 * (1 - 0.35 * step(0.20, 0.36, s));
  return [w * 1.25 * sin(q), NAPE[1] - s, back + w * 0.8 * sin(2 * q)];
}
const BRAID = 0.34;
/** Where the back of whatever is worn leaves room for it. */
function hangs(solid: Skull) {
  const n = 40;
  const z: number[] = [];
  for (let i = 0; i <= n; i++) {
    const y = NAPE[1] - (i / n) * BRAID * 1.1;
    let at = NAPE[2] - 0.004;
    for (let k = 0; k < 40 && solid([0, y, at]) < 0.021; k++) at -= max(0.002, 0.021 - solid([0, y, at]));
    z.push(at);
  }
  // It cannot turn sharply, and hangs plumb from wherever it was held off furthest.
  for (let i = 1; i <= n; i++) z[i] = min(z[i], z[i - 1] + 0.0012);
  for (let k = 0; k < 24; k++) for (let i = 1; i < n; i++) z[i] = min(z[i], (z[i - 1] + z[i + 1]) / 2);
  return (s: number) => {
    const x = clamp(s / (BRAID * 1.1)) * (n - 0.001);
    return z[floor(x)] + (z[floor(x) + 1] - z[floor(x)]) * (x - floor(x));
  };
}
/** What hangs down goes over the clothes and not through them. */
function drape(t: Tresses, solid: Skull): Tresses {
  const knot = t.knot.slice();
  const off = new Float32Array(t.knots * 3);
  for (let i = 0; i < knot.length; i += t.knots * 3) {
    if (knot[i + (t.knots - 1) * 3 + 1] > -0.09) continue;
    let o: P = [0, 0, 0];
    for (let j = 0; j < t.knots; j++) {
      const n = i + j * 3;
      let p: P = [knot[n] + o[0], knot[n + 1] + o[1], knot[n + 2] + o[2]];
      if (p[1] < -0.09) for (let k = 0; k < 5; k++) {
        const d = solid(p) - 0.005 - 0.010 * t.glow[i / 3 + j] / 255;
        if (d >= 0) break;
        const e = 0.004;
        const g = unit([0.12 * (solid([p[0] + e, p[1], p[2]]) - solid([p[0] - e, p[1], p[2]])), 0.2 * (solid([p[0], p[1] + e, p[2]]) - solid([p[0], p[1] - e, p[2]])), solid([p[0], p[1], p[2] + e]) - solid([p[0], p[1], p[2] - e])]);
        p = [p[0] - g[0] * d, p[1] - g[1] * d, p[2] - g[2] * d];
      }
      o = [p[0] - knot[n], p[1] - knot[n + 1], p[2] - knot[n + 2]];
      off.set(o, j * 3);
      o = [o[0] * 0.9, o[1] * 0.9, o[2] * 0.9];
    }
    // It leaves its old way before it touches.
    for (let k = 0; k < 3; k++) for (let j = 1; j < t.knots - 1; j++) for (let c = 0; c < 3; c++) {
      const [a, b, d] = [off[(j - 1) * 3 + c], off[j * 3 + c], off[(j + 1) * 3 + c]];
      const mid = (a + 2 * b + d) / 4;
      off[j * 3 + c] = abs(mid) > abs(b) ? mid : b;
    }
    for (let j = 0; j < t.knots; j++) for (let c = 0; c < 3; c++) knot[i + j * 3 + c] += off[j * 3 + c];
  }
  return { ...t, knot };
}

/** `own`: her hair as it was read from the pictures. Everything else grows from its roots. `solid` is what is worn. */
export function comb(hair: Looks['hair'], own: Tresses, far: Skull, solid: Skull, few = 1): Tresses {
  return drape(style(hair, own, far, solid, few), solid);
}
function style(hair: Looks['hair'], own: Tresses, far: Skull, solid: Skull, few: number): Tresses {
  const n = own.knot.length / 3 / own.knots;
  const pick = Array.from({ length: floor(n / few) }, (_, i) => floor(i * few));
  if (hair === 'own') {
    // What lay in its own shade under the hood now lies in the open.
    own = { ...own, glow: own.glow.map((v) => 100 + v * 0.6), wide: 0.0032 };
    if (few === 1) return own;
    const row = own.knots;
    return {
      knots: row, wide: own.wide * 1.4,
      knot: Float32Array.from(pick.flatMap((i) => [...own.knot.subarray(i * row * 3, (i + 1) * row * 3)])),
      glow: Uint8Array.from(pick.flatMap((i) => [...own.glow.subarray(i * row, (i + 1) * row)])),
    };
  }
  const r = mulberry(17);
  const long = hair in LONG ? LONG[hair as Long] : null;
  const TIED: Way = { ...WAYS.up, to: (p) => back(p, TAIL), end: (p) => hypot(p[0] - TAIL[0], p[1] - TAIL[1], p[2] - TAIL[2]) < 0.024 };
  let way = long ? TIED : WAYS[hair as keyof typeof WAYS];
  const knot: number[] = [];
  const glow: number[] = [];
  const add = (line: P[], light: (t: number, p: P) => number) => even(line, KNOTS).forEach((p, j) => {
    knot.push(...p);
    glow.push(floor(255 * clamp(light(j / (KNOTS - 1), p))));
  });
  const plumb = hair === 'braid' ? hangs(solid) : () => 0;
  const DS = 0.006;
  const grow = (root: P, u: number) => {
    const l: Lock = { root, u, a: r(), b: r() };
    const out = unit([root[0] - C[0], root[1] - C[1], root[2] - C[2]]);
    let v = out;
    let p = root;
    const line: P[] = [p];
    const long = way.long(l);
    for (let s = DS; s < long; s += DS) {
      const d = unit(way.to(p, s, l));
      const k = s < 0.012 ? 0.5 : 0.3;
      v = unit([v[0] + (d[0] - v[0]) * k, v[1] + (d[1] - v[1]) * k, v[2] + (d[2] - v[2]) * k]);
      p = [p[0] + v[0] * DS, p[1] + v[1] * DS, p[2] + v[2] * DS];
      const q: P = [p[0] - C[0], p[1] - C[1], p[2] - C[2]];
      const now = hypot(...q);
      const want = far(p) + way.lift(s, l, p) * step(0, 0.02, s);
      const to = now < want ? want : now + (want - now) * (way.cling ?? 0.12) * (way.free ? step(-0.11, -0.03, p[1]) : 1);
      p = [C[0] + (q[0] * to) / now, C[1] + (q[1] * to) / now, C[2] + (q[2] * to) / now];
      line.push(p);
      if (way.end?.(p, l)) break;
    }
    return { line, l };
  };
  if (long) {
    const { front, many, wisps } = long;
    const row = own.knots;
    /** Which way a wave turns: neighbours go together. */
    const curl = (line: P[], root: P) => {
      const turn = floor(atan2(root[0], root[2] + 0.085) * 5) * 2.4 + root[1] * 30 + r() * 0.7;
      let far = 0;
      return line.map((p, j) => {
        if (j) far += hypot(p[0] - line[j - 1][0], p[1] - line[j - 1][1], p[2] - line[j - 1][2]);
        const w = 0.019 * step(0.06, 0.20, far);
        const q = far * 44 + turn;
        const out = unit([p[0], 0, p[2] + 0.085]);
        const [x, z] = [w * sin(q), w * (0.7 * cos(q) + 0.5)];
        return [p[0] + out[2] * x + out[0] * z, p[1] - 0.004 * sin(q) * step(0.1, 0.2, far), p[2] - out[0] * x + out[2] * z] as P;
      });
    };
    for (const i of pick) {
      const at = i * row * 3;
      const root: P = [own.knot[at], own.knot[at + 1], own.knot[at + 2]];
      if (fringe(root)) {
        // Every root in front sends out more than one lock, or the skin would show between them.
        for (let k = many < 1 ? +(r() < many) : many * (0.4 + r() * 1.2); k > 0.5; k--) {
          way = front;
          const u = sqrt(r());
          const { line } = grow([root[0] * (1 + 0.1 * (r() - 0.5)) + 0.006 * (r() - 0.5), root[1], root[2] + 0.004 * (r() - 0.5)], u);
          if (line.length > 3) add(line, () => 0.38 + 0.62 * u);
        }
        
      }
      if (hair === 'tail') {
        way = TIED;
        const u = sqrt(r());
        const { line, l } = grow(root, u);
        if (line.length > 3) add(line, () => 0.35 + 0.65 * u);
        // From the ribbon it springs back and falls.
        const [ox, oy] = [(r() - 0.5) * 2, (r() - 0.5) * 2];
        const q = min(1, hypot(ox, oy));
        const end = 0.36 * (0.80 + 0.25 * l.a);
        const fall: P[] = [];
        for (let s = 0; s <= end; s += 0.009) {
          const t = s / 0.36;
          const thick = 0.010 + 0.022 * sin(PI * min(1, t * 1.05) ** 0.7) * (1 - 0.35 * t);
          fall.push([ox * thick + 0.008 * sin(t * 5 + 1) * t, TAIL[1] + 0.018 * sin(min(1, t * 5) * PI) - max(0, s - 0.035) * 1.0 + oy * 0.008 * (1 - t), TAIL[2] + 0.020 - 0.052 * step(0, 0.22, t) + 0.016 * step(0.35, 1, t) + oy * thick * 0.8]);
        }
        const half = fall.length >> 1;
        add(fall.slice(0, half + 1), () => 0.40 + 0.60 * q);
        add(fall.slice(half), () => 0.40 + 0.60 * q);
        continue;
      }
      if (fringe(root) && root[2] > -0.045) continue;
      // Her own long hair, a little fuller than under the hood.
      let line = even(Array.from({ length: row }, (_, j) => [own.knot[at + j * 3], own.knot[at + j * 3 + 1], own.knot[at + j * 3 + 2]] as P), 28);
      const u = r();
      line = line.map((p, j) => {
        const out = unit([p[0], 0, p[2] + 0.085]);
        const w = (0.002 + 0.008 * u) * step(1, 9, j) * step(-0.16, -0.02, p[1]);
        return [p[0] + out[0] * w, p[1] + 0.4 * w * step(0.02, 0.08, p[1]), p[2] + out[2] * w] as P;
      });
      if (hair === 'wave') line = curl(line, root);
      const dim = (j: number) => (100 + own.glow[i * row + min(row - 1, floor((j / 27) * row))] * 0.6) / 255;
      add(line.slice(0, 15), (t) => dim(t * 14));
      add(line.slice(14), (t) => dim(14 + t * 13));
    }
    way = framing(hair === 'tail' ? 0.17 : hair === 'swept' ? 0.30 : 0.36);
    for (let i = 0; i < wisps * 2; i++) {
      const side = i % 2 ? 1 : -1;
      const u = r();
      const { line } = grow([side * (0.049 + 0.016 * r()), 0.046 + 0.022 * r(), -0.034 - 0.030 * r()], u);
      add(hair === 'wave' ? curl(line, [side * 0.06, 0.05, -0.03]) : line, () => 0.45 + 0.5 * u);
    }
    return { knot: new Float32Array(knot), glow: new Uint8Array(glow), knots: KNOTS, wide: 0.0027 * long.wide * (few > 1 ? 1.45 : 1) };
  }
  for (const i of pick) {
    const at = i * own.knots * 3;
    const root: P = [own.knot[at], own.knot[at + 1], own.knot[at + 2]];
    const u = sqrt(r());
    const { line, l } = grow(root, u);
    if (line.length < 4) continue;
    if (hair === 'braid') {
      // It goes on in one of the three strands.
      const k = floor(r() * 3);
      const [ox, oy] = [(r() - 0.5) * 0.017, (r() - 0.5) * 0.017];
      const end = BRAID * (0.92 + 0.16 * l.a) * (l.b < 0.12 ? 0.75 : 1);
      add(line, (t) => 0.35 + 0.65 * u - 0.25 * t);
      if (i % 3) continue;
      const tail: P[] = [];
      for (let s = 0; s < end; s += 0.008) {
        const p = braidAt(s, k, plumb(s));
        const loose = 1 + 0.5 * step(BRAID - 0.05, BRAID, s);
        tail.push([p[0] + ox * loose, p[1] + oy * 0.6, p[2] + oy * loose * 0.8]);
      }
      // Long lines need more knots than one lock has.
      for (let q = 0; q < 3; q++) add(tail.slice(floor((tail.length * q) / 3) - (q ? 1 : 0), floor((tail.length * (q + 1)) / 3) + 1), () => 0.45 + 0.45 * clamp(-oy / 0.017 + 0.5));
      continue;
    }
    add(line, (t, p) => (0.32 + 0.68 * u) * (hair === 'bob' ? 1 - 0.45 * step(-0.03, -0.09, p[1]) * (1 - u) : 1) * (hair === 'up' ? 1 - 0.3 * t : 1));
  }
  if (hair === 'up') {
    for (let i = 0; i < 520 / few; i++) {
      // Wound round and round, mostly the same way.
      const u = sqrt(r());
      const q = 0.55 + 0.45 * u;
      const tilt = (r() - 0.5) * 1.5;
      const from = r() * 2 * PI;
      const off = (r() - 0.5) * 1.5;
      const line: P[] = [];
      for (let j = 0; j <= 20; j++) {
        const a = from + (j / 20) * 2.6;
        const w = sqrt(max(0.05, 1 - off * off * 0.8));
        const [x, y, z] = [cos(a) * w, sin(a) * w, off * 0.72 + 0.12 * sin(a * 2 + from)];
        line.push([BUN[0] + 0.040 * q * (x * cos(tilt) - z * sin(tilt) * 0.5), BUN[1] + 0.038 * q * y, BUN[2] - 0.008 + 0.031 * q * (z * cos(tilt) + x * sin(tilt) * 0.4)]);
      }
      add(line, () => 0.25 + 0.75 * u ** 2);
    }
  }
  if (hair === 'up' || hair === 'braid') {
    // A few that nobody could catch, at the temples and in the nape.
    for (let i = 0; i < 34; i++) {
      const side = i % 2 ? 1 : -1;
      const back = i > 27;
      const root: P = back ? [side * 0.05 * r(), -0.045 - 0.02 * r(), -0.128] : [side * (0.066 + 0.006 * r()), 0.030 + 0.03 * r(), -0.030 - 0.016 * r()];
      const long = (back ? 0.05 : 0.10) * (0.6 + 0.6 * r());
      const [sway, turn] = [(r() - 0.5) * 0.02, r() * 6];
      const line: P[] = [];
      for (let j = 0; j <= 14; j++) {
        const t = j / 14;
        const p: P = [root[0] + side * (0.010 * sin(t * PI) + 0.004) + sway * t * t, root[1] - long * t, root[2] + 0.012 * sin(t * 2.4) + 0.004 * sin(t * 7 + turn) - (back ? 0.012 * t : 0)];
        const q: P = [p[0] - C[0], p[1] - C[1], p[2] - C[2]];
        const k = max(1, (far(p) + 0.002 + 0.002 * t) / hypot(...q));
        line.push([C[0] + q[0] * k, C[1] + q[1] * k, C[2] + q[2] * k]);
      }
      add(line, () => 0.8);
    }
  }
  return { knot: new Float32Array(knot), glow: new Uint8Array(glow), knots: KNOTS, wide: (hair === 'short' ? 0.0021 : 0.0024) * (few > 1 ? 1.45 : 1) };
}
