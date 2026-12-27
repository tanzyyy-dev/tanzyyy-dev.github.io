import type { Looks } from './me';

/**
 * Glasses, what hangs from the ears and what sits in the hair, as triangles.
 * Metres from the middle between the eyes: x is her left, y up, z forwards.
 * Nothing here draws.
 */
const { sin, cos, PI, hypot, abs, sign, max, min } = Math;
type P = [number, number, number];
/** What a triangle is made of: the frame, the ornament, its fitting, cloth or petals. */
export const STUFF = { rim: 0, gem: 1, fit: 2, soft: 3 } as const;
export interface Piece {
  at: number[];
  normal: number[];
  /** What it is made of, and how many metres below its hook it hangs. */
  info: number[];
  tri: number[];
}
/** Where things rest on this head. The left half; the right one is its mirror, but for the eyes. */
export interface Rest {
  eyes: [P, P];
  /** The bridge of the nose, the temple, where an arm lies on the ear and where it ends behind it. */
  nose: P;
  temple: P;
  ear: P;
  behind: P;
  lobe: P;
  /** How far the hair reaches from the middle of the skull in a direction. */
  hair(d: P): number;
  tied: P | null;
}
/** Where they are on the head as it was made. */
export const PLACES = { nose: [0, -0.003, 0.022], temple: [0.070, 0.004, -0.040], ear: [0.0785, 0.007, -0.060], behind: [0.0800, -0.020, -0.090], lobe: [0.0716, -0.0470, -0.0627] } satisfies Record<string, P>;
/** The middle of the skull, as in tresses.ts. */
const SKULL: P = [0, 0, -0.085];

const add = (a: P, b: P, k = 1): P => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mixed = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const unit = (v: P): P => {
  const l = hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: P, b: P): P => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

class Smith implements Piece {
  at: number[] = [];
  normal: number[] = [];
  info: number[] = [];
  tri: number[] = [];
  stuff: number = STUFF.rim;
  /** The hook something swings from; without one it is fast. */
  hook: P | null = null;
  private put(p: P, n: P) {
    this.at.push(...p);
    this.normal.push(...n);
    this.info.push(this.stuff, this.hook ? max(0, this.hook[1] - p[1]) : 0);
    return this.at.length / 3 - 1;
  }
  /** A wire along a line, `wide` by `high` across; `up` says which way it is high. */
  wire(line: P[], wide: number | ((t: number) => number), high: typeof wide = wide, closed = false, up: P = [0, 0, 1], sides = 8) {
    const n = line.length;
    const first = this.at.length / 3;
    const of = (v: typeof wide, t: number) => (typeof v === 'number' ? v : v(t));
    for (let i = 0; i < n; i++) {
      const [a, b] = closed ? [line[(i + n - 1) % n], line[(i + 1) % n]] : [line[max(0, i - 1)], line[min(n - 1, i + 1)]];
      const along = unit(add(b, a, -1));
      const side = unit(cross(along, up));
      const top = cross(side, along);
      const t = i / (n - 1);
      const [w, h] = [of(wide, t), of(high, t)];
      for (let j = 0; j < sides; j++) {
        const q = (j / sides) * 2 * PI;
        this.put(add(add(line[i], side, cos(q) * w), top, sin(q) * h), unit(add(add([0, 0, 0], side, cos(q) / max(w, 1e-5)), top, sin(q) / max(h, 1e-5))));
      }
    }
    for (let i = 0; i < (closed ? n : n - 1); i++) for (let j = 0; j < sides; j++) {
      const [a, b] = [first + i * sides, first + ((i + 1) % n) * sides];
      const k = (j + 1) % sides;
      this.tri.push(a + j, b + j, a + k, a + k, b + j, b + k);
    }
    if (!closed) for (const [i, turn] of [[0, 1], [n - 1, 0]]) {
      const a = first + i * sides;
      for (let j = 1; j < sides - 1; j++) this.tri.push(a, a + j + turn, a + j + 1 - turn);
    }
  }
  /** A round body; `of` changes its radius by height, from 1 above to -1 below. */
  ball(c: P, r: P | number, of: (v: number) => number = () => 1, n = 14) {
    const [x, y, z] = typeof r === 'number' ? [r, r, r] : r;
    const first = this.at.length / 3;
    const m = n >> 1;
    for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) {
      const [a, b] = [(i / n) * 2 * PI, (j / m) * PI];
      const k = of(cos(b));
      const d: P = [cos(a) * sin(b), cos(b), sin(a) * sin(b)];
      this.put([c[0] + d[0] * x * k, c[1] + d[1] * y, c[2] + d[2] * z * k], unit([d[0] / x, d[1] / y, d[2] / z]));
      if (i < n && j < m) {
        const q = first + i + (n + 1) * j;
        this.tri.push(q, q + 1, q + n + 1, q + 1, q + n + 2, q + n + 1);
      }
    }
  }
  /** A thin sheet over a grid of m by n points. */
  sheet(m: number, n: number, f: (u: number, v: number) => P) {
    const first = this.at.length / 3;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= m; i++) {
      const [u, v] = [i / m, j / n];
      const e = 0.01;
      const [a, b] = [add(f(min(1, u + e), v), f(max(0, u - e), v), -1), add(f(u, min(1, v + e)), f(u, max(0, v - e)), -1)];
      this.put(f(u, v), unit(cross(a, b)));
      if (i < m && j < n) {
        const q = first + i + (m + 1) * j;
        this.tri.push(q, q + 1, q + m + 1, q + 1, q + m + 2, q + m + 1);
      }
    }
  }
}

/* -------------------------------------------------------------- glasses */

interface Cut {
  /** Half the width and height of a glass, how square it is, how much its outer corner is drawn up, how much lower it runs towards the nose. */
  w: number; h: number; square: number; lift?: number; sag?: number;
  /** Half the thickness of the rim, above and below. */
  rim: [above: number, below: number];
  low?: number;
  bars?: 1 | 2;
  one?: boolean;
}
export const CUTS: Record<Exclude<Looks['specs'], 'none'>, Cut> = {
  round: { w: 0.0215, h: 0.0215, square: 2, rim: [0.00075, 0.00075] },
  large: { w: 0.0265, h: 0.0250, square: 2.3, low: 0.0025, rim: [0.00095, 0.00095] },
  square: { w: 0.0250, h: 0.0185, square: 4.2, rim: [0.00185, 0.00150] },
  half: { w: 0.0245, h: 0.0180, square: 3.2, rim: [0.00190, 0] },
  cat: { w: 0.0250, h: 0.0160, square: 2.5, lift: 0.0125, rim: [0.00215, 0.00130] },
  drop: { w: 0.0265, h: 0.0225, square: 2.5, sag: 0.42, low: 0.0030, rim: [0.00070, 0.00070], bars: 2 },
  single: { w: 0.0215, h: 0.0215, square: 2, rim: [0.00100, 0.00100], one: true },
};
const ROUND = 48;
/** The edge of a glass, counted from its middle: outwards and up. */
function edge(c: Cut, i: number, n = ROUND): [x: number, y: number] {
  const a = (i / n) * 2 * PI;
  const p = 2 / c.square;
  const [x, y] = [sign(cos(a)) * abs(cos(a)) ** p, sign(sin(a)) * abs(sin(a)) ** p];
  const out = max(0, x);
  // Pilots look down past the nose: the glass is widest below and outside.
  const sag = (c.sag ?? 0) * max(0, -y);
  return [x * c.w * (1 - sag * (x < 0 ? 0.95 : 0.12)), y * c.h + (c.lift ?? 0) * out * out * max(0, y + 0.25)];
}
/** Frame and glasses. */
export function specs(kind: Exclude<Looks['specs'], 'none'>, r: Rest): { frame: Piece; glass: Piece } {
  const c = CUTS[kind];
  const [frame, glass] = [new Smith(), new Smith()];
  const front = max(0.0305, r.nose[2] + 0.0085);
  const high = (r.eyes[0][1] + r.eyes[1][1]) / 2 - 0.0035 - (c.low ?? 0);
  // It lies before the face in one shallow curve, and leans forward a little above.
  const on = (x: number, y: number): P => [x, high + y, front - 2.3 * x * x + 0.10 * y];
  const wide = max(0.0300, (r.eyes[0][0] - r.eyes[1][0]) / 2 + 0.0008);
  const middle = max(wide, c.w + 0.0068);
  const thick = (i: number) => {
    const s = sin((i / ROUND) * 2 * PI);
    const t = min(1, max(0, s * 2 + 0.5));
    return c.rim[1] + (c.rim[0] - c.rim[1]) * t;
  };
  for (const side of c.one ? [-1] : [1, -1]) {
    const at = (x: number, y: number) => on(side * (middle + x), y);
    const line = Array.from({ length: ROUND }, (_, i) => at(...edge(c, i)));
    if (c.rim[1]) frame.wire([...line, line[0]], (t) => max(0.0004, thick(t * ROUND)), (t) => max(0.0006, 0.55 * thick(t * ROUND) + 0.0005), false, [0, 0, 1]);
    else {
      const upper = Array.from({ length: 29 }, (_, i) => at(...edge(c, -1 + i, 54)));
      frame.wire(upper, (t) => 0.0019 * (0.5 + 0.5 * sin(PI * t) ** 0.5), 0.0014, false, [0, 0, 1]);
    }
    const first = glass.at.length / 3;
    const rings = 5;
    for (let j = 0; j <= rings; j++) for (let i = 0; i < ROUND; i++) {
      const [x, y] = edge(c, i);
      const k = j / rings;
      const p = at(x * k, y * k);
      // Glass is ground rounder than the frame it sits in.
      p[2] += 0.0016 * (1 - k * k);
      glass.at.push(...p);
      glass.normal.push(...unit([4.6 * p[0] * 0.5 + side * x * k * 5, y * k * 6 - 0.1, 1]));
      glass.info.push((y * k) / c.h, k);
      if (j < rings) {
        const [a, b] = [first + i + ROUND * j, first + ((i + 1) % ROUND) + ROUND * j];
        glass.tri.push(a, b, a + ROUND, b, b + ROUND, a + ROUND);
      }
    }
    if (c.one) {
      // A fine chain runs down from it to the collar.
      const from = at(...edge(c, 5));
      const to: P = [side * 0.062, -0.150, 0.012];
      frame.wire(Array.from({ length: 26 }, (_, i) => {
        const t = i / 25;
        const p = mixed(from, to, t);
        return [p[0] + side * 0.016 * sin(PI * t), p[1] - 0.018 * sin(PI * t), p[2] + 0.008 * sin(PI * t)] as P;
      }), (t) => 0.00055 + 0.00025 * sin(t * 26 * PI), 0.0005, false, [0, 0, 1], 5);
      continue;
    }
    // The arm: from the corner past the temple, over the ear and down behind it.
    const y = c.lift ? c.h * 0.86 : c.bars ? c.h * 0.42 : c.h * 0.34;
    const corner = Array.from({ length: ROUND }, (_, i) => edge(c, i)).filter(([x]) => x > 0).sort((a, b) => abs(a[1] - y) - abs(b[1] - y))[0];
    const hinge = at(...corner);
    const out = (p: P): P => [side * p[0], p[1], p[2]];
    const [temple, ear, behind] = [r.temple, r.ear, r.behind].map(out);
    const bend: P = [side * max(abs(hinge[0]) + 0.0022, 0.0585), hinge[1], hinge[2] - 0.006];
    const past: P = [side * max(abs(temple[0]) + 0.0030, 0.066), mixed(bend, ear, 0.55)[1], temple[2] + 0.012];
    const arm: P[] = [];
    const stops = [hinge, bend, past, ear, mixed(ear, behind, 0.45), behind];
    stops[4][1] += 0.0055;
    for (let i = 0; i < stops.length - 1; i++) for (let k = 0; k < 6; k++) {
      const [a, b, d, e] = [stops[max(0, i - 1)], stops[i], stops[i + 1], stops[min(stops.length - 1, i + 2)]];
      const t = k / 6;
      const f = (q: number) => 0.5 * (2 * b[q] + t * (d[q] - a[q] + t * (2 * a[q] - 5 * b[q] + 4 * d[q] - e[q] + t * (3 * (b[q] - d[q]) + e[q] - a[q]))));
      arm.push(i ? [f(0), f(1), f(2)] : mixed(b, d, t));
    }
    arm.push(behind);
    const bold = max(...c.rim);
    frame.wire(arm, (t) => bold * (0.75 - 0.2 * t), (t) => bold * (1.25 - 0.45 * t), false, [0, 1, 0]);
    if (bold < 0.0015) {
      // Wire frames stand on two small pads.
      frame.ball([side * (r.nose[0] + 0.0092), high - 0.0045, front - 0.0075], [0.0010, 0.0030, 0.0018], undefined, 8);
      frame.wire([at(...edge(c, 26)), [side * 0.0105, high - 0.003, front - 0.0035], [side * 0.0095, high - 0.0045, front - 0.0068]], 0.00035, 0.00035, false, [0, 1, 0], 5);
    }
  }
  if (!c.one) {
    const inner = Array.from({ length: ROUND }, (_, i) => edge(c, i)).filter(([x, y]) => x < 0 && y > 0);
    const bar = (y: number, up: number, thin: number) => {
      const from = inner.slice().sort((a, b) => abs(a[1] - y) - abs(b[1] - y))[0];
      frame.wire(Array.from({ length: 13 }, (_, i) => {
        const t = i / 12;
        const p = on((middle + from[0]) * (1 - 2 * t), from[1] + up * sin(PI * t));
        return [p[0], p[1], p[2] + 0.0012 * sin(PI * t)] as P;
      }), thin, thin * 0.9, false, [0, 0, 1]);
    };
    const bold = max(...c.rim);
    bar(c.h * 0.20, 0.0028, max(0.0008, bold * 0.85));
    if (c.bars === 2) bar(c.h * 0.86, 0, 0.0008);
  }
  return { frame, glass };
}

/* ------------------------------------------------------------- the ears */

const ring = (c: P, r: number, n: number, on: (x: number, y: number) => P) => Array.from({ length: n + 1 }, (_, i) => add(c, on(cos((i / n) * 2 * PI) * r, sin((i / n) * 2 * PI) * r)));
/** The lobe looks forwards and outwards, seen from above. */
const LOBE = [0.655, 0.755] as const;
export function earrings(kind: Exclude<Looks['ring'], 'none'>, r: Rest): Piece {
  const s = new Smith();
  for (const side of [1, -1]) {
    const lobe: P = [side * r.lobe[0], r.lobe[1], r.lobe[2]];
    /** Away from the lobe, up, and along it. */
    const outer = (d: number, y = 0, l = 0): P => [lobe[0] + side * (LOBE[0] * d - LOBE[1] * l), lobe[1] + y, lobe[2] + LOBE[1] * d + LOBE[0] * l];
    s.hook = null;
    s.stuff = STUFF.fit;
    if (kind === 'pearl') {
      s.ball(outer(0.0002), 0.0022);
      s.stuff = STUFF.gem;
      s.ball(outer(0.0034, -0.0004), 0.0043, undefined, 18);
      continue;
    }
    if (kind === 'stone') {
      s.wire(ring(outer(0.0012), 0.0032, 20, (x, y) => [side * LOBE[1] * x, y, -LOBE[0] * x]), 0.0007);
      s.stuff = STUFF.gem;
      s.ball(outer(0.0014), 0.0028, undefined, 8);
      continue;
    }
    // Everything else hangs from a small stud and swings.
    s.ball(outer(0.0010), 0.0014, undefined, 10);
    s.hook = lobe;
    const down = (y: number): P => outer(0.0022, -y);
    const chain = (to: number) => s.wire(Array.from({ length: 9 }, (_, i) => down((to * i) / 8)), (t) => 0.00042 + 0.00018 * sin(t * 8 * PI), 0.00042, false, [0, 0, 1], 5);
    if (kind === 'hoop') {
      s.stuff = STUFF.gem;
      // It goes through the lobe from the front to the back.
      s.wire(ring(outer(0.0035, -0.0118), 0.0126, 40, (x, y) => [side * LOBE[0] * x, y, LOBE[1] * x]), 0.0010);
    } else if (kind === 'drop') {
      chain(0.014);
      s.stuff = STUFF.gem;
      s.ball(down(0.0205), [0.0042, 0.0070, 0.0042], (v) => (v > 0 ? 1 - 0.62 * v : 1), 16);
    } else if (kind === 'moon') {
      chain(0.007);
      s.stuff = STUFF.gem;
      const c = down(0.0165);
      // A crescent that opens upwards, facing forwards and a little outwards.
      s.wire(Array.from({ length: 25 }, (_, i) => {
        const a = PI * (1.08 + (i / 24) * 1.34);
        return add(c, [cos(a) * 0.0085 * 0.92, sin(a) * 0.0085, cos(a) * 0.0085 * -0.4 * side]);
      }), (t) => 0.0003 + 0.0024 * sin(PI * t) ** 1.2, (t) => 0.0004 + 0.0007 * sin(PI * t), false, [side * 0.4, 0, 0.92]);
      s.ball(down(0.0140), 0.0014, undefined, 10);
    } else if (kind === 'bell') {
      chain(0.008);
      s.stuff = STUFF.gem;
      s.ball(down(0.0125), 0.0052, undefined, 18);
      s.stuff = STUFF.rim;
      s.stuff = STUFF.fit;
      s.wire(ring(down(0.0125), 0.0053, 24, (x, y) => [x, 0, y]), 0.0005, 0.0005, false, [0, 1, 0], 6);
      s.ball(down(0.0182), 0.0010, undefined, 8);
    } else {
      chain(0.008);
      s.ball(down(0.0095), 0.0022, undefined, 10);
      s.stuff = STUFF.soft;
      // Silk threads, tied under the knot.
      for (let i = 0; i < 26; i++) {
        const [a, q] = [i * 2.4, Math.sqrt((i + 0.5) / 26)];
        const long = 0.030 * (1 - 0.06 * ((i * 7) % 5) / 5);
        s.wire(Array.from({ length: 5 }, (_, k) => {
          const t = k / 4;
          const w = (0.0012 + 0.0022 * min(1, t * 2.2)) * q;
          return add(down(0.0105 + long * t), [cos(a) * w, 0, sin(a) * w]);
        }), 0.00042, 0.00042, false, [0, 0, 1], 4);
      }
    }
  }
  return s;
}

/* ------------------------------------------------------------- the hair */

/** A place on the hair in a direction from the middle of the skull, and its axes there: across, up, away from the head. */
function seat(r: Rest, d: P, off: number, tilt = 0) {
  const out = unit(d);
  const at = add(SKULL, out, r.hair(out) + off);
  const x0 = unit(cross([0, 1, 0], out));
  const y0 = cross(out, x0);
  const [c, s] = [cos(tilt), sin(tilt)];
  const [x, y] = [add([0, 0, 0], add([0, 0, 0], x0, c), 1), y0];
  const ax = add(x, y, s);
  const ay = add([y0[0] * c, y0[1] * c, y0[2] * c], x0, -s);
  return (a: number, b: number, e = 0): P => add(add(add(at, ax, a), ay, b), out, e);
}
export function pinned(kind: Exclude<Looks['pin'], 'none'>, r: Rest): Piece {
  const s = new Smith();
  if (kind === 'blossom') {
    for (const [d, size, turn] of [[[0.86, 0.50, 0.34], 0.0185, 0.2], [[0.93, 0.26, 0.16], 0.0125, 0.9], [[0.74, 0.66, 0.08], 0.0100, 0.5]] as [P, number, number][]) {
      const on = seat(r, d, 0.002);
      s.stuff = STUFF.soft;
      for (const [many, k, up] of [[5, 1, 0], [5, 0.62, 0.0022]]) for (let i = 0; i < many; i++) {
        const a = turn + up * 280 + (i / many) * 2 * PI;
        s.sheet(5, 6, (u, v) => {
          const t = 0.08 + 0.92 * v;
          const w = 0.60 * sin(PI * min(0.93, 0.18 + 0.72 * t)) * (u - 0.5) * 2;
          // Petals are notched at the end, hollow, and rise towards their edge.
          const l = t * (1 - 0.16 * (1 - abs(u - 0.5) * 2) ** 2 * v ** 4);
          const [x, y] = [size * k * (l * cos(a) - w * sin(a) * 0.95), size * k * (l * sin(a) + w * cos(a) * 0.95)];
          return on(x, y, up + size * k * (0.10 + 0.34 * t * t + 0.16 * w * w));
        });
      }
      s.stuff = STUFF.fit;
      for (let i = 0; i < 7; i++) s.ball(on(cos(i * 1.05) * size * 0.13 * min(1, i), sin(i * 1.05) * size * 0.13 * min(1, i), 0.0030 + size * 0.10), size * 0.055, undefined, 6);
    }
  } else if (kind === 'stars') {
    s.stuff = STUFF.gem;
    for (const [d, size] of [[[0.80, 0.52, 0.42], 0.0110], [[0.90, 0.36, 0.26], 0.0080], [[0.95, 0.20, 0.13], 0.0060]] as [P, number][]) {
      const on = seat(r, d, 0.0015, 0.2);
      // Eight corners round a raised middle, above and below the same.
      const first = s.at.length / 3;
      for (const face of [1, -1]) {
        for (let i = 0; i < 8; i++) {
          const corner = (k: number) => {
            const a = (k / 8) * 2 * PI + PI / 2;
            const q = size * (k % 2 ? 0.36 : 1);
            return on(cos(a) * q, sin(a) * q, 0.0012);
          };
          const [a, b, m] = [corner(i), corner(i + 1), on(0, 0, 0.0012 + face * 0.0030)];
          const n = unit(cross(add(b, a, -1), add(m, a, -1)));
          for (const p of [a, b, m]) {
            s.at.push(...p);
            s.normal.push(...(n.map((v) => v * face) as P));
            s.info.push(STUFF.gem, 0);
          }
        }
      }
      for (let i = first; i < s.at.length / 3; i++) s.tri.push(i);
    }
  } else if (kind === 'comb') {
    const on = seat(r, [0.90, 0.46, -0.10], 0.001, -0.5);
    s.stuff = STUFF.gem;
    // A half moon of lacquer, its teeth in the hair, with five grains along its back.
    s.sheet(16, 5, (u, v) => {
      const a = PI * u;
      return on(cos(a) * 0.023 * (0.35 + 0.65 * v), sin(a) * 0.015 * v - 0.002, 0.0035 - 0.0045 * cos(a) ** 2 + 0.0012 * sin(PI * v));
    });
    s.wire(Array.from({ length: 21 }, (_, i) => {
      const a = (PI * i) / 20;
      return on(cos(a) * 0.023, sin(a) * 0.015 - 0.002, 0.0035 - 0.0045 * cos(a) ** 2);
    }), 0.0014);
    s.stuff = STUFF.fit;
    for (let i = 0; i < 5; i++) {
      const a = PI * (0.2 + 0.15 * i);
      s.ball(on(cos(a) * 0.0175, sin(a) * 0.0112 - 0.001, 0.0052 - 0.0045 * cos(a) ** 2), 0.0014, undefined, 8);
    }
  } else if (kind === 'ribbon') {
    s.stuff = STUFF.soft;
    const back: P = [0, 0.32, -0.95];
    const on = r.tied ? ((a: number, b: number, e = 0): P => [r.tied![0] - a, r.tied![1] + b, r.tied![2] - e]) : seat(r, back, 0.003);
    for (const side of [1, -1]) {
      // A loop that comes back to the knot, and an end that falls.
      s.sheet(18, 4, (u, v) => {
        const a = PI * 2 * u;
        const q = 0.5 - 0.5 * cos(a);
        const wide = 0.0045 + 0.0135 * q;
        return on(side * (0.004 + 0.036 * q), (v - 0.5) * 2 * wide * 0.85 + 0.007 * q, 0.004 + 0.0085 * sin(a) * (0.3 + 0.7 * q) + 0.003 * q);
      });
      s.sheet(4, 12, (u, v) => on(side * (0.003 + 0.024 * v + (u - 0.5) * (0.008 + 0.012 * v)), -0.004 - 0.068 * v + 0.006 * abs(u - 0.5) * v, 0.004 + 0.005 * sin(v * 5 + u) + 0.004 * v));
    }
    s.ball(on(0, 0.001, 0.006), [0.0055, 0.0062, 0.0045], undefined, 12);
  } else {
    s.stuff = STUFF.gem;
    const n = 44;
    const line = Array.from({ length: n + 1 }, (_, i) => {
      const a = -1.52 + (i / n) * 3.04;
      const d = unit([sin(a), cos(a), 0.36 * cos(a) + 0.14]);
      return { d, far: r.hair(d) };
    });
    // It is stiff: it lies on the locks that stand up, and does not follow every one.
    let far = line.map((q) => q.far);
    for (let k = 0; k < 6; k++) far = far.map((v, i) => max(v - 0.0012, (far[max(0, i - 1)] + v + far[min(n, i + 1)]) / 3));
    s.wire(line.map(({ d }, i) => add(SKULL, d, far[i] + 0.0012)), (t) => 0.0046 * (0.45 + 0.55 * sin(PI * t) ** 0.6), 0.0013, false, [0, 1, 0.0001], 10);
  }
  return s;
}
/** Where a ribbon is tied: on the knot, the tail or the beginning of the braid. */
export const TIED: Partial<Record<Looks['hair'], P>> = { up: [0, 0.080, -0.172], tail: [0, 0.062, -0.196], braid: [0, -0.078, -0.152] };

/** How far a hairstyle reaches in every direction: the outermost of its knots there. */
export function reach(knot: ArrayLike<number>, bare: (p: P) => number) {
  const n = knot.length / 3;
  const all = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const p: P = [knot[i * 3] - SKULL[0], knot[i * 3 + 1] - SKULL[1], knot[i * 3 + 2] - SKULL[2]];
    const l = hypot(...p) || 1;
    all.set([p[0] / l, p[1] / l, p[2] / l, l], i * 4);
  }
  return (d: P) => {
    const near: number[] = [];
    for (let i = 0; i < n; i++) if (all[i * 4] * d[0] + all[i * 4 + 1] * d[1] + all[i * 4 + 2] * d[2] > 0.994) near.push(all[i * 4 + 3]);
    // Single hairs that stand off do not carry anything.
    near.sort((a, b) => a - b);
    return max(bare(add(SKULL, d, 0.1)), near.length ? near[Math.floor(near.length * 0.86)] : 0);
  };
}
