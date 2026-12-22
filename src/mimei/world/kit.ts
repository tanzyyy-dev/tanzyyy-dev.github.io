/**
 * Geometry kit. Pure TypeScript with no DOM or three.js, because the same code
 * runs in the browser (to build the world) and in Node (to bake its light).
 *
 * Every visible surface is a grid patch that owns one rectangle ("chart") of the
 * lightmap. The packing must be deterministic: the baked images are only valid
 * for the exact sequence of calls made in plan.ts.
 */

export type Vec3 = [number, number, number];
/** Row-major 3x4 affine matrix. */
type Affine = number[];

export const TAU = Math.PI * 2;
export const ATLAS = 2048;
const PAD = 1;
/** Length of one slab of radial paving; the stone shader draws the joints. */
export const RADIAL_SLAB = 1.9;

export function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Material ids understood by the stone shader. */
export const MAT = {
  wall: 0,
  paving: 1,
  polished: 2,
  monolith: 3,
  earth: 4,
  rib: 5,
  radial: 6,
} as const;

/** Areas whose local lights can be dimmed independently at run time. */
export const REGION = {
  causeway: 0,
  plaza: 1,
  hibiki: 2,
  irodori: 3,
  toki: 4,
  nagare: 5,
  koto: 6,
  moe: 7,
  islet: 8,
  /** The paths leading to each work: 8 + k. */
  path: 8,
} as const;

export interface Chart {
  w: number;
  h: number;
  x: number;
  y: number;
  /** Which stone it belongs to; 0 for free surfaces. */
  body: number;
}

export interface Patch {
  chart: number;
  first: number;
  nu: number;
  nv: number;
  /** Casts shadows and reflects light in the baker. */
  solid: boolean;
  region: number;
  albedo: number;
}

export type Collider =
  | { kind: 'box'; x: number; z: number; hx: number; hz: number; c: number; s: number; y0: number; y1: number }
  | { kind: 'cyl'; x: number; z: number; r: number; y0: number; y1: number }
  | { kind: 'arc'; x: number; z: number; r0: number; r1: number; a0: number; a1: number; y0: number; y1: number };

export type Floor =
  | { kind: 'box'; x: number; z: number; hx: number; hz: number; c: number; s: number; y0: number; y1: number; wet?: boolean }
  | { kind: 'disc'; x: number; z: number; r0: number; r1: number; y: number; wet?: boolean };

/** Light sources that only exist while baking. */
export type BakeLight =
  | { kind: 'beam'; p: Vec3; d: Vec3; r: number; spread: number; power: number }
  | { kind: 'lamp'; p: Vec3; r: number; power: number }
  | { kind: 'panel'; p: Vec3; u: Vec3; v: Vec3; power: number };

export interface SurfaceOptions {
  mat?: number;
  density?: number;
  solid?: boolean;
  albedo?: number;
}

export interface BoxOptions extends SurfaceOptions {
  /** Euler rotation in radians, applied in Y, X, Z order. */
  r?: Vec3;
  bevel?: number;
  jitter?: number;
  /** Faces to emit, out of 'xXyYzZ' (lower case is the negative side). */
  faces?: string;
  /** Faces that are nearly hidden and only need a couple of texels. */
  faint?: string;
  collide?: boolean;
  walk?: boolean;
  wet?: boolean;
}

/** [c00, c10, c01, c11] as corner bits (1 = +x, 2 = +y, 4 = +z). */
const FACES: Record<string, { corners: [number, number, number, number]; n: Vec3; u: number; v: number }> = {
  X: { corners: [5, 1, 7, 3], n: [1, 0, 0], u: 2, v: 1 },
  x: { corners: [0, 4, 2, 6], n: [-1, 0, 0], u: 2, v: 1 },
  Y: { corners: [6, 7, 2, 3], n: [0, 1, 0], u: 0, v: 2 },
  y: { corners: [0, 1, 4, 5], n: [0, -1, 0], u: 0, v: 2 },
  Z: { corners: [4, 5, 6, 7], n: [0, 0, 1], u: 0, v: 1 },
  z: { corners: [1, 0, 3, 2], n: [0, 0, -1], u: 0, v: 1 },
};
/** Edges as [faceA, faceB, cornerA, cornerB], wound to face outwards. */
const EDGES: [string, string, number, number][] = [
  ['X', 'Y', 7, 3], ['Y', 'x', 6, 2], ['X', 'y', 1, 5], ['y', 'x', 0, 4],
  ['Z', 'Y', 6, 7], ['z', 'Y', 3, 2], ['Z', 'y', 5, 4], ['z', 'y', 0, 1],
  ['Z', 'X', 7, 5], ['X', 'z', 3, 1], ['x', 'Z', 6, 4], ['z', 'x', 2, 0],
];

export class Kit {
  pos: number[] = [];
  nrm: number[] = [];
  /** Surface coordinates in metres, for procedural detail. */
  uv: number[] = [];
  /** Chart-local coordinates, resolved to atlas coordinates by pack(). */
  st: number[] = [];
  chartOf: number[] = [];
  /** mat, region, seed, up-facing flag */
  info: number[] = [];
  index: number[] = [];
  charts: Chart[] = [];
  patches: Patch[] = [];
  colliders: Collider[] = [];
  floors: Floor[] = [];
  lights: BakeLight[] = [];

  region = 0;
  density = 9;
  private bodies = 0;
  random = mulberry(7);
  private stack: Affine[] = [[1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]];

  /* ---------------------------------------------------------- transforms */

  private get m() {
    return this.stack[this.stack.length - 1];
  }

  /** Run fn inside a frame moved by p and rotated by r (Y, then X, then Z). */
  frame(p: Vec3, r: Vec3, fn: () => void) {
    this.stack.push(multiply(this.m, compose(p, r)));
    fn();
    this.stack.pop();
  }

  point(p: Vec3): Vec3 {
    const m = this.m;
    return [
      m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3],
      m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7],
      m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11],
    ];
  }

  direction(n: Vec3): Vec3 {
    const m = this.m;
    return normalize([
      m[0] * n[0] + m[1] * n[1] + m[2] * n[2],
      m[4] * n[0] + m[5] * n[1] + m[6] * n[2],
      m[8] * n[0] + m[9] * n[1] + m[10] * n[2],
    ]);
  }

  /** Heading of the current frame around Y, as [cos, sin]. */
  private heading(): [number, number] {
    const d = this.direction([0, 0, 1]);
    const l = Math.hypot(d[0], d[2]) || 1;
    return [d[2] / l, d[0] / l];
  }

  between(a: number, b: number) {
    return a + (b - a) * this.random();
  }

  /* ------------------------------------------------------------- surfaces */

  /**
   * Parametric grid. `fn` returns position, normal and detail coordinates in
   * the current frame; w and h are the real size used for lightmap density.
   */
  grid(
    nu: number,
    nv: number,
    w: number,
    h: number,
    fn: (u: number, v: number) => { p: Vec3; n: Vec3; t?: [number, number] },
    o: SurfaceOptions = {},
  ) {
    const chart = this.chart(w, h, o.density ?? this.density);
    const first = this.pos.length / 3;
    const seed = Math.floor(this.random() * 256);
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        const u = i / nu;
        const v = j / nv;
        const q = fn(u, v);
        const n = this.direction(q.n);
        this.vertex(this.point(q.p), n, q.t ?? [u * w, v * h], u, v, chart, o.mat ?? MAT.wall, seed);
      }
    }
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = first + j * (nu + 1) + i;
        this.quad(a, a + 1, a + nu + 2, a + nu + 1);
      }
    }
    this.patches.push({
      chart, first, nu, nv, solid: o.solid ?? true, region: this.region, albedo: o.albedo ?? 0.5,
    });
  }

  private vertex(p: Vec3, n: Vec3, t: [number, number], s: number, r: number, chart: number, mat: number, seed: number) {
    this.pos.push(p[0], p[1], p[2]);
    this.nrm.push(n[0], n[1], n[2]);
    this.uv.push(t[0], t[1]);
    this.st.push(s, r);
    this.chartOf.push(chart);
    this.info.push(mat, this.region, seed, n[1] > 0.7 ? 255 : 0);
  }

  private quad(a: number, b: number, c: number, d: number) {
    this.index.push(a, b, c, a, c, d);
  }

  private chart(w: number, h: number, density: number, body = 0) {
    // Round before ceil so that engines with different trig agree on the size.
    const size = (x: number) =>
      Math.min(ATLAS - 2 * PAD, Math.max(2, Math.ceil(Math.round(x * density * 100) / 100)));
    this.charts.push({ w: size(w), h: size(h), x: 0, y: 0, body });
    return this.charts.length - 1;
  }

  /** A stone block with softened edges. */
  box(c: Vec3, s: Vec3, o: BoxOptions = {}) {
    const faces = o.faces ?? 'xXYzZ';
    const faint = o.faint ?? '';
    const bevel = Math.min(o.bevel ?? 0.04, s[0] / 4, s[1] / 4, s[2] / 4);
    const jitter = o.jitter ?? 0;
    const mat = o.mat ?? MAT.wall;
    const density = o.density ?? this.density;
    const body = ++this.bodies;
    this.frame(c, o.r ?? [0, 0, 0], () => {
      const corner: Vec3[] = [];
      for (let i = 0; i < 8; i++) {
        corner.push([
          (i & 1 ? 0.5 : -0.5) * s[0] + (this.random() - 0.5) * jitter,
          (i & 2 ? 0.5 : -0.5) * s[1] + (this.random() - 0.5) * jitter,
          (i & 4 ? 0.5 : -0.5) * s[2] + (this.random() - 0.5) * jitter,
        ]);
      }
      const seed = Math.floor(this.random() * 256);
      const ox = this.random() * 40;
      const oy = this.random() * 40;
      interface Side { chart: number; w: number; h: number; n: Vec3; at: Record<number, { p: Vec3; i: number; j: number }> }
      const sides: Record<string, Side> = {};
      /** Emit a vertex of side f; (u, v) may run past the bevel to the chart edge. */
      const emit = (f: Side, p: Vec3, n: Vec3, u: number, v: number) => {
        this.vertex(p, n, [ox + u * f.w, oy + v * f.h], u, v, f.chart, mat, seed);
        return this.pos.length / 3 - 1;
      };
      const inU = (f: Side, i: number) => (i ? 1 - bevel / f.w : bevel / f.w);
      const inV = (f: Side, j: number) => (j ? 1 - bevel / f.h : bevel / f.h);
      for (const key of 'xXyYzZ') {
        if (!faces.includes(key)) continue;
        const f = FACES[key];
        const w = s[f.u];
        const h = s[f.v];
        const side: Side = {
          chart: this.chart(w, h, faint.includes(key) ? 0.01 : density, body), w, h, n: this.direction(f.n), at: {},
        };
        sides[key] = side;
        const first = this.pos.length / 3;
        const [c00, c10, c01, c11] = f.corners.map((q) => corner[q]);
        f.corners.forEach((bits, k) => {
          const [i, j] = [k & 1, k >> 1];
          const [u, v] = [inU(side, i), inV(side, j)];
          const p = this.point([0, 1, 2].map(
            (a) => (1 - v) * ((1 - u) * c00[a] + u * c10[a]) + v * ((1 - u) * c01[a] + u * c11[a]),
          ) as Vec3);
          side.at[bits] = { p, i, j };
          emit(side, p, side.n, u, v);
        });
        this.quad(first, first + 1, first + 3, first + 2);
        this.patches.push({
          chart: side.chart, first, nu: 1, nv: 1, solid: o.solid ?? true, region: this.region, albedo: o.albedo ?? 0.5,
        });
      }
      // Bevels stay inside one chart: they stretch from its inset to its rim.
      const strong = (a: string, b: string) => (faint.includes(a) && !faint.includes(b) ? [b, a] : [a, b]);
      for (const [a, b, p, q] of EDGES) {
        if (!sides[a] || !sides[b]) continue;
        const [m, n] = strong(a, b);
        const [M, N] = [sides[m], sides[n]];
        const along = M.at[p].i !== M.at[q].i;
        const rim = (k: number): [number, number] => {
          const { i, j } = M.at[k];
          return along ? [inU(M, i), j] : [i, inV(M, j)];
        };
        const inset = (k: number): [number, number] => [inU(M, M.at[k].i), inV(M, M.at[k].j)];
        const v0 = emit(M, M.at[p].p, M.n, ...inset(p));
        const v1 = emit(M, M.at[q].p, M.n, ...inset(q));
        const v2 = emit(M, N.at[q].p, N.n, ...rim(q));
        const v3 = emit(M, N.at[p].p, N.n, ...rim(p));
        if (m === a) this.quad(v0, v1, v2, v3);
        else this.quad(v3, v2, v1, v0);
      }
      for (let i = 0; i < 8; i++) {
        const [x, y, z] = [sides[i & 1 ? 'X' : 'x'], sides[i & 2 ? 'Y' : 'y'], sides[i & 4 ? 'Z' : 'z']];
        if (!x || !y || !z) continue;
        const { i: u, j: v } = y.at[i];
        const vx = emit(y, x.at[i].p, x.n, u, v);
        const vy = emit(y, y.at[i].p, y.n, u, v);
        const vz = emit(y, z.at[i].p, z.n, u, v);
        const flip = ((i & 1) + ((i >> 1) & 1) + ((i >> 2) & 1)) % 2 === 0;
        if (flip) this.index.push(vx, vz, vy);
        else this.index.push(vx, vy, vz);
      }
    });
    if (o.collide) this.blockBox(c, s, o.r?.[1] ?? 0);
    if (o.walk) this.walkBox(c, s, o.r?.[1] ?? 0, undefined, o.wet);
  }

  /** Upright cylinder or cone; `profile` maps height 0..1 to a radius factor. */
  cylinder(
    c: Vec3,
    r0: number,
    r1: number,
    h: number,
    seg: number,
    o: SurfaceOptions & { profile?: (v: number) => number; rows?: number; cap?: boolean; collide?: boolean; walk?: boolean } = {},
  ) {
    const rows = o.rows ?? 1;
    const radius = (v: number) => (r0 + (r1 - r0) * v) * (o.profile ? o.profile(v) : 1);
    this.frame(c, [0, 0, 0], () => {
      const slope = (r0 - r1) / h;
      this.grid(seg, rows, TAU * Math.max(r0, r1), h, (u, v) => {
        const a = u * TAU;
        const r = radius(v);
        return {
          p: [Math.sin(a) * r, v * h, Math.cos(a) * r],
          n: normalize([Math.sin(a), slope, Math.cos(a)]),
          t: [u * TAU * r0, v * h],
        };
      }, o);
      if (o.cap ?? true) this.disc([0, h, 0], 0, radius(1), 0, TAU, seg, o);
    });
    if (o.collide) this.blockCylinder(c, Math.max(r0, r1), h);
    if (o.walk) {
      const p = this.point([c[0], c[1] + h, c[2]]);
      this.floors.push({ kind: 'disc', x: p[0], z: p[2], r0: 0, r1: radius(1), y: p[1] });
    }
  }

  /** Horizontal annular sector facing up (or down). Detail runs along arc and radius. */
  disc(
    c: Vec3,
    r0: number,
    r1: number,
    a0: number,
    a1: number,
    seg: number,
    o: SurfaceOptions & { down?: boolean } = {},
  ) {
    this.frame(c, [0, 0, 0], () => {
      const mid = (r0 + r1) / 2;
      const rows = Math.max(1, Math.round((r1 - r0) / 5));
      if (r0 === 0) {
        // A square chart avoids wasting texels where a polar one pinches.
        const n = Math.max(4, Math.ceil(seg / 4));
        this.grid(n, n, r1 * 1.8, r1 * 1.8, (u, v) => {
          const [x, z] = squareToDisc(u * 2 - 1, v * 2 - 1);
          const depth = z * r1 * (o.down ? 1 : -1);
          return { p: [x * r1, 0, depth], n: [0, o.down ? -1 : 1, 0], t: [x * r1, depth] };
        }, o);
        return;
      }
      // Whole slabs around a full ring, so that the joints meet at the seam.
      const full = Math.abs(a1 - a0) > TAU - 0.01;
      const reach = full ? (Math.max(3, Math.round((TAU * mid) / RADIAL_SLAB)) * RADIAL_SLAB) / TAU : mid;
      // The angle grows with u, so the radius must shrink with v to face up.
      this.grid(seg, rows, mid * Math.abs(a1 - a0), r1 - r0, (u, v) => {
        const a = a0 + (a1 - a0) * u;
        const r = o.down ? r0 + (r1 - r0) * v : r1 + (r0 - r1) * v;
        return {
          p: [Math.sin(a) * r, 0, Math.cos(a) * r],
          n: [0, o.down ? -1 : 1, 0],
          t: [(a - a0) * reach, r],
        };
      }, o);
    });
  }

  /** Vertical curved wall; `inside` turns it to face the axis. */
  arcWall(
    c: Vec3,
    r: number,
    a0: number,
    a1: number,
    h: number,
    seg: number,
    inside: boolean,
    o: SurfaceOptions & { r1?: number } = {},
  ) {
    const top = o.r1 ?? r;
    this.frame(c, [0, 0, 0], () => {
      const lean = (r - top) / h;
      this.grid(seg, 1, r * Math.abs(a1 - a0), h, (u, v) => {
        const a = inside ? a1 + (a0 - a1) * u : a0 + (a1 - a0) * u;
        const q = r + (top - r) * v;
        const k = inside ? -1 : 1;
        return {
          p: [Math.sin(a) * q, v * h, Math.cos(a) * q],
          n: normalize([Math.sin(a) * k, lean * k, Math.cos(a) * k]),
          t: [a * r, v * h],
        };
      }, o);
    });
  }

  /** Rectangular section swept along a curve that lies in the local XY plane. */
  sweep(
    curve: (t: number) => { p: Vec3; n: Vec3 },
    section: (t: number) => [number, number],
    seg: number,
    length: number,
    o: SurfaceOptions & { cap?: boolean } = {},
  ) {
    // n is the in-plane normal, a quarter turn left of travel; the binormal is local z.
    const frames = Array.from({ length: seg + 1 }, (_, i) => {
      const t = i / seg;
      const { p, n } = curve(t);
      const [w, d] = section(t);
      return { p, n: normalize(n), w, d };
    });
    const [w0, d0] = section(0.5);
    const side = (kn: number, kz: number, size: number) => {
      this.grid(seg, 1, length, size, (u, v) => {
        const f = frames[Math.round(u * seg)];
        const s = v * 2 - 1;
        const a = kn ? kn : s * kz;
        const b = kz ? kz : -s * kn;
        return {
          p: [
            f.p[0] + (f.n[0] * a * f.w) / 2,
            f.p[1] + (f.n[1] * a * f.w) / 2,
            f.p[2] + (b * f.d) / 2,
          ],
          n: kn ? [f.n[0] * kn, f.n[1] * kn, 0] : [0, 0, kz],
          t: [u * length, v * size],
        };
      }, o);
    };
    side(1, 0, d0);
    side(-1, 0, d0);
    side(0, 1, w0);
    side(0, -1, w0);
    if (!o.cap) return;
    const e = frames[seg];
    const t: Vec3 = [e.n[1], -e.n[0], 0];
    this.grid(1, 1, e.w, e.d, (u, v) => ({
      p: [
        e.p[0] + e.n[0] * (u - 0.5) * e.w,
        e.p[1] + e.n[1] * (u - 0.5) * e.w,
        e.p[2] + (v - 0.5) * e.d,
      ],
      n: t,
    }), o);
  }

  /** Course of large blocks from (x0,z0) to (x1,z1), with optional gaps and ruin. */
  masonry(
    from: [number, number],
    to: [number, number],
    y: number,
    height: number,
    thickness: number,
    o: {
      course?: number;
      block?: number;
      openings?: { at: number; w: number; h: number }[];
      ruin?: (along: number, up: number) => boolean;
      mat?: number;
      density?: number;
      collide?: boolean;
    } = {},
  ) {
    const dx = to[0] - from[0];
    const dz = to[1] - from[1];
    const length = Math.hypot(dx, dz);
    const heading = Math.atan2(-dz, dx);
    const rows = Math.max(1, Math.round(height / (o.course ?? 1.15)));
    const ch = height / rows;
    const openings = o.openings ?? [];
    this.frame([from[0], y, from[1]], [0, heading, 0], () => {
      for (let row = 0; row < rows; row++) {
        const y0 = row * ch;
        // Spans of wall left standing between the openings on this course.
        let spans: [number, number][] = [[0, length]];
        for (const g of openings) {
          if (y0 >= g.h - 0.01) continue;
          spans = spans.flatMap(([a, b]): [number, number][] => {
            const g0 = g.at - g.w / 2;
            const g1 = g.at + g.w / 2;
            if (g1 <= a || g0 >= b) return [[a, b]];
            const out: [number, number][] = [];
            if (g0 > a) out.push([a, g0]);
            if (g1 < b) out.push([g1, b]);
            return out;
          });
        }
        for (const [a, b] of spans) {
          const span = b - a;
          const count = Math.max(1, Math.round(span / (o.block ?? 2.3)));
          const cuts = [a];
          for (let i = 1; i < count; i++) {
            const shift = row % 2 ? 0.28 : -0.22;
            cuts.push(a + ((i + shift + this.between(-0.12, 0.12)) * span) / count);
          }
          cuts.push(b);
          for (let i = 0; i < count; i++) {
            const x0 = cuts[i];
            const x1 = cuts[i + 1];
            const mid = (x0 + x1) / 2;
            const inset = this.between(-0.05, 0.05);
            const turn = this.between(-0.006, 0.006);
            const drop = o.ruin?.(mid, (y0 + ch / 2) / height) ?? false;
            if (drop) continue;
            const above = row === rows - 1 || (o.ruin?.(mid, (y0 + ch * 1.5) / height) ?? false);
            this.box(
              [mid, y0 + ch / 2, inset],
              [x1 - x0 + 0.02, ch + 0.02, thickness],
              {
                r: [0, turn, 0],
                bevel: 0.045,
                jitter: 0.025,
                // The hidden bed joint is needed too, or the sky shines through it.
                faces: 'xXyYzZ',
                faint: above ? 'xXy' : 'xXyY',
                mat: o.mat ?? MAT.wall,
                density: o.density,
              },
            );
          }
        }
      }
      if (o.collide ?? true) {
        // Colliders ignore ruin above head height and follow the ground course.
        let spans: [number, number][] = [[0, length]];
        for (const g of openings) {
          spans = spans.flatMap(([a, b]): [number, number][] => {
            const g0 = g.at - g.w / 2;
            const g1 = g.at + g.w / 2;
            if (g1 <= a || g0 >= b) return [[a, b]];
            const out: [number, number][] = [];
            if (g0 > a) out.push([a, g0]);
            if (g1 < b) out.push([g1, b]);
            return out;
          });
        }
        for (const [a, b] of spans) {
          this.blockBox([(a + b) / 2, height / 2, 0], [b - a, height, thickness], 0);
        }
      }
    });
  }

  /* -------------------------------------------------- walking and blocking */

  blockBox(c: Vec3, s: Vec3, ry: number) {
    const p = this.point(c);
    const [hc, hs] = this.heading();
    const c1 = Math.cos(ry);
    const s1 = Math.sin(ry);
    this.colliders.push({
      kind: 'box', x: p[0], z: p[2], hx: s[0] / 2, hz: s[2] / 2,
      c: hc * c1 - hs * s1, s: hs * c1 + hc * s1,
      y0: p[1] - s[1] / 2, y1: p[1] + s[1] / 2,
    });
  }

  blockCylinder(c: Vec3, r: number, h: number) {
    const p = this.point(c);
    this.colliders.push({ kind: 'cyl', x: p[0], z: p[2], r, y0: p[1], y1: p[1] + h });
  }

  /** Curved wall between radii r0 and r1; angles are in the current frame. */
  blockArc(c: Vec3, r0: number, r1: number, a0: number, a1: number, h: number) {
    const p = this.point(c);
    const [hc, hs] = this.heading();
    const turn = Math.atan2(hs, hc);
    this.colliders.push({
      kind: 'arc', x: p[0], z: p[2], r0, r1, a0: a0 + turn, a1: a1 + turn, y0: p[1], y1: p[1] + h,
    });
  }

  /** Walkable rectangle. `rise` gives the heights at local -z and +z ends. */
  walkBox(c: Vec3, s: Vec3, ry: number, rise?: [number, number], wet?: boolean) {
    const p = this.point(c);
    const [hc, hs] = this.heading();
    const c1 = Math.cos(ry);
    const s1 = Math.sin(ry);
    const top = p[1] + s[1] / 2;
    const base = p[1] - c[1];
    this.floors.push({
      kind: 'box', x: p[0], z: p[2], hx: s[0] / 2, hz: s[2] / 2,
      c: hc * c1 - hs * s1, s: hs * c1 + hc * s1,
      y0: rise ? base + rise[0] : top, y1: rise ? base + rise[1] : top, wet,
    });
  }

  walkDisc(c: Vec3, r0: number, r1: number, wet?: boolean) {
    const p = this.point(c);
    this.floors.push({ kind: 'disc', x: p[0], z: p[2], r0, r1, y: p[1], wet });
  }

  beam(p: Vec3, d: Vec3, r: number, spread: number, power: number) {
    this.lights.push({ kind: 'beam', p: this.point(p), d: this.direction(d), r, spread, power });
  }

  lamp(p: Vec3, r: number, power: number) {
    this.lights.push({ kind: 'lamp', p: this.point(p), r, power });
  }

  /** One-sided rectangular emitter; faces along u x v. */
  panel(p: Vec3, u: Vec3, v: Vec3, power: number) {
    const o = this.point([0, 0, 0]);
    const minus = (a: Vec3): Vec3 => [a[0] - o[0], a[1] - o[1], a[2] - o[2]];
    this.lights.push({ kind: 'panel', p: this.point(p), u: minus(this.point(u)), v: minus(this.point(v)), power });
  }

  /* -------------------------------------------------------------- packing */

  /** Shelf-pack all charts. Returns how full the atlas is (must stay below 1). */
  pack() {
    const order = this.charts.map((_, i) => i);
    order.sort((a, b) => {
      const A = this.charts[a];
      const B = this.charts[b];
      return B.h - A.h || B.w - A.w || a - b;
    });
    let x = 0;
    let y = 0;
    let shelf = 0;
    for (const i of order) {
      const c = this.charts[i];
      const w = c.w + 2 * PAD;
      const h = c.h + 2 * PAD;
      if (x + w > ATLAS) {
        x = 0;
        y += shelf;
        shelf = 0;
      }
      c.x = x + PAD;
      c.y = y + PAD;
      x += w;
      shelf = Math.max(shelf, h);
    }
    return (y + shelf) / ATLAS;
  }

  /** Atlas coordinates (0..1) per vertex. */
  lightUv() {
    const out = new Float32Array(this.st.length);
    for (let i = 0; i < this.chartOf.length; i++) {
      const c = this.charts[this.chartOf[i]];
      out[i * 2] = (c.x + this.st[i * 2] * c.w) / ATLAS;
      out[i * 2 + 1] = (c.y + this.st[i * 2 + 1] * c.h) / ATLAS;
    }
    return out;
  }
}

/* ------------------------------------------------------------------ maths */

export function normalize(v: Vec3): Vec3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

function compose(p: Vec3, r: Vec3): Affine {
  const [cx, sx] = [Math.cos(r[0]), Math.sin(r[0])];
  const [cy, sy] = [Math.cos(r[1]), Math.sin(r[1])];
  const [cz, sz] = [Math.cos(r[2]), Math.sin(r[2])];
  // R = Ry * Rx * Rz
  return [
    cy * cz + sy * sx * sz, -cy * sz + sy * sx * cz, sy * cx, p[0],
    cx * sz, cx * cz, -sx, p[1],
    -sy * cz + cy * sx * sz, sy * sz + cy * sx * cz, cy * cx, p[2],
  ];
}

function multiply(a: Affine, b: Affine): Affine {
  const o: Affine = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      o.push(
        a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0),
      );
    }
  }
  return o;
}

/** Area-preserving-ish map from the unit square to the unit disc. */
function squareToDisc(x: number, y: number): [number, number] {
  if (x === 0 && y === 0) return [0, 0];
  const [r, p] = Math.abs(x) > Math.abs(y)
    ? [x, (Math.PI / 4) * (y / x)]
    : [y, Math.PI / 2 - (Math.PI / 4) * (x / y)];
  return [r * Math.cos(p), r * Math.sin(p)];
}
