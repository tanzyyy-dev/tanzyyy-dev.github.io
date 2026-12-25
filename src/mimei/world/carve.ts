import { BufferAttribute, BufferGeometry } from 'three';
import { clamp } from '../core/director';
import { mulberry } from './kit';

/** Shapes described by their distance, and the way from there to a surface that can be drawn. */
export type P = [number, number, number];
export type Field = (x: number, y: number, z: number) => number;
const { min, max, hypot, abs, sin, cos } = Math;

/** Union with a soft seam of width k. */
export const smin = (a: number, b: number, k: number) => {
  const h = max(k - abs(a - b), 0) / k;
  return min(a, b) - h * h * k * 0.25;
};
/** Approximate distance to an ellipsoid turned by `tilt` about the x axis and `roll` about z. */
export function egg(p: P, c: P, r: P, tilt = 0, roll = 0) {
  let [x, y, z] = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
  if (roll) [x, y] = [x * cos(roll) + y * sin(roll), -x * sin(roll) + y * cos(roll)];
  if (tilt) [y, z] = [y * cos(tilt) + z * sin(tilt), -y * sin(tilt) + z * cos(tilt)];
  const k = hypot(x / r[0], y / r[1], z / r[2]);
  const g = hypot(x / r[0] ** 2, y / r[1] ** 2, z / r[2] ** 2);
  return g < 1e-6 ? -min(...r) : (k * (k - 1)) / g;
}
/** Round bar from a to b; its radius goes from r to s. */
export function limb(p: P, a: P, b: P, r: number, s = r) {
  const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const [vx, vy, vz] = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const t = clamp((ux * vx + uy * vy + uz * vz) / (ux * ux + uy * uy + uz * uz));
  return hypot(vx - ux * t, vy - uy * t, vz - uz * t) - (r + (s - r) * t);
}
export function block(p: P, c: P, h: P, r: number) {
  const q = [abs(p[0] - c[0]) - h[0] + r, abs(p[1] - c[1]) - h[1] + r, abs(p[2] - c[2]) - h[2] + r];
  return hypot(max(q[0], 0), max(q[1], 0), max(q[2], 0)) + min(max(q[0], q[1], q[2]), 0) - r;
}

/** The twelve edges of a cell, from and to. */
const EDGES = Array.from({ length: 12 }, (_, e) => {
  const [b, c] = [e & 1, (e >> 1) & 1];
  const o = [[0, b, c], [b, 0, c], [b, c, 0]][e >> 2];
  return [...o, ...o.map((v, i) => (i === e >> 2 ? 1 : v))];
});
/** Naive surface nets: one vertex per crossed cell, one quad per crossed edge. */
export function carve(f: Field, from: P, to: P, h: number) {
  const n = from.map((a, i) => Math.ceil((to[i] - a) / h) + 1);
  const [nx, ny, nz] = n;
  const sheet = nx * ny;
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const v = new Float32Array(nx * ny * nz);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) v[at(i, j, k)] = f(from[0] + i * h, from[1] + j * h, from[2] + k * h);
  const cell = new Int32Array(nx * ny * nz).fill(-1);
  const pos: number[] = [];
  const idx: number[] = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    // Nearly everywhere there is no surface: nothing may be made there, or a phone chokes on what is thrown away.
    const q = at(i, j, k);
    const inner = v[q] < 0;
    if (inner === v[q + 1] < 0 && inner === v[q + nx] < 0 && inner === v[q + nx + 1] < 0
      && inner === v[q + sheet] < 0 && inner === v[q + sheet + 1] < 0 && inner === v[q + sheet + nx] < 0 && inner === v[q + sheet + nx + 1] < 0) continue;
    let [x, y, z, m] = [0, 0, 0, 0];
    for (const [ox, oy, oz, px, py, pz] of EDGES) {
      const va = v[at(i + ox, j + oy, k + oz)];
      const vb = v[at(i + px, j + py, k + pz)];
      if (va < 0 === vb < 0) continue;
      const t = va / (va - vb);
      x += ox + (px - ox) * t;
      y += oy + (py - oy) * t;
      z += oz + (pz - oz) * t;
      m++;
    }
    if (!m) continue;
    cell[q] = pos.length / 3;
    pos.push(from[0] + (i + x / m) * h, from[1] + (j + y / m) * h, from[2] + (k + z / m) * h);
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (min(a, b, c, d) < 0) return;
    if (flip) idx.push(a, c, b, a, d, c);
    else idx.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const inside = v[at(i, j, k)] < 0;
    if (inside !== v[at(i + 1, j, k)] < 0) quad(cell[at(i, j - 1, k - 1)], cell[at(i, j, k - 1)], cell[at(i, j, k)], cell[at(i, j - 1, k)], !inside);
    if (inside !== v[at(i, j + 1, k)] < 0) quad(cell[at(i - 1, j, k - 1)], cell[at(i - 1, j, k)], cell[at(i, j, k)], cell[at(i, j, k - 1)], !inside);
    if (inside !== v[at(i, j, k + 1)] < 0) quad(cell[at(i - 1, j - 1, k)], cell[at(i, j - 1, k)], cell[at(i, j, k)], cell[at(i - 1, j, k)], !inside);
  }
  return { pos, idx };
}

/** The same for large fields: it gives way to the picture between one slice and the next. */
export async function surface(f: Field, from: P, to: P, h: number, wait: () => Promise<unknown>) {
  // The grid is filled slice by slice; the surface is then found from what has been written down.
  const n = from.map((a, i) => Math.ceil((to[i] - a) / h) + 1);
  const grid = new Float32Array(n[0] * n[1] * n[2]);
  let since = performance.now();
  for (let k = 0; k < n[2]; k++) {
    for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) grid[i + n[0] * (j + n[1] * k)] = f(from[0] + i * h, from[1] + j * h, from[2] + k * h);
    if (performance.now() - since > 7) {
      await wait();
      since = performance.now();
    }
  }
  const made = carve((x, y, z) => grid[Math.round((x - from[0]) / h) + n[0] * (Math.round((y - from[1]) / h) + n[1] * Math.round((z - from[2]) / h))], from, to, h);
  await wait();
  return made;
}

/** Strike flat faces off a rough shape: `depth` is how far the chisel goes in, `n` how often it falls. */
export function hew(f: Field, from: P, to: P, n: number, depth: number, seed: number): Field {
  const r = mulberry(seed);
  const faces: [number, number, number, number][] = [];
  const steps = 13;
  const inside: P[] = [];
  for (let i = 0; i <= steps; i++) for (let j = 0; j <= steps; j++) for (let k = 0; k <= steps; k++) {
    const p = from.map((a, q) => a + ((to[q] - a) * [i, j, k][q]) / steps) as P;
    if (f(...p) < 0.02) inside.push(p);
  }
  for (let i = 0; i < n; i++) {
    const y = r() * 2 - 1;
    const a = r() * Math.PI * 2;
    const w = Math.sqrt(1 - y * y);
    const d: P = [cos(a) * w, y, sin(a) * w];
    let far = -1e9;
    for (const p of inside) far = max(far, p[0] * d[0] + p[1] * d[1] + p[2] * d[2]);
    faces.push([...d, far - depth * (0.35 + r())]);
  }
  return (x, y, z) => {
    let d = f(x, y, z);
    for (const q of faces) d = max(d, x * q[0] + y * q[1] + z * q[2] - q[3]);
    return d;
  };
}

/** Outward direction of the surface at a point. */
export function facing(f: Field, x: number, y: number, z: number, e: number): P {
  const n: P = [f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)];
  const l = hypot(...n) || 1;
  return [n[0] / l, n[1] / l, n[2] / l];
}
/** How open the space in front of a surface is, 0 to 1, felt at a few distances. */
export function open(f: Field, x: number, y: number, z: number, n: P, reach: number[]) {
  let sum = 0;
  for (const d of reach) sum += clamp(f(x + n[0] * d, y + n[1] * d, z + n[2] * d) / d);
  return sum / reach.length;
}

/** A drawable surface from vertex data gathered per point. */
export function geometry(pos: number[], idx: number[], data: Record<string, { size: number; of: (x: number, y: number, z: number, n: P) => number[] }>, f: Field, e: number) {
  const count = pos.length / 3;
  const normal = new Float32Array(count * 3);
  const extra = Object.entries(data).map(([name, d]) => ({ name, ...d, array: new Float32Array(count * d.size) }));
  for (let i = 0; i < count; i++) {
    const [x, y, z] = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
    const n = facing(f, x, y, z, e);
    normal.set(n, i * 3);
    for (const d of extra) d.array.set(d.of(x, y, z, n), i * d.size);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(normal, 3));
  for (const d of extra) g.setAttribute(d.name, new BufferAttribute(d.array, d.size));
  g.setIndex(idx);
  return g;
}
