/**
 * Bakes the light of the museum (src/mimei/world/plan.ts) into two images.
 *
 *   npm run mimei:bake            full quality, a few minutes
 *   npm run mimei:bake -- draft   quick look
 *
 * light/a.webp  r: sky before dawn  g: shafts from above  b: lamps and works
 * light/b.webp  r, g, b: the rising sun at three heights
 *
 * Values are stored as sqrt(irradiance / RANGE). Everything is deterministic.
 */
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { cpus } from 'node:os';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { ATLAS, mulberry } from '../../src/mimei/world/kit';
import { RING, axisAngle, buildWorld } from '../../src/mimei/world/plan';
import { LIGHT_RANGE, SUN } from '../../src/mimei/world/light';

const CH = 6; // sky, shaft, local, sun0, sun1, sun2
const PASSES = process.argv.includes('draft') || workerData?.draft ? [16, 24] : [48, 64, 192];
const DIRECT = PASSES.length === 2 ? 6 : 24;
const EPS = 0.012;
const FIREFLY = 7;

interface Shared {
  draft: boolean;
  bvh: BvhData;
  light: SharedArrayBuffer;
  previous: SharedArrayBuffer;
  direct: SharedArrayBuffer;
  valid: SharedArrayBuffer;
  counter: SharedArrayBuffer;
}

/* -------------------------------------------------------------- the scene */

const { kit } = buildWorld();

interface Tri { patch: number; i: number; j: number; half: 0 | 1; ring: boolean; v: number[] }

function triangles(): Tri[] {
  const out: Tri[] = [];
  const at = (i: number) => [kit.pos[i * 3], kit.pos[i * 3 + 1], kit.pos[i * 3 + 2]];
  kit.patches.forEach((p, patch) => {
    if (!p.solid) return;
    for (let j = 0; j < p.nv; j++) {
      for (let i = 0; i < p.nu; i++) {
        const a = p.first + j * (p.nu + 1) + i;
        const [A, B, C, D] = [at(a), at(a + 1), at(a + p.nu + 2), at(a + p.nu + 1)];
        out.push({ patch, i, j, half: 0, ring: false, v: [...A, ...B, ...C] });
        out.push({ patch, i, j, half: 1, ring: false, v: [...A, ...C, ...D] });
      }
    }
  });
  // The completed ring only exists once the sun does, so only sunlight sees it.
  const steps = 84;
  for (let s = 0; s < steps; s++) {
    const mid = ((s + 0.5) / steps) * Math.PI * 2;
    const off = Math.abs(Math.atan2(Math.sin(mid - axisAngle(0)), Math.cos(mid - axisAngle(0))));
    if (off < Math.PI / 7) continue;
    const ring = (q: number, a: number, y: number) => [Math.sin(a) * q, y, Math.cos(a) * q];
    const a0 = (s / steps) * Math.PI * 2;
    const a1 = ((s + 1) / steps) * Math.PI * 2;
    const [r0, r1] = [RING.radius - RING.width / 2, RING.radius + RING.width / 2];
    const [y0, y1] = [RING.y - RING.height / 2, RING.y + RING.height / 2];
    const quad = (a: number[], b: number[], c: number[], d: number[]) => {
      out.push({ patch: -1, i: 0, j: 0, half: 0, ring: true, v: [...a, ...b, ...c] });
      out.push({ patch: -1, i: 0, j: 0, half: 0, ring: true, v: [...a, ...c, ...d] });
    };
    quad(ring(r1, a0, y0), ring(r1, a1, y0), ring(r1, a1, y1), ring(r1, a0, y1));
    quad(ring(r0, a0, y0), ring(r0, a1, y0), ring(r0, a1, y1), ring(r0, a0, y1));
    quad(ring(r0, a0, y0), ring(r1, a0, y0), ring(r1, a1, y0), ring(r0, a1, y0));
    quad(ring(r0, a0, y1), ring(r1, a0, y1), ring(r1, a1, y1), ring(r0, a1, y1));
  }
  return out;
}

/* -------------------------------------------------------------------- BVH */

interface BvhData { bounds: Float32Array; link: Int32Array; tri: Float32Array; meta: Int32Array }

/** Views on shared memory, so that the tree is built once for all threads. */
const sharedFloats = (from: ArrayLike<number>) => {
  const out = new Float32Array(new SharedArrayBuffer(from.length * 4));
  out.set(from);
  return out;
};
const sharedInts = (from: ArrayLike<number>) => {
  const out = new Int32Array(new SharedArrayBuffer(from.length * 4));
  out.set(from);
  return out;
};

class Bvh {
  t = 0;
  hit = -1;
  u = 0;
  v = 0;
  private stack = new Int32Array(96);
  meta: Int32Array;
  tri: Float32Array;

  constructor(private data: BvhData) {
    this.meta = data.meta;
    this.tri = data.tri;
  }

  static build(tris: Tri[]): BvhData {
    const n = tris.length;
    const lo = new Float32Array(n * 3);
    const hi = new Float32Array(n * 3);
    const mid = new Float32Array(n * 3);
    tris.forEach((t, i) => {
      for (let a = 0; a < 3; a++) {
        lo[i * 3 + a] = Math.min(t.v[a], t.v[3 + a], t.v[6 + a]) - 1e-4;
        hi[i * 3 + a] = Math.max(t.v[a], t.v[3 + a], t.v[6 + a]) + 1e-4;
        mid[i * 3 + a] = (lo[i * 3 + a] + hi[i * 3 + a]) / 2;
      }
    });
    const order = Int32Array.from({ length: n }, (_, i) => i);
    const bounds: number[] = [];
    const link: number[] = [];
    const area = (b: number[]) => {
      const [x, y, z] = [b[3] - b[0], b[4] - b[1], b[5] - b[2]];
      return x * y + y * z + z * x;
    };
    const empty = () => [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    const grow = (b: number[], i: number) => {
      for (let a = 0; a < 3; a++) {
        if (lo[i * 3 + a] < b[a]) b[a] = lo[i * 3 + a];
        if (hi[i * 3 + a] > b[3 + a]) b[3 + a] = hi[i * 3 + a];
      }
    };
    const merge = (a: number[], b: number[]) => [
      Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2]),
      Math.max(a[3], b[3]), Math.max(a[4], b[4]), Math.max(a[5], b[5]),
    ];
    const build = (from: number, to: number): number => {
      const id = link.length / 2;
      const box = empty();
      const cb = empty();
      for (let k = from; k < to; k++) {
        grow(box, order[k]);
        for (let a = 0; a < 3; a++) {
          cb[a] = Math.min(cb[a], mid[order[k] * 3 + a]);
          cb[3 + a] = Math.max(cb[3 + a], mid[order[k] * 3 + a]);
        }
      }
      bounds.push(...box);
      link.push(from, to - from);
      if (to - from <= 3) return id;
      const BINS = 12;
      let best = Infinity;
      let axis = -1;
      let split = 0;
      for (let a = 0; a < 3; a++) {
        const w = cb[3 + a] - cb[a];
        if (w < 1e-5) continue;
        const boxes = Array.from({ length: BINS }, empty);
        const counts = new Array(BINS).fill(0);
        for (let k = from; k < to; k++) {
          const b = Math.min(BINS - 1, Math.floor(((mid[order[k] * 3 + a] - cb[a]) / w) * BINS));
          counts[b]++;
          grow(boxes[b], order[k]);
        }
        const right = new Array(BINS).fill(0);
        let acc = empty();
        let c = 0;
        for (let b = BINS - 1; b > 0; b--) {
          acc = merge(acc, boxes[b]);
          c += counts[b];
          right[b] = c ? area(acc) * c : Infinity;
        }
        acc = empty();
        c = 0;
        for (let b = 0; b < BINS - 1; b++) {
          acc = merge(acc, boxes[b]);
          c += counts[b];
          const cost = (c ? area(acc) * c : Infinity) + right[b + 1];
          if (cost < best) {
            best = cost;
            axis = a;
            split = cb[a] + (w * (b + 1)) / BINS;
          }
        }
      }
      if (axis < 0 || best >= area(box) * (to - from) + area(box)) {
        if (to - from <= 8) return id;
        if (axis < 0) axis = 0;
      }
      let i = from;
      let j = to - 1;
      while (i <= j) {
        if (mid[order[i] * 3 + axis] < split) i++;
        else {
          const s = order[i];
          order[i] = order[j];
          order[j--] = s;
        }
      }
      if (i === from || i === to) i = (from + to) >> 1;
      const l = build(from, i);
      const r = build(i, to);
      link[id * 2] = l;
      link[id * 2 + 1] = -r;
      return id;
    };
    build(0, n);
    const tri = sharedFloats({ length: n * 9 });
    const meta = sharedInts({ length: n * 5 });
    order.forEach((o, k) => {
      const { v, patch, i, j, half, ring } = tris[o];
      tri.set([v[0], v[1], v[2], v[3] - v[0], v[4] - v[1], v[5] - v[2], v[6] - v[0], v[7] - v[1], v[8] - v[2]], k * 9);
      meta.set([patch, i, j, half, ring ? 1 : 0], k * 5);
    });
    return { bounds: sharedFloats(bounds), link: sharedInts(link), tri, meta };
  }

  /** Nearest hit, or any hit when `any`. Ring triangles count only if `ring`. */
  trace(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, far: number, any: boolean, ring: boolean) {
    const { bounds, link, tri, meta } = this.data;
    const stack = this.stack;
    const ix = 1 / (Math.abs(dx) < 1e-9 ? 1e-9 : dx);
    const iy = 1 / (Math.abs(dy) < 1e-9 ? 1e-9 : dy);
    const iz = 1 / (Math.abs(dz) < 1e-9 ? 1e-9 : dz);
    this.hit = -1;
    let best = far;
    let sp = 0;
    let node = 0;
    const enter = (id: number) => {
      const b = id * 6;
      const x0 = (bounds[b] - ox) * ix;
      const x1 = (bounds[b + 3] - ox) * ix;
      const y0 = (bounds[b + 1] - oy) * iy;
      const y1 = (bounds[b + 4] - oy) * iy;
      const z0 = (bounds[b + 2] - oz) * iz;
      const z1 = (bounds[b + 5] - oz) * iz;
      const near = Math.max(x0 < x1 ? x0 : x1, y0 < y1 ? y0 : y1, z0 < z1 ? z0 : z1, 0);
      const away = Math.min(x0 > x1 ? x0 : x1, y0 > y1 ? y0 : y1, z0 > z1 ? z0 : z1, best);
      return near <= away ? near : -1;
    };
    if (enter(0) < 0) return false;
    for (;;) {
      const second = link[node * 2 + 1];
      if (second > 0) {
        const first = link[node * 2];
        for (let k = first; k < first + second; k++) {
          const q = k * 9;
          const e1x = tri[q + 3], e1y = tri[q + 4], e1z = tri[q + 5];
          const e2x = tri[q + 6], e2y = tri[q + 7], e2z = tri[q + 8];
          const px = dy * e2z - dz * e2y;
          const py = dz * e2x - dx * e2z;
          const pz = dx * e2y - dy * e2x;
          const det = e1x * px + e1y * py + e1z * pz;
          if (det > -1e-12 && det < 1e-12) continue;
          const inv = 1 / det;
          const tx = ox - tri[q], ty = oy - tri[q + 1], tz = oz - tri[q + 2];
          const u = (tx * px + ty * py + tz * pz) * inv;
          if (u < 0 || u > 1) continue;
          const qx = ty * e1z - tz * e1y;
          const qy = tz * e1x - tx * e1z;
          const qz = tx * e1y - ty * e1x;
          const v = (dx * qx + dy * qy + dz * qz) * inv;
          if (v < 0 || u + v > 1) continue;
          const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
          if (t < 1e-4 || t >= best) continue;
          if (!ring && meta[k * 5 + 4]) continue;
          best = t;
          this.hit = k;
          this.u = u;
          this.v = v;
          if (any) return true;
        }
      } else {
        const l = link[node * 2];
        const r = -second;
        const tl = enter(l);
        const tr = enter(r);
        if (tl >= 0 && tr >= 0) {
          if (tl < tr) {
            stack[sp++] = r;
            node = l;
          } else {
            stack[sp++] = l;
            node = r;
          }
          continue;
        }
        if (tl >= 0) { node = l; continue; }
        if (tr >= 0) { node = r; continue; }
      }
      if (sp === 0) break;
      node = stack[--sp];
    }
    this.t = best;
    return this.hit >= 0;
  }
}

/* -------------------------------------------------------------------- sky */

/**
 * Radiance before dawn. A cold band lies on the northern horizon, ahead of
 * whoever arrives, so the stones stand against it. The sun will rise behind.
 */
function sky(x: number, y: number, z: number) {
  const up = Math.max(0, y);
  const low = (1 - up) ** 4;
  const north = (0.5 - (0.5 * z) / (Math.hypot(x, z) || 1)) ** 3;
  return 0.3 + 0.32 * low + 2.7 * low * north;
}
const SKY_NORM = (() => {
  // Irradiance of open level ground becomes 1.
  let sum = 0;
  const n = 200;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const r = Math.sqrt((i + 0.5) / n);
      const p = ((j + 0.5) / n) * Math.PI * 2;
      sum += sky(r * Math.cos(p), Math.sqrt(1 - r * r), r * Math.sin(p));
    }
  }
  return (n * n) / sum;
})();

/* ---------------------------------------------------------------- texels */

const index = (x: number, y: number) => (y * ATLAS + x) * CH;

/** Visit every texel of a patch between two chart rows. */
function texels(
  patch: number,
  y0: number,
  y1: number,
  fn: (o: number, px: number, py: number, pz: number, nx: number, ny: number, nz: number) => void,
) {
  const p = kit.patches[patch];
  const c = kit.charts[p.chart];
  const { pos, nrm } = kit;
  for (let y = y0; y < y1; y++) {
    const t = ((y + 0.5) / c.h) * p.nv;
    const j = Math.min(p.nv - 1, Math.floor(t));
    const v = t - j;
    for (let x = 0; x < c.w; x++) {
      const s = ((x + 0.5) / c.w) * p.nu;
      const i = Math.min(p.nu - 1, Math.floor(s));
      const u = s - i;
      const a = (p.first + j * (p.nu + 1) + i) * 3;
      const b = a + 3;
      const d = a + (p.nu + 1) * 3;
      const e = d + 3;
      const w0 = (1 - u) * (1 - v), w1 = u * (1 - v), w2 = (1 - u) * v, w3 = u * v;
      let nx = nrm[a] * w0 + nrm[b] * w1 + nrm[d] * w2 + nrm[e] * w3;
      let ny = nrm[a + 1] * w0 + nrm[b + 1] * w1 + nrm[d + 1] * w2 + nrm[e + 1] * w3;
      let nz = nrm[a + 2] * w0 + nrm[b + 2] * w1 + nrm[d + 2] * w2 + nrm[e + 2] * w3;
      const l = 1 / Math.hypot(nx, ny, nz);
      nx *= l; ny *= l; nz *= l;
      fn(
        index(c.x + x, c.y + y),
        pos[a] * w0 + pos[b] * w1 + pos[d] * w2 + pos[e] * w3 + nx * EPS,
        pos[a + 1] * w0 + pos[b + 1] * w1 + pos[d + 1] * w2 + pos[e + 1] * w3 + ny * EPS,
        pos[a + 2] * w0 + pos[b + 2] * w1 + pos[d + 2] * w2 + pos[e + 2] * w3 + nz * EPS,
        nx, ny, nz,
      );
    }
  }
}

/* ---------------------------------------------------------------- worker */

function work(shared: Shared) {
  const bvh = new Bvh(shared.bvh);
  const light = new Float32Array(shared.light);
  const previous = new Float32Array(shared.previous);
  const direct = new Float32Array(shared.direct);
  const valid = new Uint8Array(shared.valid);
  const counter = new Int32Array(shared.counter);
  const jobs = schedule();
  const suns = SUN.map(({ height, turn }) => {
    const [e, a] = [(height * Math.PI) / 180, (turn * Math.PI) / 180];
    return [-Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
  });

  const shoot = (seedBase: number, job: number[]) => {
    const [patch, y0, y1] = job;
    const rnd = mulberry(seedBase + patch * 7919 + y0 * 104729);
    texels(patch, y0, y1, (o, px, py, pz, nx, ny, nz) => {
      if (py < -0.3) return;
      for (const l of kit.lights) {
        if (l.kind === 'beam') {
          // Distance along and away from the beam axis.
          const s = (px - l.p[0]) * l.d[0] + (py - l.p[1]) * l.d[1] + (pz - l.p[2]) * l.d[2];
          const cos = -(nx * l.d[0] + ny * l.d[1] + nz * l.d[2]);
          if (s <= 0 || cos <= 0) continue;
          const ax = px - l.p[0] - l.d[0] * s, ay = py - l.p[1] - l.d[1] * s, az = pz - l.p[2] - l.d[2] * s;
          const off = Math.hypot(ax, ay, az);
          if (off > l.r + l.spread * s + 0.4) continue;
          let seen = 0;
          for (let i = 0; i < DIRECT; i++) {
            const a = rnd() * Math.PI * 2, q = Math.sqrt(rnd()) * l.r * 1.15;
            const tx = l.p[0] + Math.cos(a) * q - px, ty = l.p[1] - py, tz = l.p[2] + Math.sin(a) * q - pz;
            const d = Math.hypot(tx, ty, tz);
            if (!bvh.trace(px, py, pz, tx / d, ty / d, tz / d, d, true, false)) seen++;
          }
          direct[o + 1] += (l.power * cos * seen) / DIRECT;
        } else if (l.kind === 'lamp') {
          const d0 = Math.hypot(l.p[0] - px, l.p[1] - py, l.p[2] - pz);
          if (l.power / (d0 * d0) < 0.002) continue;
          let sum = 0;
          for (let i = 0; i < DIRECT; i++) {
            const z = rnd() * 2 - 1, a = rnd() * Math.PI * 2, q = Math.sqrt(1 - z * z) * l.r;
            const tx = l.p[0] + Math.cos(a) * q - px, ty = l.p[1] + z * l.r - py, tz = l.p[2] + Math.sin(a) * q - pz;
            const d2 = tx * tx + ty * ty + tz * tz;
            const d = Math.sqrt(d2);
            const cos = (tx * nx + ty * ny + tz * nz) / d;
            if (cos <= 0) continue;
            if (!bvh.trace(px, py, pz, tx / d, ty / d, tz / d, d - l.r, true, false)) sum += cos / Math.max(d2, l.r * l.r);
          }
          direct[o + 2] += (l.power * sum) / DIRECT;
        } else {
          const cx = l.p[0] + (l.u[0] + l.v[0]) / 2 - px, cz = l.p[2] + (l.u[2] + l.v[2]) / 2 - pz;
          if (cx * cx + cz * cz > 1600) continue;
          const mx = l.u[1] * l.v[2] - l.u[2] * l.v[1], my = l.u[2] * l.v[0] - l.u[0] * l.v[2], mz = l.u[0] * l.v[1] - l.u[1] * l.v[0];
          const area = Math.hypot(mx, my, mz);
          let sum = 0;
          for (let i = 0; i < DIRECT; i++) {
            const a = rnd(), b = rnd();
            const tx = l.p[0] + l.u[0] * a + l.v[0] * b - px, ty = l.p[1] + l.u[1] * a + l.v[1] * b - py, tz = l.p[2] + l.u[2] * a + l.v[2] * b - pz;
            const d2 = tx * tx + ty * ty + tz * tz;
            const d = Math.sqrt(d2);
            const cos = (tx * nx + ty * ny + tz * nz) / d;
            const out = -(tx * mx + ty * my + tz * mz) / (d * area);
            if (cos <= 0 || out <= 0) continue;
            if (!bvh.trace(px, py, pz, tx / d, ty / d, tz / d, d - 0.02, true, false)) sum += (cos * out) / Math.max(d2, 0.2);
          }
          direct[o + 2] += (l.power * area * sum) / DIRECT;
        }
      }
      suns.forEach(([sx, sy, sz], c) => {
        if (nx * sx + ny * sy + nz * sz <= -0.02) return;
        let sum = 0;
        for (let i = 0; i < DIRECT; i++) {
          const j = 0.017;
          let dx = sx + (rnd() - 0.5) * 2 * j, dy = sy + (rnd() - 0.5) * 2 * j, dz = sz + (rnd() - 0.5) * 2 * j;
          const d = 1 / Math.hypot(dx, dy, dz);
          dx *= d; dy *= d; dz *= d;
          const cos = dx * nx + dy * ny + dz * nz;
          if (cos > 0 && !bvh.trace(px, py, pz, dx, dy, dz, 1e4, true, true)) sum += cos;
        }
        direct[o + 3 + c] += sum / DIRECT;
      });
    });
  };

  const lookup = new Float32Array(CH);
  const fetch = (k: number) => {
    // Irradiance stored at the surface that ray k hit.
    const m = k * 5;
    const p = kit.patches[bvh.meta[m]];
    const c = kit.charts[p.chart];
    const [fu, fv] = bvh.meta[m + 3] ? [bvh.u, bvh.u + bvh.v] : [bvh.u + bvh.v, bvh.v];
    const x = c.x + Math.min(c.w - 1, Math.floor(((bvh.meta[m + 1] + fu) / p.nu) * c.w));
    const y = c.y + Math.min(c.h - 1, Math.floor(((bvh.meta[m + 2] + fv) / p.nv) * c.h));
    const o = index(x, y);
    // A cap keeps rays that find the inside of a lantern from leaving sparks.
    for (let q = 0; q < CH; q++) lookup[q] = Math.min(FIREFLY, previous[o + q] + direct[o + q]) * p.albedo;
  };

  const gather = (pass: number, job: number[]) => {
    const [patch, y0, y1] = job;
    const rnd = mulberry(99991 * (pass + 1) + patch * 7919 + y0 * 104729);
    const n = PASSES[pass];
    const side = Math.floor(Math.sqrt(n));
    const total = side * side;
    const acc = new Float64Array(CH);
    texels(patch, y0, y1, (o, px, py, pz, nx, ny, nz) => {
      acc.fill(0);
      let back = 0;
      if (py < -0.3) {
        valid[o / CH] = 0;
        return;
      }
      // Tangent frame around the normal.
      const sg = nz >= 0 ? 1 : -1;
      const ka = -1 / (sg + nz);
      const kb = nx * ny * ka;
      const t1x = 1 + sg * nx * nx * ka, t1y = sg * kb, t1z = -sg * nx;
      const t2x = kb, t2y = sg + ny * ny * ka, t2z = -ny;
      for (let i = 0; i < total; i++) {
        const r1 = ((i % side) + rnd()) / side;
        const r2 = (Math.floor(i / side) + rnd()) / side;
        const q = Math.sqrt(r1), a = r2 * Math.PI * 2;
        const lx = q * Math.cos(a), ly = q * Math.sin(a), lz = Math.sqrt(1 - r1);
        const dx = t1x * lx + t2x * ly + nx * lz;
        const dy = t1y * lx + t2y * ly + ny * lz;
        const dz = t1z * lx + t2z * ly + nz * lz;
        const sea = dy < -1e-4 ? -py / dy : Infinity;
        const got = bvh.trace(px, py, pz, dx, dy, dz, 1e4, false, false);
        if (got && bvh.t < sea) {
          const k = bvh.hit * 9;
          const T = bvh.tri;
          const gx = T[k + 4] * T[k + 8] - T[k + 5] * T[k + 7];
          const gy = T[k + 5] * T[k + 6] - T[k + 3] * T[k + 8];
          const gz = T[k + 3] * T[k + 7] - T[k + 4] * T[k + 6];
          if (gx * dx + gy * dy + gz * dz > 0) {
            if (bvh.t < 1.2) back++;
            continue;
          }
          fetch(bvh.hit);
          for (let c = 0; c < CH; c++) acc[c] += lookup[c];
        } else if (sea < 1e5) {
          // The still sea hands back part of the sky.
          const f = 0.05 + 0.95 * (1 + dy) ** 5;
          acc[0] += f * sky(dx, -dy, dz) * SKY_NORM + 0.015;
          if (dz > 0) for (let c = 0; c < 3; c++) acc[3 + c] += f * dz ** 24 * 0.5;
        } else {
          acc[0] += sky(dx, dy, dz) * SKY_NORM;
        }
      }
      valid[o / CH] = back / total > 0.24 ? 0 : 1;
      for (let c = 0; c < CH; c++) light[o + c] = acc[c] / total;
    });
  };

  parentPort!.on('message', (pass: number) => {
    if (pass === -2) process.exit(0);
    for (;;) {
      const j = Atomics.add(counter, 0, 1);
      if (j >= jobs.length) break;
      if (pass === -1) shoot(12345, jobs[j]);
      else gather(pass, jobs[j]);
    }
    parentPort!.postMessage(pass);
  });
  parentPort!.postMessage('ready');
}

/** Split large charts into bands so that threads stay busy. */
function schedule() {
  const jobs: number[][] = [];
  kit.patches.forEach((p, i) => {
    const c = kit.charts[p.chart];
    const band = Math.max(1, Math.ceil(6000 / c.w));
    for (let y = 0; y < c.h; y += band) jobs.push([i, y, Math.min(c.h, y + band)]);
  });
  return jobs;
}

/* ------------------------------------------------------------------ main */

/** Edge-aware blur of the bounced light inside each chart. */
function denoise(light: Float32Array, valid: Uint8Array) {
  const R = 3;
  const out = Float32Array.from(light);
  for (const c of kit.charts) {
    if (c.w < 5 || c.h < 5) continue;
    for (let y = 0; y < c.h; y++) {
      for (let x = 0; x < c.w; x++) {
        const o = index(c.x + x, c.y + y);
        if (!valid[o / CH]) continue;
        for (let q = 0; q < CH; q++) {
          const v0 = light[o + q];
          let sum = 0;
          let weight = 0;
          for (let j = -R; j <= R; j++) {
            const yy = y + j;
            if (yy < 0 || yy >= c.h) continue;
            for (let i = -R; i <= R; i++) {
              const xx = x + i;
              if (xx < 0 || xx >= c.w) continue;
              const p = index(c.x + xx, c.y + yy);
              if (!valid[p / CH]) continue;
              const d = (light[p + q] - v0) / (0.22 * v0 + 0.012);
              const w = Math.exp(-(i * i + j * j) / 7 - d * d);
              sum += light[p + q] * w;
              weight += w;
            }
          }
          out[o + q] = sum / weight;
        }
      }
    }
  }
  light.set(out);
}

/**
 * Faces buried between two stones have no light of their own, yet an uneven
 * joint shows a strip of them: each part borrows some from the nearest open
 * face of its stone, so that a wall stays dark inside and light outside.
 */
function lend(light: Float32Array, valid: Uint8Array) {
  interface Face { at: number[]; n: number[]; mean: Float64Array }
  const open = new Map<number, Face[]>();
  const small = (i: number) => {
    const c = kit.charts[kit.patches[i].chart];
    return c.w * c.h <= 4;
  };
  kit.patches.forEach((p, i) => {
    const c = kit.charts[p.chart];
    if (!c.body || small(i)) return;
    const f: Face = { at: [0, 0, 0], n: [0, 1, 0], mean: new Float64Array(CH) };
    let n = 0;
    texels(i, 0, c.h, (o, x, y, z, nx, ny, nz) => {
      if (!valid[o / CH]) return;
      for (let q = 0; q < CH; q++) f.mean[q] += light[o + q];
      f.at = [f.at[0] + x, f.at[1] + y, f.at[2] + z];
      f.n = [nx, ny, nz];
      n++;
    });
    if (!n) return;
    f.at = f.at.map((v) => v / n);
    f.mean = f.mean.map((v) => v / n);
    open.set(c.body, [...(open.get(c.body) ?? []), f]);
  });
  kit.patches.forEach((p, i) => {
    const c = kit.charts[p.chart];
    const faces = open.get(c.body);
    if (!c.body || !faces || !small(i)) return;
    texels(i, 0, c.h, (o, x, y, z) => {
      const away = (f: Face) => Math.abs(f.n[0] * (x - f.at[0]) + f.n[1] * (y - f.at[1]) + f.n[2] * (z - f.at[2]));
      const near = faces.reduce((a, b) => (away(b) < away(a) ? b : a));
      // A door jamb is dim, a joint is black: only the joint needs help.
      const own = valid[o / CH] ? light[o] + light[o + 1] + light[o + 2] : 0;
      if (own > 0.15 * (near.mean[0] + near.mean[1] + near.mean[2])) return;
      for (let q = 0; q < CH; q++) light[o + q] = Math.max(valid[o / CH] ? light[o + q] : 0, 0.4 * near.mean[q]);
      valid[o / CH] = 1;
    });
  });
}

/** Replace texels buried inside other stones, then bleed chart edges outwards. */
function repair(light: Float32Array, valid: Uint8Array) {
  for (const c of kit.charts) {
    for (let round = 0; round < 24; round++) {
      let bad = 0;
      const fix: [number, number[]][] = [];
      for (let y = 0; y < c.h; y++) {
        for (let x = 0; x < c.w; x++) {
          const o = index(c.x + x, c.y + y);
          if (valid[o / CH]) continue;
          bad++;
          const sum = new Array(CH).fill(0);
          let n = 0;
          for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
            const xx = x + i, yy = y + j;
            if (xx < 0 || yy < 0 || xx >= c.w || yy >= c.h) continue;
            const p = index(c.x + xx, c.y + yy);
            if (!valid[p / CH]) continue;
            for (let q = 0; q < CH; q++) sum[q] += light[p + q];
            n++;
          }
          if (n) fix.push([o, sum.map((s) => s / n)]);
        }
      }
      for (const [o, v] of fix) {
        light.set(v, o);
        valid[o / CH] = 1;
      }
      if (!bad || !fix.length) break;
    }
    for (let y = -1; y <= c.h; y++) {
      for (let x = -1; x <= c.w; x++) {
        if (x >= 0 && y >= 0 && x < c.w && y < c.h) continue;
        const sx = Math.min(c.w - 1, Math.max(0, x));
        const sy = Math.min(c.h - 1, Math.max(0, y));
        const from = index(c.x + sx, c.y + sy);
        light.copyWithin(index(c.x + x, c.y + y), from, from + CH);
      }
    }
  }
}

async function main() {
  const draft = PASSES.length === 2;
  const started = performance.now();
  const size = ATLAS * ATLAS * CH * 4;
  const shared: Shared = {
    draft,
    bvh: Bvh.build(triangles()),
    light: new SharedArrayBuffer(size),
    previous: new SharedArrayBuffer(size),
    direct: new SharedArrayBuffer(size),
    valid: new SharedArrayBuffer(ATLAS * ATLAS),
    counter: new SharedArrayBuffer(4),
  };
  const threads = cpus().length;
  const self = fileURLToPath(import.meta.url);
  const workers = await Promise.all(
    Array.from({ length: threads }, () => new Promise<Worker>((ok, fail) => {
      const w = new Worker(self, { workerData: shared });
      w.once('message', () => ok(w));
      w.once('error', fail);
    })),
  );
  const run = async (pass: number) => {
    Atomics.store(new Int32Array(shared.counter), 0, 0);
    await Promise.all(workers.map((w) => new Promise((ok) => {
      w.once('message', ok);
      w.postMessage(pass);
    })));
    console.log(pass < 0 ? 'direct' : `bounce ${pass + 1}`, ((performance.now() - started) / 1000).toFixed(1) + ' s');
  };
  const light = new Float32Array(shared.light);
  const direct = new Float32Array(shared.direct);
  const valid = new Uint8Array(shared.valid);
  await run(-1);
  for (let i = 0; i < PASSES.length; i++) {
    await run(i);
    if (i < PASSES.length - 1) new Float32Array(shared.previous).set(light);
  }
  workers.forEach((w) => w.postMessage(-2));

  denoise(light, valid);
  for (let i = 0; i < light.length; i++) light[i] += direct[i];
  lend(light, valid);
  repair(light, valid);

  const peak = new Array(CH).fill(0);
  const rnd = mulberry(5);
  const images = [0, 3].map((base) => {
    const out = Buffer.alloc(ATLAS * ATLAS * 3);
    for (let i = 0; i < ATLAS * ATLAS; i++) {
      for (let c = 0; c < 3; c++) {
        const v = light[i * CH + base + c];
        peak[base + c] = Math.max(peak[base + c], v);
        const e = Math.sqrt(Math.min(1, v / LIGHT_RANGE[base + c])) * 255;
        out[i * 3 + c] = Math.min(255, Math.floor(e + rnd()));
      }
    }
    return out;
  });
  console.log('images ready', ((performance.now() - started) / 1000).toFixed(1) + ' s');
  console.log('peaks', peak.map((p) => p.toFixed(2)).join(' '), 'ranges', LIGHT_RANGE.join(' '));
  const dir = fileURLToPath(new URL('../../public/mimei/light/', import.meta.url));
  mkdirSync(dir, { recursive: true });
  for (const [i, name] of ['a', 'b'].entries()) {
    const raw = () => sharp(images[i], { raw: { width: ATLAS, height: ATLAS, channels: 3 } });
    const webp = { quality: 88, effort: draft ? 1 : 6, smartSubsample: true };
    const [full, half] = await Promise.all([
      raw().webp(webp).toFile(`${dir}${name}.webp`),
      raw().resize(ATLAS / 2, ATLAS / 2, { kernel: 'cubic' }).webp(webp).toFile(`${dir}${name}-small.webp`),
    ]);
    console.log(name, `${(full.size / 1024).toFixed(0)} KB, small ${(half.size / 1024).toFixed(0)} KB`);
  }
  console.log('done in', ((performance.now() - started) / 1000).toFixed(1), 's');
}

if (isMainThread) await main();
else work(workerData as Shared);
