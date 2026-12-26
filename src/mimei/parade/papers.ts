import { BufferAttribute, GLSL3, Mesh, ShaderMaterial, SphereGeometry, type BufferGeometry } from 'three';
import { SAFE } from '../core/safe';
import { GLSL, uniforms } from '../core/shared';
import { whale } from '../deep/whale';
import { block, carve, egg, geometry, limb, smin, type Field, type P } from '../world/carve';
import { PAPERS, type Paper } from './line';

const { abs, max, min, hypot, sin, cos, atan2, PI, exp, floor, sqrt } = Math;
type RGB = [number, number, number];
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const step = (a: number, b: number, x: number) => {
  const t = min(1, max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const INK: RGB = [0.012, 0.012, 0.02];
const WHITE: RGB = [1, 0.9, 0.74];

/** Folded paper: a triangle with a little thickness. */
function leaf(p: P, a: P, b: P, c: P, t: number) {
  const sub = (u: P, v: P): P => [u[0] - v[0], u[1] - v[1], u[2] - v[2]];
  const dot = (u: P, v: P) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const cross = (u: P, v: P): P => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const [ba, cb, ac] = [sub(b, a), sub(c, b), sub(a, c)];
  const [pa, pb, pc] = [sub(p, a), sub(p, b), sub(p, c)];
  const n = cross(ba, ac);
  const inside = Math.sign(dot(cross(ba, n), pa)) + Math.sign(dot(cross(cb, n), pb)) + Math.sign(dot(cross(ac, n), pc)) < 2;
  const edge = (e: P, q: P) => {
    const k = min(1, max(0, dot(e, q) / dot(e, e)));
    const d: P = [e[0] * k - q[0], e[1] * k - q[1], e[2] * k - q[2]];
    return dot(d, d);
  };
  return sqrt(inside ? min(edge(ba, pa), edge(cb, pb), edge(ac, pc)) : dot(n, pa) ** 2 / dot(n, n)) - t;
}

interface Shape {
  f: Field;
  from: P;
  to: P;
  h: number;
  /** Colour of the paper. */
  tone: (x: number, y: number, z: number) => RGB;
  /** Where the lights stand inside. */
  bulbs: P[];
  /** Metres between two hoops of the frame. */
  hoop: number;
  /** How it swims: sideways, up and down, and waves per metre. */
  swim?: [number, number, number];
}

const PETALS: [n: number, r: number, y: number, tilt: number, size: number][] = [[8, 1.08, 0.62, 1.02, 0.86], [8, 0.72, 0.98, 0.58, 0.8], [5, 0.34, 1.2, 0.24, 0.7]];
const HUES: RGB[] = [[1, 0.34, 0.42], [1, 0.62, 0.3], [0.95, 0.82, 0.36], [0.42, 0.86, 0.5], [0.3, 0.74, 0.96], [0.46, 0.48, 1], [0.76, 0.42, 0.98], [1, 0.4, 0.72]];
const sector = (x: number, z: number, n: number, turn: number) => {
  const w = (PI * 2) / n;
  const a = atan2(x, z) - turn;
  const i = Math.round(a / w);
  const b = a - i * w;
  const r = hypot(x, z);
  return { x: sin(b) * r, z: cos(b) * r, i: ((i % n) + n) % n };
};
const TREE: [P, number][] = [[[0.1, 2.75, 0.05], 0.78], [[-0.62, 2.25, 0.45], 0.6], [[0.66, 2.2, -0.42], 0.62], [[-0.35, 2.35, -0.72], 0.55], [[0.5, 2.3, 0.7], 0.52]];
const FRUIT: P[] = [[0.72, 1.86, 0.98], [-1.0, 1.95, 0.72], [1.15, 1.9, -0.6], [-0.6, 1.88, -1.08], [0.1, 3.4, 0.55], [-0.85, 2.8, 0.1], [0.75, 2.8, 0.1]];
const across = (x: number, y: number, z: number) => sin(x * 3.1 + 1) + sin(z * 2.3 + y * 1.7) + sin(z * 4.1 - x * 2.2 + 2);

const SHAPES: Record<Paper, Shape> = {
  moon: {
    f: (x, y, z) => max(egg([x, y, z], [0, 1.75, 0], [0.5, 1.62, 1.62]), -egg([x, y, z], [0, 2.1, 0.82], [2, 1.3, 1.3])),
    from: [-0.7, 0, -1.8], to: [0.7, 3.6, 1.8], h: 0.07, hoop: 0.3, bulbs: [[0, 0.6, 0], [0, 1.1, -0.9], [0, 2, -1.1], [0, 2.8, -0.7]],
    tone: () => [1, 0.88, 0.62],
  },
  bell: {
    f: (x, y, z) => {
      const r = hypot(x, z);
      const wall = max(r - (0.88 + 0.3 * exp(-max(0, y) * 3.4)), -y + 0.02, y - 1.85);
      const dome = max(hypot(r, (y - 1.8) * 1.15) - 0.88, 1.8 - y);
      return min(min(wall, dome), hypot(hypot(z, y - 2.72) - 0.2, x) - 0.075);
    },
    from: [-1.35, -0.15, -1.35], to: [1.35, 3.15, 1.35], h: 0.075, hoop: 0.31, bulbs: [[0, 0.5, 0], [0, 1.2, 0], [0, 2, 0]],
    tone: (x, y, z) => {
      const band = max(step(0.06, 0.02, abs(y - 0.42)), step(0.06, 0.02, abs(y - 1.62)), step(0.05, 0.01, abs(hypot(x, y - 1.02) - 0.27)) * step(0.4, 0.6, abs(z)), step(0.05, 0.01, abs(hypot(z, y - 1.02) - 0.27)) * step(0.4, 0.6, abs(x)));
      return mix([1, 0.62, 0.24], [0.42, 0.14, 0.03], band);
    },
  },
  lotus: {
    f: (x, y, z) => {
      let d = egg([x, y, z], [0, 0.75, 0], [0.62, 0.42, 0.62]);
      PETALS.forEach(([n, r, h, tilt, size], i) => {
        const q = sector(x, z, n, i * 0.39);
        d = min(d, egg([q.x, y, q.z], [0, h, r], [0.36 * size, 0.72 * size, 0.13], tilt));
      });
      return d;
    },
    from: [-1.9, 0.05, -1.9], to: [1.9, 2.1, 1.9], h: 0.07, hoop: 0.22, bulbs: [[0, 0.9, 0], [0, 0.6, 1], [0, 0.6, -1], [1, 0.6, 0], [-1, 0.6, 0]],
    tone: (x, y, z) => {
      let best = 9;
      let c: RGB = [1, 0.8, 0.35];
      PETALS.forEach(([n, r, h, tilt, size], i) => {
        const q = sector(x, z, n, i * 0.39);
        const d = egg([q.x, y, q.z], [0, h, r], [0.36 * size, 0.72 * size, 0.13], tilt);
        if (d < best) [best, c] = [d, mix(HUES[(q.i * (n === 5 ? 3 : 1) + i * 3) % 8], WHITE, 0.18 + 0.3 * step(0.2, 0, hypot(x, z) - r + 0.2))];
      });
      return c;
    },
  },
  glass: {
    f: (x, y, z) => {
      const r = hypot(x, z);
      const v = abs(y - 1.6);
      const waist = max(r - (0.13 + 0.86 * step(0.02, 1.05, v)), v - 1.18);
      const caps = max(r - 1.14, abs(v - 1.28) - 0.12);
      const q = sector(x, z, 4, PI / 4);
      return min(waist, caps, max(hypot(q.x, q.z - 1.02) - 0.06, v - 1.3));
    },
    from: [-1.3, 0.05, -1.3], to: [1.3, 3.15, 1.3], h: 0.065, hoop: 0.26, bulbs: [[0, 0.75, 0], [0, 2.45, 0], [0, 1.6, 0]],
    tone: (x, y, z) => {
      const v = abs(y - 1.6);
      if (v > 1.15) return [0.95, 0.3, 0.14];
      if (hypot(x, z) > 0.94 && v < 1.0) return [0.95, 0.3, 0.14];
      // Sand above and below; the rest is glass.
      return (y < 1.6 ? y < 1.02 - 0.3 * hypot(x, z) + 0.12 : y < 2.3) ? [1, 0.68, 0.22] : [0.46, 0.74, 0.98];
    },
  },
  koi: {
    f: (x, y, z) => {
      const s = abs(x);
      let d = egg([x, y, z], [0, 1.6, 0.35], [0.5, 0.66, 1.55]);
      d = smin(d, egg([x, y, z], [0, 1.62, -1.0], [0.2, 0.32, 0.9]), 0.4);
      d = smin(d, egg([x, y, z], [0, 2.02, -1.85], [0.07, 0.62, 0.4], -0.75), 0.14);
      d = smin(d, egg([x, y, z], [0, 1.22, -1.85], [0.07, 0.58, 0.38], 0.75), 0.14);
      d = smin(d, egg([x, y, z], [0, 2.28, 0.1], [0.07, 0.36, 0.72]), 0.14);
      return smin(d, egg([s, y, z], [0.72, 1.18, 0.78], [0.42, 0.07, 0.26], 0, 0.5), 0.14);
    },
    from: [-1.35, 0.5, -2.5], to: [1.35, 2.8, 2.1], h: 0.07, hoop: 0.24, bulbs: [[0, 1.6, 1.1], [0, 1.6, 0.3], [0, 1.6, -0.6], [0, 1.6, -1.6]], swim: [0.2, 0, 1.5],
    tone: (x, y, z) => {
      if (hypot(y - 1.78, z - 1.42) < 0.1 && abs(x) > 0.2) return INK;
      return mix([1, 0.9, 0.8], [1, 0.16, 0.05], step(0.25, 0.5, across(x * 0.8, y, z * 1.1)) * step(0.95, 1.35, y));
    },
  },
  crane: {
    f: (x, y, z) => {
      const p: P = [abs(x), y, z];
      let d = leaf(p, [0.1, 1.15, 0.62], [0.1, 1.05, -0.72], [1.8, 2.55, -0.28], 0.07);
      d = min(d, leaf(p, [0, 0.72, 0], [0.24, 1.2, 0.62], [0.24, 1.2, -0.62], 0.08), leaf(p, [0, 1.42, 0.1], [0.24, 1.18, 0.62], [0.24, 1.18, -0.62], 0.08));
      d = min(d, leaf([x, y, z], [0, 1.25, 0.35], [0, 0.88, 0.32], [0, 2.5, 1.45], 0.08), leaf([x, y, z], [0, 2.56, 1.42], [0, 2.3, 1.3], [0, 2.1, 1.95], 0.075));
      return min(d, leaf([x, y, z], [0, 1.25, -0.35], [0, 0.88, -0.3], [0, 2.35, -1.85], 0.08));
    },
    from: [-2.05, 0.5, -2.1], to: [2.05, 2.85, 2.2], h: 0.062, hoop: 9, bulbs: [[0, 1.1, 0], [0.9, 1.85, -0.2], [-0.9, 1.85, -0.2], [0, 1.8, 1], [0, 1.8, -1.2]], swim: [0, 0.11, 0],
    // Written on both sides, in columns nobody can read any more.
    tone: (x, y, z) => {
      const [c, r] = [z * 5.2 + 40, (abs(x) * 0.9 + y * 0.5) * 9];
      const word = sin(floor(c) * 12.9 + floor(r) * 78.2) > -0.35 && abs(c - floor(c) - 0.5) < 0.26 && abs(r - floor(r) - 0.5) < 0.36;
      return word && abs(x) > 0.3 && abs(x) < 1.5 ? [0.34, 0.24, 0.22] : z > 1.55 ? [1, 0.3, 0.2] : [1, 0.92, 0.82];
    },
  },
  tree: {
    f: (x, y, z) => {
      let d = limb([x, y, z], [0, 0.35, 0], [0.12, 1.2, 0.08], 0.25, 0.17);
      d = smin(d, limb([x, y, z], [0.12, 1.2, 0.08], [0.05, 2.4, 0], 0.17, 0.12), 0.1);
      d = min(d, max(hypot(x, z) - 0.95 + 0.25 * (0.4 - y), abs(y - 0.22) - 0.18));
      for (const [c, r] of TREE) d = min(d, egg([x, y, z], c, [r, r * 0.68, r]));
      for (const c of FRUIT) d = min(d, hypot(x - c[0], y - c[1], z - c[2]) - 0.19);
      return d;
    },
    from: [-1.6, -0.05, -1.6], to: [1.6, 3.75, 1.6], h: 0.075, hoop: 0.2, bulbs: [...TREE.map(([c]) => c), [0, 0.9, 0], [0, 0.25, 0]],
    tone: (x, y, z) => {
      if (FRUIT.some((c) => hypot(x - c[0], y - c[1], z - c[2]) < 0.24)) return [1, 0.42, 0.4];
      if (y < 0.44) return [0.34, 0.4, 0.85];
      return y < 1.55 ? [0.8, 0.42, 0.18] : mix([0.28, 0.8, 0.34], [0.8, 0.95, 0.4], step(-1, 2, across(x, y, z)));
    },
  },
  whale: {
    f: (x, y, z) => whale(x / 0.24, (y - 1.4) / 0.24, z / 0.24) * 0.24,
    from: [-1.85, 0.5, -3.7], to: [1.85, 2.4, 3.3], h: 0.075, hoop: 0.24, bulbs: [[0, 1.4, 2.1], [0, 1.4, 0.9], [0, 1.4, -0.4], [0, 1.4, -1.7], [0, 1.4, -2.8], [1, 1.2, 1.1], [-1, 1.2, 1.1]], swim: [0, 0.2, 0.75],
    tone: (x, y, z) => {
      if (hypot(y - 1.36, z - 2.35) < 0.07 && abs(x) > 0.3) return INK;
      return mix([0.82, 0.92, 1], [0.12, 0.34, 0.95], step(1.12, 1.42, y));
    },
  },
  dog: {
    f: (x, y, z) => {
      const p: P = [x, y, z];
      const s: P = [abs(x), y, z];
      let d = egg(p, [0, 1.02, -0.38], [0.66, 0.98, 0.7], -0.25);
      d = smin(d, egg(p, [0, 1.42, 0.12], [0.55, 0.72, 0.5]), 0.3);
      d = smin(d, egg(s, [0.5, 0.46, -0.22], [0.32, 0.46, 0.62]), 0.18);
      d = smin(d, limb(s, [0.3, 1.2, 0.36], [0.33, 0.22, 0.5], 0.2, 0.17), 0.12);
      d = smin(d, egg(s, [0.34, 0.14, 0.62], [0.2, 0.15, 0.28]), 0.08);
      d = smin(d, limb(p, [0, 1.7, 0.1], [0, 2.35, 0.3], 0.34, 0.3), 0.2);
      d = smin(d, block(p, [0, 2.6, 0.32], [0.4, 0.38, 0.44], 0.2), 0.12);
      d = smin(d, block(p, [0, 2.42, 0.88], [0.27, 0.23, 0.36], 0.12), 0.08);
      d = smin(d, block(p, [0, 2.12, 0.9], [0.29, 0.34, 0.27], 0.14), 0.08);
      d = smin(d, egg(s, [0.2, 2.8, 0.76], [0.17, 0.1, 0.16], 0.3), 0.05);
      d = min(d, leaf(s, [0.16, 2.96, 0.2], [0.42, 2.9, 0.16], [0.4, 3.2, 0.26], 0.08), leaf(s, [0.24, 3.18, 0.28], [0.5, 3.1, 0.22], [0.42, 2.82, 0.58], 0.07));
      d = min(d, hypot(x, y - 2.52, z - 1.24) - 0.11);
      return smin(d, limb(p, [0, 0.9, -0.95], [0, 1.6, -1.2], 0.16, 0.1), 0.12);
    },
    from: [-1.05, -0.1, -1.5], to: [1.05, 3.45, 1.5], h: 0.05, hoop: 0.2, bulbs: [[0, 0.8, -0.3], [0, 1.4, 0], [0, 2.6, 0.35], [0, 2.2, 0.85], [0.5, 0.4, -0.1], [-0.5, 0.4, -0.1], [0.3, 0.6, 0.45], [-0.3, 0.6, 0.45]],
    tone: (x, y, z) => {
      if (hypot(x, y - 2.52, z - 1.24) < 0.14) return INK;
      if (hypot(abs(x) - 0.24, y - 2.61) < 0.052 && z > 0.55 && z < 0.95) return INK;
      if (abs(y - 1.98 + 0.25 * (z - 0.2)) < 0.085 && hypot(x, z - 0.2) < 0.5) return [1, 0.14, 0.08];
      const pale = (z > 0.62 && y > 1.75 && y < 2.62) || (y > 2.68 && y < 2.92 && z > 0.66 && abs(x) < 0.38) || (y < 0.75 && z > 0.2) || y < 0.22 || (z > 0.45 && y > 1 && y < 1.75 && abs(x) < 0.3);
      return pale ? [1, 0.93, 0.8] : [0.36, 0.42, 0.56];
    },
  },
  sun: {
    f: (x, y, z) => {
      const q = [x, y - 2, z];
      let d = hypot(...q) - 1.12;
      // Rays stand round it in the plane that everybody sees from the side, and in the one across.
      for (const [a, b, c] of [[q[1], q[2], q[0]], [q[1], q[0], q[2]]]) {
        const w = (PI * 2) / 12;
        const r = hypot(a, b);
        const e = atan2(b, a) - Math.round(atan2(b, a) / w) * w;
        d = min(d, egg([sin(e) * r, cos(e) * r, c], [0, 1.52, 0], [0.13, 0.36, 0.08]));
      }
      return d;
    },
    from: [-2.05, 0, -2.05], to: [2.05, 4.05, 2.05], h: 0.08, hoop: 0.28, bulbs: [[0, 2, 0], [0, 3, 0], [0, 1, 0], [0, 2, 1.1], [0, 2, -1.1], [1.1, 2, 0], [-1.1, 2, 0]],
    tone: (x, y, z) => mix([1, 0.3, 0.08], [1, 0.74, 0.26], step(1.0, 1.3, hypot(x, y - 2, z))),
  },
};

/** Paper that is lit from inside. */
function washi(own: object, hoop: number, instanced = false) {
  return new ShaderMaterial({
    glslVersion: GLSL3, uniforms: uniforms({ uPower: { value: 1 }, uSwim: { value: [0, 0, 0] }, uPhase: { value: 0 }, ...own }),
    defines: { HOOP: hoop.toFixed(3) },
    vertexShader: /* glsl */ `${SAFE}
      uniform vec3 uSwim; uniform float uPhase; uniform float uPower;
      in vec3 aTone; in float aLum;
      ${instanced ? 'in vec4 aLight;' : ''}
      out vec3 vWorld; out vec3 vN; out vec3 vP; out vec3 vTone; out float vLum;
      void main() {
        vec3 p = position;
        /* Fish and whales move from the shoulders back; wings only at their ends. */
        float back = 1.0 - smoothstep(-2.6, 1.6, p.z);
        p.x += sin(uPhase + p.z * uSwim.z) * uSwim.x * back * (1.0 + back);
        p.y += uSwim.z > 0.0 ? sin(uPhase + p.z * uSwim.z) * uSwim.y * back * (1.0 + back) : sin(uPhase) * uSwim.y * p.x * p.x;
        mat4 m = modelMatrix;
        ${instanced ? 'm = m * instanceMatrix;' : ''}
        vec4 w = m * vec4(p, 1.0);
        vWorld = w.xyz; vN = mat3(m) * normal; vP = position;
        vTone = aTone ${instanced ? '* aLight.rgb' : ''}; vLum = aLum * uPower ${instanced ? '* aLight.a' : ''};
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL}
      in vec3 vWorld; in vec3 vN; in vec3 vP; in vec3 vTone; in float vLum; out vec4 outColor;
      void main() {
        vec3 N = unit(vN), V = unit(cameraPosition - vWorld);
        vec3 w = abs(N); w /= max(w.x + w.y + w.z, 1e-4);
        vec4 fibre = texture(uNoise, vP.zy * 0.7) * w.x + texture(uNoise, vP.xz * 0.7) * w.y + texture(uNoise, vP.xy * 0.7) * w.z;
        /* Hoops of bamboo stand between the light and the paper. */
        float q = abs(fract(vP.y / HOOP) - 0.5) * HOOP;
        float px = fwidth(vP.y) + 0.004;
        float hoop = (1.0 - smoothstep(0.0, 0.012 + px, HOOP * 0.5 - q)) * 0.012 / (0.012 + px * 0.35);
        float lit = vLum * (0.84 + 0.42 * (fibre.b - 0.5)) * (1.0 - 0.62 * hoop) * mix(0.5, 1.0, sat(dot(N, V)));
        /* Thick colour lets less through, and warms what comes. */
        vec3 tone = max(vTone, vec3(0.0));
        vec3 c = pow(tone, vec3(2.0)) * vec3(1.0, 0.88, 0.72) * lit * 1.1 + tone * vec3(1.0, 0.72, 0.42) * lit * lit * lit * 0.55;
        c += tone * 0.10 * (skyTint() * (0.6 + 0.4 * N.y) + lampLight(vWorld, N));
        outColor = vec4(develop(applyFog(c, vWorld, cameraPosition), vWorld), 1.0);
      }`,
  });
}

export type Float = Mesh<BufferGeometry, ShaderMaterial>;

export async function fold(coarse: boolean, wait: () => Promise<unknown>) {
  const out: Float[] = [];
  for (const name of PAPERS) {
    const { f, from, to, h, tone, bulbs, hoop, swim } = SHAPES[name];
    const { pos, idx } = carve(f, from, to, h * (coarse ? 1.3 : 1));
    await wait();
    const g = geometry(pos, idx, {
      aTone: { size: 3, of: (x, y, z) => tone(x, y, z) },
      aLum: { size: 1, of: (x, y, z) => [min(1.15, 0.2 + bulbs.reduce((a, b) => a + 0.17 / (0.17 + (x - b[0]) ** 2 + (y - b[1]) ** 2 + (z - b[2]) ** 2), 0))] },
    }, f, 0.03);
    const mesh = new Mesh(g, washi({ uPower: { value: 1 }, uSwim: { value: swim ?? [0, 0, 0] }, uPhase: { value: 0 } }, hoop));
    mesh.frustumCulled = false;
    out.push(mesh);
    await wait();
  }
  return out;
}

/** One of the many small round ones. */
export function small() {
  const g = new SphereGeometry(0.17, 14, 10);
  g.scale(1, 1.12, 1);
  const p = g.getAttribute('position');
  const n = p.count;
  const tone = new Float32Array(n * 3).fill(1);
  const lum = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const y = p.getY(i) / 0.19;
    lum[i] = 1.15 - 0.45 * y * y;
    if (abs(y) > 0.93) tone.set([0.1, 0.05, 0.03], i * 3);
  }
  g.setAttribute('aTone', new BufferAttribute(tone, 3));
  g.setAttribute('aLum', new BufferAttribute(lum, 1));
  return { geometry: g, material: washi({}, 0.055, true) };
}
