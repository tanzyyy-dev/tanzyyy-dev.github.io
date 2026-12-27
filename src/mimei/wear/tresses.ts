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
  /** How much wider a lock is at each knot, where it has to cover more. */
  spread?: Float32Array;
  /** How many knots belong to the hairstyle itself; those after them only cover the skin. */
  above?: number;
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
  // The face has no nape either, nor anything behind the ears.
  const rows = [[0.012, 0.069, 0.064, -0.078], [-0.004, 0.068, 0.062, -0.078], [-0.026, 0.066, 0.060, -0.076], [-0.045, 0.057, 0.056, -0.074], [-0.085, 0.043, 0.044, -0.076], [-0.130, 0.042, 0.043, -0.077], [-0.155, 0.045, 0.048, -0.082], [-0.180, 0.066, 0.054, -0.094], [-0.205, 0.086, 0.058, -0.104]];
  const first = cap.at.length / 3;
  rows.forEach(([y, rx, rz, z], j) => {
    for (let i = 0; i <= 16; i++) {
      const from = j < 4 ? 0.47 : 0.56;
      const a = PI * (from + (i / 16) * (2 - 2 * from));
      cap.at.push(sin(a) * rx, y, z + cos(a) * rz);
      cap.normal.push(...unit([sin(a) / rx, j > 5 ? 9 : 0, cos(a) / rz]));
      // Behind the ear it is dark.
      cap.tone.push([0.2, 0.2, 0.3, 0.6][j] ?? 0.85, -1);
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

const KNOTS = 20;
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
  fringe: { front: brow(0.0135, 0.14), many: 3, wisps: 300, wide: 1 },
  wisp: { front: brow(0.0085, 0.34), many: 0.24, wisps: 260, wide: 0.8 },
  swept: { front: SWEPT, many: 2.0, wisps: 260, wide: 1 },
  wave: { front: brow(0.0120, 0.30), many: 1.3, wisps: 340, wide: 1 },
  tail: { front: brow(0.0105, 0.26), many: 1.7, wisps: 60, wide: 0.95 },
};
/** `low`: where it is cut, `loose`: how unevenly it falls. */
function brow(low: number, loose: number): Way {
  return {
    to: (p, s, { root, a }) => [root[0] * 2.0 + (a - 0.5) * loose * 1.6, -1, p[2] < 0.012 && s < 0.05 ? 1.45 : 0.04],
    lift: (s, { u }) => (0.0040 + 0.0055 * u) * (0.20 + 0.80 * step(0, 0.055, s)) + 0.003 * step(0.01, 0.045, s) * step(0.09, 0.05, s),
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

/** From here on her own hair falls anew: under the hood it was laid aside, and the back would be bare. */
const FALL = 0.004;
interface Strand { line: P[]; light: (t: number, p: P) => number; angle: number }
function curtain(own: Tresses, pick: number[], r: () => number): Strand[] {
  const row = own.knots;
  const all = pick.map((i) => {
    const line = Array.from({ length: row }, (_, j) => [0, 1, 2].map((c) => own.knot[(i * row + j) * 3 + c]) as P);
    const cut = line.findIndex((p, j) => j > 0 && p[1] < FALL);
    const top = cut < 0 ? line : line.slice(0, cut);
    const p = top[top.length - 1];
    // 0 is straight behind her.
    return { i, cut, top, from: atan2(p[0], AXIS - p[2]), r: hypot(p[0], p[2] - AXIS) };
  });
  const long = all.filter((q) => q.cut > 0).sort((a, b) => a.from - b.from);
  const out: Strand[] = all.filter((q) => q.cut < 0).map(({ i, top }) => ({ line: top, angle: 0, light: (t) => (100 + 0.6 * own.glow[i * row + floor(t * (row - 1))]) / 255 }));
  long.forEach(({ top, from, r: r0 }, n) => {
    // Neighbours stay neighbours; together they cover the whole back.
    const angle = ((n + 0.5 + (r() - 0.5) * 14) / long.length - 0.5) * 2 * 1.62;
    const deep = sqrt(r());
    const p = top[top.length - 1];
    const end = 0.345 + 0.060 * cos(angle) + 0.060 * (r() - 0.5) - 0.09 * r() ** 3;
    const [sway, turn] = [0.05 * (r() - 0.5), r() * 6];
    const line = top.slice();
    for (let s = 0.02; s < end; s += 0.02) {
      const t = step(0, 0.15, s);
      // It falls straight: further out on the shoulders the same width is a smaller angle.
      const a = (from + (angle - from) * t) * (1 - 0.30 * step(0.06, 0.26, s)) + sway * sin(s * 11 + turn) * t;
      const q = r0 + 0.004 * deep * step(0, 0.05, s);
      line.push([sin(a) * q, p[1] - s, AXIS - cos(a) * q]);
    }
    out.push({ line, angle, light: () => 0.34 + 0.66 * deep });
  });
  return out;
}
/** A wave, wider towards the ends. Neighbours turn together. */
function curls(line: P[], angle: number, r: () => number): P[] {
  const turn = 0.9 * sin(angle * 4) + r() * 1.1;
  return line.map((p) => {
    const w = 0.014 * step(-0.04, -0.20, p[1]);
    const q = p[1] * -46 + turn;
    const out = unit([p[0], 0, p[2] - AXIS]);
    const [x, z] = [w * sin(q), w * (0.7 * cos(q) + 0.5)];
    return [p[0] + out[2] * x + out[0] * z, p[1] - 0.2 * w * sin(q), p[2] - out[0] * x + out[2] * z];
  });
}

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
  const w = 0.0150 * (1 - 0.35 * step(0.20, 0.36, s)) * (0.35 + 0.65 * step(0, 0.05, s));
  return [w * 1.25 * sin(q), NAPE[1] - s, back + w * 0.8 * sin(2 * q)];
}
const BRAID = 0.34;
/** The middle of the neck. Whatever hangs down is held off from here, all round. */
const AXIS = -0.089;
const [ROUND, DOWN, TOP, DY] = [72, 68, 0.02, 0.01];
type Mantle = (angle: number, y: number) => number;
/**
 * How far from the neck hair has to stay at every height and on every side. All
 * locks ask the same smooth surface, so that neighbours stay neighbours.
 */
function mantle(solid: Skull): Mantle {
  let r = new Float32Array(ROUND * DOWN);
  const at = (i: number, j: number) => ((i + ROUND) % ROUND) + ROUND * j;
  for (let j = 0; j < DOWN; j++) for (let i = 0; i < ROUND; i++) {
    const a = (i / ROUND) * 2 * PI;
    // No garment reaches higher than the nape.
    let q = TOP - j * DY > -0.085 ? 0 : 0.40;
    while (q > 0 && solid([sin(a) * q, TOP - j * DY, AXIS + cos(a) * q]) > 0) q -= 0.005;
    r[at(i, j)] = max(0, q);
  }
  // It follows the head when that turns, less and less further down (see the hair shader),
  // and must not meet a shoulder on the way.
  const still = r.slice();
  for (let j = 0; j < DOWN; j++) {
    const reach = 0.55 * step(-0.27, -0.03, TOP - j * DY) * (ROUND / (2 * PI));
    for (let i = 0; i < ROUND; i++) for (let k = -floor(reach + 0.5); k <= reach + 0.5; k++) r[at(i, j)] = max(r[at(i, j)], still[at(i + k, j)]);
  }
  // Hair hangs plumb below whatever holds it off, and it leaves its way before it gets there.
  const lean = () => {
    for (let i = 0; i < ROUND; i++) {
      for (let j = 1; j < DOWN; j++) r[at(i, j)] = max(r[at(i, j)], r[at(i, j - 1)] - 0.0022);
      for (let j = DOWN - 2; j >= 0; j--) r[at(i, j)] = max(r[at(i, j)], r[at(i, j + 1)] - 0.0075 - 0.0115 * step(-0.13, -0.03, TOP - j * DY));
    }
  };
  lean();
  for (let pass = 0; pass < 10; pass++) {
    const was = r.slice();
    r = r.map((v, n) => {
      const [i, j] = [n % ROUND, floor(n / ROUND)];
      const mean = (was[at(i - 1, j)] + was[at(i + 1, j)] + was[at(i, max(0, j - 1))] + was[at(i, min(DOWN - 1, j + 1))]) / 4;
      return max(v, (v + mean) / 2);
    });
  }
  return (angle, y) => {
    const x = ((angle / (2 * PI)) * ROUND + ROUND * 2) % ROUND;
    const v = clamp((TOP - y) / DY, 0, DOWN - 1.001);
    const [i, j] = [floor(x), floor(v)];
    const [q, t] = [x - i, v - j];
    return (r[at(i, j)] * (1 - q) + r[at(i + 1, j)] * q) * (1 - t) + (r[at(i, j + 1)] * (1 - q) + r[at(i + 1, j + 1)] * q) * t;
  };
}
/** What hangs down goes over the clothes and not through them. */
function drape(t: Tresses, far: Mantle): Tresses {
  const knot = t.knot.slice();
  const spread = new Float32Array(knot.length / 3).fill(1);
  for (let n = 0; n < spread.length; n++) {
    const [x, y, z] = [knot[n * 3], knot[n * 3 + 1], knot[n * 3 + 2] - AXIS];
    const end = (n - (n % t.knots) + t.knots - 1) * 3;
    // What ends at the nape does not touch the clothes.
    if (y > TOP || t.knot[end + 1] > -0.125) continue;
    const r = hypot(x, z) || 1e-4;
    const off = 0.004 + 0.006 * step(-0.24, -0.17, y) + 0.013 * (t.glow[n] / 255);
    // 0 is straight behind her. There it gives way backwards rather than sideways,
    // or it would open like a skirt; the whole lock does the same, or it would tear.
    const last = abs(atan2(t.knot[end], AXIS - t.knot[end + 2]));
    const side = atan2(x, -z);
    // What frames the face falls on the breast, and does not stand off over the shoulder.
    const angle = side + Math.sign(side) * max(0, 2.72 - abs(side)) * 0.62 * step(1.35, 1.75, last) * step(-0.03, -0.20, y);
    const behind = step(1.7, 0.6, last);
    const turned = (to: number) => angle * (1 - 0.70 * behind * (1 - r / to));
    let least = far(PI - angle, y) + off;
    for (let k = 0; k < 3; k++) least = far(PI - turned(max(least, r)), y) + off;
    // Without a kink where it begins to rest.
    const over = (least - r) / 0.014;
    const to = r + 0.014 * (over > 1 ? over : over < -1 ? 0 : ((over + 1) * (over + 1)) / 4);
    knot[n * 3] = sin(turned(to)) * to;
    knot[n * 3 + 2] = AXIS - cos(turned(to)) * to;
    spread[n] = clamp(to / max(r, 0.03), 1, 2.1);
  }
  // From the cheek to the shoulder it hangs in one line: where it would turn in under the jaw it stays outside.
  const { knots } = t;
  for (let i = 0; i < spread.length; i += knots) {
    if (t.knot[(i + knots - 1) * 3 + 1] > -0.125) continue;
    for (let pass = 0; pass < 14; pass++) for (let k = 1; k < knots - 1; k++) {
      const [a, b, c] = [i + k - 1, i + k, i + k + 1].map((n) => n * 3);
      if (knot[b + 1] > 0 || knot[b + 1] < -0.24) continue;
      const [x, z] = [(knot[a] + knot[c]) / 2, (knot[a + 2] + knot[c + 2]) / 2 - AXIS];
      const [was, now] = [hypot(knot[b], knot[b + 2] - AXIS), hypot(x, z)];
      if (now > was) [knot[b], knot[b + 2]] = [x, z + AXIS];
    }
  }
  return { ...t, knot, spread };
}
/** More knots on the same way, without corners. */
function fine(t: Tresses, to: number): Tresses {
  const [n, m] = [t.knot.length / 3 / t.knots, t.knots];
  const knot = new Float32Array(n * to * 3);
  const glow = new Uint8Array(n * to);
  for (let i = 0; i < n; i++) for (let k = 0; k < to; k++) {
    const x = (k / (to - 1)) * (m - 1);
    const j = min(m - 2, floor(x));
    const q = x - j;
    const g = (d: number) => i * m + clamp(j + d, 0, m - 1);
    for (let c = 0; c < 3; c++) {
      const [a, b, e, f] = [-1, 0, 1, 2].map((d) => t.knot[g(d) * 3 + c]);
      knot[(i * to + k) * 3 + c] = b + 0.5 * q * (e - a + q * (2 * a - 5 * b + 4 * e - f + q * (3 * (b - e) + f - a)));
    }
    glow[i * to + k] = t.glow[g(0)] * (1 - q) + t.glow[g(1)] * q;
  }
  return { ...t, knot, glow, knots: to };
}
/** Where the back of whatever is worn leaves room for a braid. */
const hangs = (far: Mantle) => (s: number) => {
  const z = min(NAPE[2] - 0.004, AXIS - far(PI, NAPE[1] - s) - 0.021);
  return NAPE[2] + (z - NAPE[2]) * step(-0.01, 0.035, s);
};

/** `own`: her hair as it was read from the pictures. Everything else grows from its roots. `solid` is what is worn. */
export function comb(hair: Looks['hair'], own: Tresses, far: Skull, solid: Skull, few = 1): Tresses {
  const round = mantle(solid);
  const t = fine(style(hair, own, far, round, few), few > 1 ? 18 : 26);
  // A braid has been laid over them already, and would be pressed flat.
  const laid = hair === 'braid' ? t : drape(t, round);
  return deepen(under(gather(laid, hair), laid, own, far, few));
}

/**
 * The skin of the head never shows: wherever a hairstyle is thin, at a parting,
 * on the crown, over the temples, short locks are laid under it until enough of
 * them lie on one another. They run the way the hair above them runs.
 */
const ENOUGH = 11;
const BROAD = 1.5;
function under(t: Tresses, flow: Tresses, own: Tresses, far: Skull, few: number): Tresses {
  const m = t.knots;
  const size = ACROSS * UP;
  let run = new Float32Array(size * 3);
  for (let i = 0; i < flow.knot.length / 3; i++) {
    if (i % m > m - 3) continue;
    const [a, b] = [i * 3, i * 3 + 3];
    const p: P = [flow.knot[a] - C[0], flow.knot[a + 1] - C[1], flow.knot[a + 2] - C[2]];
    const r = hypot(...p);
    if (r > far([flow.knot[a], flow.knot[a + 1], flow.knot[a + 2]]) + 0.022) continue;
    const n = cell(p, r) * 3;
    for (let c = 0; c < 3; c++) run[n + c] += flow.knot[b + c] - flow.knot[a + c];
  }
  for (let pass = 0; pass < 6; pass++) {
    const was = run;
    run = was.map((v, k) => {
      const [c, n] = [k % 3, floor(k / 3)];
      const [i, j] = [n % ACROSS, floor(n / ACROSS)];
      const at = (x: number, y: number) => was[(((x + ACROSS) % ACROSS) + ACROSS * clamp(y, 0, UP - 1)) * 3 + c];
      return 0.4 * v + 0.15 * (at(i - 1, j) + at(i + 1, j) + at(i, j - 1) + at(i, j + 1));
    });
  }
  const r = mulberry(53);
  const roots = Array.from({ length: own.knot.length / 3 / own.knots }, (_, i) => own.knot.subarray(i * own.knots * 3, i * own.knots * 3 + 3));
  const knot: number[] = [];
  const glow: number[] = [];
  // How many hairs lie on one another, on a map on which every field is as large as any other.
  const [SIDE, FIELD] = [52, 0.07];
  const cover = new Float32Array(SIDE * SIDE);
  const field = ([x, y, z]: P) => {
    const k = sqrt(2 / (1.001 + y)) / FIELD;
    return clamp(floor(x * k + SIDE / 2), 1, SIDE - 2) + SIDE * clamp(floor(z * k + SIDE / 2), 1, SIDE - 2);
  };
  const lay = (from: ArrayLike<number>, i: number, k: number, wide: number) => {
    const p: P = [from[i] - C[0], from[i + 1] - C[1], from[i + 2] - C[2]];
    const r = hypot(...p);
    if (r > 0.135) return;
    // At its root and its end a lock is thin.
    const full = step(0.04, 0.14, k) * step(1, 0.7, k);
    cover[field([p[0] / r, p[1] / r, p[2] / r])] += (1.7 * wide * full * hypot(from[i + 3] - from[i], from[i + 4] - from[i + 1], from[i + 5] - from[i + 2])) / (FIELD * r) ** 2;
  };
  for (let i = 0; i < t.knot.length / 3; i++) if (i % m < m - 1) lay(t.knot, i * 3, (i % m) / (m - 1), t.wide);
  const lying = (d: P) => {
    const n = field(d);
    let all = 0;
    for (const j of [-SIDE, 0, SIDE]) for (const i of [-1, 0, 1]) all += cover[n + i + j];
    return all / 9;
  };
  for (let i = 0; i < 14000; i++) {
    // Anywhere on the upper part of a ball.
    const [y, a] = [1 - 1.5 * r(), 2 * PI * r()];
    const w = sqrt(max(0, 1 - y * y));
    const d: P = [sin(a) * w, y, cos(a) * w];
    if (lying(d) > ENOUGH) continue;
    // Not on the brow, the neck and the ears, in front of which it stops.
    const ear = (q: P) => abs(q[0]) > 0.052 && q[1] < 0.008 && q[2] > -0.018 && q[2] < 0.060;
    const face = (q: P) => q[2] - 0.55 * max(0, q[1]);
    if (face(d) > 0.37) continue;
    const skin = far([C[0] + d[0], C[1] + d[1], C[2] + d[2]]);
    const from: P = [C[0] + d[0] * skin, C[1] + d[1] * skin, C[2] + d[2] * skin];
    if ((y < 0.22 || face(d) > 0.36) && !roots.some((q) => hypot(q[0] - from[0], q[1] - from[1], q[2] - from[2]) < 0.014)) continue;
    const [u, long] = [r(), 0.045 + 0.035 * r()];
    const way = (p: P): P => {
      const q: P = [p[0] - C[0], p[1] - C[1], p[2] - C[2]];
      const n = cell(q, hypot(...q)) * 3;
      return unit([run[n], run[n + 1], run[n + 2]]);
    };
    // Where the hair parts nothing would lie, for there all of it only begins: so it begins on the other side.
    const [first, over] = [way(from), 0.026 * r()];
    let p: P = [from[0] - first[0] * over, from[1] - first[1] * over, from[2] - first[2] * over];
    const line: P[] = [];
    for (let s = 0; s < long + over; s += 0.005) {
      const q: P = [p[0] - C[0], p[1] - C[1], p[2] - C[2]];
      const v = s < over ? first : way(p);
      const next: P = [q[0] + v[0] * 0.005, q[1] + v[1] * 0.005, q[2] + v[2] * 0.005];
      const l = hypot(...next);
      if (face([next[0] / l, next[1] / l, next[2] / l]) > 0.40 || next[1] < -0.05 || ear(next)) {
        if (s > over) break;
        p = [C[0] + next[0], C[1] + next[1], C[2] + next[2]];
        continue;
      }
      const to = far([C[0] + next[0], C[1] + next[1], C[2] + next[2]]) + 0.0012 + 0.0018 * u;
      p = [C[0] + (next[0] * to) / l, C[1] + (next[1] * to) / l, C[2] + (next[2] * to) / l];
      line.push(p);
    }
    if (line.length < 5) continue;
    const own_ = even(line, m);
    const flat = own_.flat();
    for (let k = 0; k < m - 1; k++) lay(flat, k * 3, k / (m - 1), t.wide * BROAD);
    for (const q of own_) {
      knot.push(...q);
      glow.push(150 + 80 * u);
    }
  }
  const join = (a: ArrayLike<number>, b: ArrayLike<number>) => {
    const all = new Float32Array(a.length + b.length);
    all.set(a);
    all.set(b, a.length);
    return all;
  };
  const spread = t.spread && join(t.spread, new Float32Array(glow.length).fill(BROAD));
  return { ...t, knot: join(t.knot, knot), glow: Uint8Array.from(join(t.glow, glow)), spread, above: t.knot.length / 3 };
}

/** How hair of this style holds together: how many locks make a strand, how closely they join at its end, how much shorter some are. */
const HOLD: Record<Looks['hair'], [many: number, close: number, uneven: number]> = {
  own: [15, 0.74, 0.20], fringe: [14, 0.70, 0.20], wisp: [13, 0.78, 0.24], swept: [14, 0.74, 0.22], wave: [22, 0.84, 0.22], tail: [16, 0.72, 0.24],
  bob: [13, 0.66, 0.09], short: [9, 0.80, 0.26], up: [10, 0, 0], braid: [10, 0, 0],
};
/** Hair does not fall as a sheet: neighbours join to strands which run to a point, and no two of them end at the same height. */
function gather(t: Tresses, hair: Looks['hair']): Tresses {
  const [many, close, uneven] = HOLD[hair];
  if (!close) return t;
  const m = t.knots;
  const n = t.knot.length / 3 / m;
  const r = mulberry(41);
  const from = t.knot;
  const at = (i: number, k: number) => (i * m + k) * 3;
  const apart = (a: number, b: number) => {
    const [half, end] = [m >> 1, m - 1].map((k) => hypot(from[at(a, k)] - from[at(b, k)], from[at(a, k) + 1] - from[at(b, k) + 1], from[at(a, k) + 2] - from[at(b, k) + 2]));
    return half + 0.6 * end;
  };
  // What is tied together already ends where it is tied.
  const tied = (i: number) => hair === 'tail' && hypot(from[at(i, m - 1)] - TAIL[0], from[at(i, m - 1) + 1] - TAIL[1], from[at(i, m - 1) + 2] - TAIL[2]) < 0.05;
  const free = Array.from({ length: n }, (_, i) => i).filter((i) => !tied(i));
  // Over the brow the strands are small, and keep to themselves.
  const brow = free.map((i) => fringe([from[at(i, 0)], from[at(i, 0) + 1], from[at(i, 0) + 2]]) && from[at(i, m - 1) + 1] > -0.05);
  const heads = free.map((i, q) => ({ i, brow: brow[q] })).filter((h) => r() < (h.brow ? 0.13 : 1 / many)).map((h) => ({ ...h, tight: close * (0.55 + 0.65 * r()), short: (h.brow ? 0.10 : uneven) * r() ** 1.6 }));
  // On the crown they lie side by side; only further down do they part.
  const apartAt = (i: number, k: number) => (hair === 'short' ? 1 : step(0.055, -0.01, from[at(i, k) + 1]));
  const knot = from.slice();
  const line = new Float32Array(m * 3);
  if (heads.length) for (const [q, i] of free.entries()) {
    let to = heads[0];
    let near = Infinity;
    for (const h of heads) {
      if (h.brow !== brow[q]) continue;
      const d = apart(i, h.i);
      if (d < near) [near, to] = [d, h];
    }
    const long = 1 - to.short - (brow[q] ? 0.10 : uneven * 0.45) * r() ** 2;
    const tight = min(0.93, to.tight * (0.75 + 0.35 * r())) * step(0.075, 0.035, near);
    for (let k = 0; k < m; k++) for (let c = 0; c < 3; c++) line[k * 3 + c] = from[at(i, k) + c] + (from[at(to.i, k) + c] - from[at(i, k) + c]) * tight * step(0.12, 1, k / (m - 1)) * apartAt(i, k);
    for (let k = 0; k < m; k++) {
      const x = k * long;
      const j = min(m - 2, floor(x));
      for (let c = 0; c < 3; c++) knot[at(i, k) + c] = line[j * 3 + c] + (line[j * 3 + 3 + c] - line[j * 3 + c]) * (x - j);
    }
  }
  return { ...t, knot };
}

const CELL = 0.005;
/** How much of the sky each knot sees through the hair above and outside of it. The gaps between strands are dark, their backs are light. */
function deepen(t: Tresses): Tresses {
  const { knot, knots, glow } = t;
  const n = knot.length / 3;
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n * 3; i++) {
    low[i % 3] = min(low[i % 3], knot[i]);
    high[i % 3] = max(high[i % 3], knot[i]);
  }
  const [w, h, d] = [0, 1, 2].map((c) => floor((high[c] - low[c]) / CELL) + 3);
  const cell = (x: number, y: number, z: number) => floor((x - low[0]) / CELL) + 1 + w * (floor((y - low[1]) / CELL) + 1 + h * (floor((z - low[2]) / CELL) + 1));
  let full = new Float32Array(w * h * d);
  for (let i = 0; i < n; i++) {
    const a = i * 3;
    const b = i % knots ? a - 3 : a;
    full[cell(knot[a], knot[a + 1], knot[a + 2])] += hypot(knot[a] - knot[b], knot[a + 1] - knot[b + 1], knot[a + 2] - knot[b + 2]) / CELL;
  }
  for (const by of [1, w, w * h]) {
    const was = full;
    full = was.map((v, i) => 0.5 * v + 0.25 * ((was[i - by] ?? 0) + (was[i + by] ?? 0)));
  }
  /** Between the middles of the cells, or their edges would show as stripes. */
  const seen = (x: number, y: number, z: number) => {
    const [u, v, q] = [(x - low[0]) / CELL + 0.5, (y - low[1]) / CELL + 0.5, (z - low[2]) / CELL + 0.5];
    const [i, j, k] = [floor(u), floor(v), floor(q)];
    if (i < 0 || j < 0 || k < 0 || i >= w - 1 || j >= h - 1 || k >= d - 1) return 0;
    const [a, b, c] = [u - i, v - j, q - k];
    const g = i + w * (j + h * k);
    const row = (o: number) => full[g + o] * (1 - a) + full[g + o + 1] * a;
    return (row(0) * (1 - b) + row(w) * b) * (1 - c) + (row(w * h) * (1 - b) + row(w * h + w) * b) * c;
  };
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const [x, y, z] = [knot[i * 3], knot[i * 3 + 1], knot[i * 3 + 2]];
    const v = unit([x, max(0, y) * 0.9 + 0.022, z - AXIS]);
    let over = 0;
    for (let s = 1; s < 8; s++) over += seen(x + v[0] * s * 0.006, y + v[1] * s * 0.006, z + v[2] * s * 0.006);
    out[i] = floor(255 * clamp((0.13 + 0.87 * Math.exp(-over * 0.16)) * (0.55 + 0.45 * (glow[i] / 255))));
  }
  return { ...t, glow: out };
}
function style(hair: Looks['hair'], own: Tresses, far: Skull, round: Mantle, few: number): Tresses {
  const n = own.knot.length / 3 / own.knots;
  const pick = Array.from({ length: floor(n / few) }, (_, i) => floor(i * few));
  const r = mulberry(17);
  const long = hair in LONG ? LONG[hair as Long] : null;
  const TIED: Way = { ...WAYS.up, to: (p) => back(p, TAIL), end: (p) => hypot(p[0] - TAIL[0], p[1] - TAIL[1], p[2] - TAIL[2]) < 0.024 };
  let way = long || hair === 'own' ? TIED : WAYS[hair as keyof typeof WAYS];
  const knot: number[] = [];
  const glow: number[] = [];
  const add = (line: P[], light: (t: number, p: P) => number) => even(line, KNOTS).forEach((p, j) => {
    knot.push(...p);
    glow.push(floor(255 * clamp(light(j / (KNOTS - 1), p))));
  });
  if (hair === 'own' || (long && hair !== 'tail')) {
    const r = mulberry(29);
    for (const { line, light, angle } of curtain(own, long ? pick.filter((i) => { const [x, y, z] = own.knot.subarray(i * own.knots * 3, i * own.knots * 3 + 3); return !(fringe([x, y, z]) && z > -0.045); }) : pick, r)) add(hair === 'wave' ? curls(line, angle, r) : line, light);
    if (hair === 'own') return { knot: new Float32Array(knot), glow: new Uint8Array(glow), knots: KNOTS, wide: 0.0021 * (few > 1 ? 1.45 : 1) };
  }
  const plumb = hair === 'braid' ? hangs(round) : () => 0;
  const DS = 0.006;
  const grow = (root: P, u: number) => {
    const l: Lock = { root, u, a: r(), b: r() };
    const out = unit([root[0] - C[0], root[1] - C[1], root[2] - C[2]]);
    // At the brow it lies down at once, or the roots would stand up.
    const first = unit(way.to(root, 0, l));
    const flat = fringe(root) ? 0.75 : 0;
    let v = unit([out[0] + (first[0] - out[0]) * flat, out[1] + (first[1] - out[1]) * flat, out[2] + (first[2] - out[2]) * flat]);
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
        const end = 0.36 * (1.08 - 0.42 * l.a ** 2 - 0.10 * q);
        const fall: P[] = [];
        for (let s = 0; s <= end; s += 0.009) {
          const t = s / 0.36;
          const thick = 0.010 + 0.022 * sin(PI * min(1, t * 1.05) ** 0.7) * (1 - 0.35 * t);
          fall.push([ox * thick + 0.008 * sin(t * 5 + 1) * t, TAIL[1] + 0.018 * sin(min(1, t * 5) * PI) - max(0, s - 0.035) * 1.0 + oy * 0.008 * (1 - t), TAIL[2] + 0.020 - 0.052 * step(0, 0.22, t) + 0.016 * step(0.35, 1, t) + oy * thick * 0.8]);
        }
        add(fall, () => 0.40 + 0.60 * q);
      }
    }
    way = framing(hair === 'tail' ? 0.17 : hair === 'swept' ? 0.30 : 0.36);
    for (let i = 0; i < wisps * 2; i++) {
      const side = i % 2 ? 1 : -1;
      const u = r();
      const { line } = grow([side * (0.049 + 0.016 * r()), 0.046 + 0.022 * r(), -0.034 - 0.030 * r()], u);
      add(hair === 'wave' ? curls(line, side * 2.4, r) : line, () => 0.45 + 0.5 * u);
    }
    return { knot: new Float32Array(knot), glow: new Uint8Array(glow), knots: KNOTS, wide: 0.0021 * long.wide * (few > 1 ? 1.45 : 1) };
  }
  // Cropped hair is all ends: it takes twice as many to cover the nape.
  for (const i of hair === 'short' ? [...pick, ...pick] : pick) {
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
      // Into the braid it goes without an end.
      for (let s = 0.006; s < 0.05; s += 0.008) line.push([ox * 1.1, NAPE[1] - s, plumb(s) + oy]);
      add(line, (t) => 0.35 + 0.65 * u - 0.25 * t);
      if (i % 3) continue;
      const tail: P[] = [];
      for (let s = 0; s < end; s += 0.008) {
        const p = braidAt(s, k, plumb(s));
        const loose = 0.7 + 0.3 * step(0, 0.05, s) + 0.5 * step(BRAID - 0.05, BRAID, s);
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
  return { knot: new Float32Array(knot), glow: new Uint8Array(glow), knots: KNOTS, wide: (hair === 'short' ? 0.0019 : 0.0021) * (few > 1 ? 1.45 : 1) };
}
