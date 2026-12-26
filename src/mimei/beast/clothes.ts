import { BufferAttribute, BufferGeometry, Color, GLSL3, Mesh, ShaderMaterial, type IUniform } from 'three';
import { clamp } from '../core/director';
import { SAFE } from '../core/safe';
import { GLSL, uniforms } from '../core/shared';
import { block, egg, facing, limb, open, smin, surface, type Field, type P } from '../world/carve';
import { OPEN_AIR } from '../world/loose';
import type { Looks } from './looks';
import { bones, melt, type Joint } from './young';

/**
 * Clothes for the small dog. They are cut around the body in the pose in which
 * its skin is made (metres of the giant, looking along +z), a little wider than
 * the body, and are moved by the same joints as the skin below.
 */
const { abs, hypot, max, min, sin } = Math;
const step = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Along the neck from where it leaves the chest, and out of its middle towards the throat. */
const along = (y: number, z: number) => (y - 4.57) * 0.852 + (z - 1.92) * 0.523;
const throat = (y: number, z: number) => (z - 1.92) * 0.852 - (y - 4.57) * 0.523;
const outside = (f: Field, t: number): Field => (x, y, z) => -(f(x, y, z) + t);

interface Pattern {
  /** The cloth, given the trunk with its legs. */
  cloth(trunk: Field): Field;
  /** Below zero where hair lies pressed under it. */
  over: Field;
  from: P;
  to: P;
  /** What is inside a hollow piece, and what is sewn on: 1 for whole trims. */
  inner?(trunk: Field): Field;
  trim?: Field;
}

/** A coat that hangs from the back: as wide as the body above, and wider than it below. */
const hang = (trunk: Field, wide: number, low: number, folds: number): Field => (x, y, z) => {
  const fall = clamp((4.5 - y) / 1.7);
  const w = 1.12 + wide * fall + folds * fall * sin(z * 5.2 + 1.4 * sin(z * 1.7)) - 0.30 * step(-1.2, -2.9, z) - 0.10 * step(1.0, 2.2, z);
  // Rounded where it turns over the back, and over the tail.
  const q = [max(abs(x) - w + 0.6, 0), max(y - 4.05, 0), max(abs(z + 0.35) - 1.9, 0)];
  const side = max(hypot(...q) - 0.6, low - 0.5 - y);
  return smin(trunk(x, y, z) - 0.17, side, 0.45);
};
const capeHem = (z: number) => 2.72 + 0.35 * step(0.6, 2.0, z) + 0.05 * sin(z * 5.2 + 0.6);
const sleeve = (x: number, y: number, z: number) => limb([abs(x), y, z], [0.86, 3.35, 1.66], [0.92, 2.45, 1.52], 0.68, 0.80);

const PATTERNS: Record<Exclude<Looks['wear'], 'none'>, Pattern> = {
  /** Tied at the nape, with its corner on the breast. */
  scarf: {
    cloth: (trunk) => (x, y, z) => {
      const s = along(y, z);
      const t = throat(y, z);
      const roll = 0.05 * sin(s * 17 + 1.4 * sin(Math.atan2(x, t) * 2));
      const ring = max(trunk(x, y, z) - 0.25 - roll, abs(s - 0.34) - 0.30);
      const corner = max(trunk(x, y, z) - 0.19, -(t - 0.1), abs(x) - max(0, y - 2.85) * 0.74, y - 4.95, s - 0.5);
      // The knot, and its two ends.
      const [ky, kz] = [5.44, 1.06];
      let d = smin(ring, corner, 0.10);
      d = smin(d, egg([x, y, z], [0, ky, kz], [0.27, 0.24, 0.26]), 0.08);
      const e = abs(x);
      const end = block([e * 0.80 - (y - ky) * 0.60, e * 0.60 + (y - ky) * 0.80, z - kz + 0.10 * e], [0.50, 0, -0.04], [0.46, 0.12 + 0.24 * clamp(e / 0.7), 0.085], 0.07);
      return smin(d, end, 0.06);
    },
    over: (x, y, z) => min(abs(along(y, z) - 0.34) - 0.32, max(-(throat(y, z) - 0.1), abs(x) - max(0, y - 2.85) * 0.74, along(y, z) - 0.5)),
    from: [-1.7, 2.5, 0.4], to: [1.7, 6.3, 3.6],
  },
  /** Of the same kind as the visitor's own: open at the front, lined, and closed with a clasp. */
  cape: {
    cloth(trunk) {
      const body = hang(trunk, 0.36, 2.2, 0.055);
      const inside = outside(body, 0.17);
      return (x, y, z) => {
        const s = along(y, z);
        const front = z - 1.62 - 0.62 * clamp((y - 3.1) / 1.2) - 0.6 * step(0.0, 0.3, s);
        const cloth = max(body(x, y, z), inside(x, y, z), capeHem(z) - y, s - 0.42, front);
        const collar = max(abs(hypot(x, throat(y, z) * 0.98) - 1.02 + 0.10 * s) - 0.10, abs(s - 0.36) - 0.24);
        return min(smin(cloth, collar, 0.10), egg([x, y, z], [0, 4.52, 2.99], [0.17, 0.17, 0.11], -0.5));
      };
    },
    over: (_x, y, z) => max(capeHem(z) - y, along(y, z) - 0.5, z - 1.62 - 0.62 * clamp((y - 3.1) / 1.2) - 0.6 * step(0.0, 0.3, along(y, z))),
    inner: (trunk) => { const b = hang(trunk, 0.36, 2.2, 0.055); return (x, y, z) => b(x, y, z) + 0.085; },
    trim: (x, y, z) => hypot(x, y - 4.52, z - 2.99) - 0.22,
    from: [-2.0, 2.1, -3.4], to: [2.0, 5.9, 3.5],
  },
  /** A short jacket with wide sleeves and a broad collar. */
  hanten: {
    cloth(trunk) {
      const body = hang(trunk, 0.16, 2.4, 0.03);
      const both: Field = (x, y, z) => smin(body(x, y, z), sleeve(x, y, z), 0.22);
      const inside = outside(both, 0.17);
      return (x, y, z) => {
        const s = along(y, z);
        const hem = max(-2.35 - z, (abs(x) > 0.55 && z > 0.8 && z < 2.5 ? 2.50 : 2.86) - y);
        const cloth = max(both(x, y, z), inside(x, y, z), hem, s - 0.30, z - 2.42 - 0.5 * step(3.6, 4.4, y));
        const collar = max(abs(hypot(x, throat(y, z) * 0.96) - 1.06 + 0.12 * s) - 0.11, abs(s - 0.20) - 0.25);
        return smin(cloth, collar, 0.05);
      };
    },
    over: (_x, y, z) => max(-2.35 - z, 2.86 - y, along(y, z) - 0.4),
    inner: (trunk) => { const b = hang(trunk, 0.16, 2.4, 0.03); return (x, y, z) => smin(b(x, y, z), sleeve(x, y, z), 0.22) + 0.085; },
    trim: (_x, y, z) => abs(along(y, z) - 0.20) - 0.55,
    from: [-2.0, 2.1, -2.7], to: [2.0, 5.9, 3.5],
  },
  /** Closed all round, with its hood thrown back. */
  rain: {
    cloth: (trunk) => (x, y, z) => {
      const s = along(y, z);
      const both = smin(trunk(x, y, z) - 0.19 - 0.02 * sin(z * 6 + y * 2), max(sleeve(x, y, z) + 0.10, 2.55 - y), 0.18);
      let d = max(both, -2.62 - z, s - 0.34, 2.18 - y);
      const collar = max(abs(hypot(x, throat(y, z) * 0.98) - 1.02 + 0.12 * s) - 0.10, abs(s - 0.34) - 0.24);
      d = smin(d, collar, 0.08);
      // The hood lies in the nape like an empty bag.
      const bag = max(egg([x, y, z], [0, 5.30, 0.74], [0.90, 0.40, 0.78], 0.30), -egg([x, y, z], [0, 5.62, 1.00], [0.68, 0.36, 0.62], 0.30));
      return smin(d, bag, 0.12);
    },
    over: (_x, y, z) => max(-2.62 - z, along(y, z) - 0.4, 2.18 - y),
    from: [-1.9, 1.9, -3.0], to: [1.9, 6.0, 3.5],
  },
};
const KIND: Record<Looks['wear'], number> = { none: 0, scarf: 1, cape: 2, hanten: 3, rain: 4 };
/** Whatever hair is pressed flat under these clothes: 1 is free. */
export function pressed(wear: Looks['wear']): Field | null {
  if (wear === 'none') return null;
  const { over } = PATTERNS[wear];
  return (x, y, z) => 0.15 + 0.85 * step(-0.16, 0.10, over(x, y, z));
}

/** Cut and sew. */
export async function sew(wear: Exclude<Looks['wear'], 'none'>, joints: Joint[], h: number, wait: () => Promise<unknown>) {
  const pattern = PATTERNS[wear];
  const { f: trunk, hold } = melt(joints);
  const f = pattern.cloth(trunk);
  const { pos, idx } = await surface(f, pattern.from, pattern.to, h, wait);
  const inner = pattern.inner?.(trunk);
  const count = pos.length / 3;
  const [normal, cloth] = [new Float32Array(count * 3), new Float32Array(count * 3)];
  const [bone, weight] = [new Uint8Array(count * 4), new Float32Array(count * 4)];
  let since = performance.now();
  for (let v = 0; v < count; v++) {
    const [x, y, z] = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]];
    const n = facing(f, x, y, z, h * 0.7);
    normal.set(hypot(...n) > 0.5 ? n : [0, 1, 0], v * 3);
    hold(x, y, z).forEach((a, k) => {
      bone[v * 4 + k] = a.q.i;
      weight[v * 4 + k] = a.w;
    });
    cloth.set([0.25 + 0.75 * open(f, x, y, z, n, [0.15, 0.4, 0.9]), inner && inner(x, y, z) < 0 ? 1 : 0, pattern.trim && pattern.trim(x, y, z) < 0 ? 1 : 0], v * 3);
    if ((v & 63) === 0 && performance.now() - since > 7) {
      await wait();
      since = performance.now();
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(normal, 3));
  g.setAttribute('aBone', new BufferAttribute(bone, 4));
  g.setAttribute('aHold', new BufferAttribute(weight, 4));
  g.setAttribute('aCloth', new BufferAttribute(cloth, 3));
  g.setIndex(idx);
  return g;
}

export class Clothes {
  mesh: Mesh<BufferGeometry, ShaderMaterial>;
  /** Cloth, and what is printed or sewn on it. */
  dye = [new Color(), new Color()] as const;
  private kind = { value: 0 };

  constructor(count: number, moving: { uBones: IUniform; uFluff: IUniform }) {
    this.mesh = new Mesh(new BufferGeometry(), new ShaderMaterial({
      glslVersion: GLSL3,
      uniforms: uniforms({ ...moving, uKind: this.kind, uCloth: { value: this.dye[0] }, uLine: { value: this.dye[1] } }),
      vertexShader: /* glsl */ `${SAFE}
        ${bones(count)}
        in vec3 aCloth;
        out vec3 vWorld; out vec3 vN; out vec3 vRest; out vec3 vWay; out vec3 vCloth;
        void main() {
          mat4 m = held();
          vec4 w = m * vec4(position, 1.0);
          vWorld = w.xyz; vN = unit(mat3(m) * normal); vRest = position; vWay = normal; vCloth = aCloth;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        ${OPEN_AIR}
        uniform float uFluff; uniform int uKind; uniform vec3 uCloth, uLine;
        in vec3 vWorld; in vec3 vN; in vec3 vRest; in vec3 vWay; in vec3 vCloth; out vec4 outColor;
        const float TURN = 6.2831853;
        float edge(float d) { float w = fwidth(d) * 0.8 + 1e-4; return (1.0 - smoothstep(-w, w, d)); }
        void main() {
          bool gone = cameraPosition.y < uPlane && vWorld.y < uPlane;
          vec3 N = unit(vN), V = unit(cameraPosition - vWorld), P = vRest;
          vec3 way = abs(vWay);
          vec2 q = way.y > max(way.x, way.z) ? P.xz : way.x > way.z ? P.zy : P.xy;
          vec4 wide = texture(uNoise, q * 0.11), fine = texture(uNoise, q * 1.3);
          float along = (P.y - 4.57) * 0.852 + (P.z - 1.92) * 0.523;
          float px = max(length(dFdx(q)), length(dFdy(q)));
          float print = 0.0;
          float lining = step(0.5, vCloth.y);
          if (uKind == 1) {
            /* Dots left white by the binding threads, in slanted rows. */
            vec2 c = mat2(0.7071, 0.7071, -0.7071, 0.7071) * q * 4.6;
            vec2 id = floor(c); c = fract(c) - 0.5;
            float r = length(c) + 0.10 * (hash22(id).x - 0.5);
            print = mix(edge(r - 0.27) * (1.0 - 0.75 * edge(r - 0.09)), 0.22, smoothstep(0.05, 0.14, px));
          } else if (uKind == 2) {
            /* Two rows along the hem. */
            float hem = P.y - 2.72 - 0.35 * smoothstep(0.6, 2.0, P.z) - 0.05 * sin(P.z * 5.2 + 0.6);
            print = max(edge(abs(hem - 0.27) - 0.022), edge(abs(hem - 0.36) - 0.022)) * (1.0 - lining) * step(along, 0.0) * 0.8;
          } else if (uKind == 3) {
            /* A band of teeth round the hem, and on the back the ring of this museum with its seven stones. */
            float t = abs(fract(P.z * 1.6) - 0.5) * 2.0;
            float h = P.y - 2.98;
            print = edge(max(-h, h - 0.34 * t)) * step(P.y, 3.6) * step(P.z, 0.75);
            print = max(print, edge(abs(h + 0.055) - 0.018) * step(P.z, 0.75));
            vec2 c = vec2(P.x, P.z + 0.55);
            float r = length(c), a = angle(c.x, c.y);
            float slab = abs(mod(a + TURN / 14.0, TURN / 7.0) - TURN / 14.0);
            float ring = max(edge(max(abs(r - 0.56) - 0.115, slab * r - 0.185)), edge(r - 0.12));
            if (vWay.y > 0.3) print = max(print, ring);
            print = max(print, smoothstep(-0.02, 0.0, along + 0.05) * step(0.02, vCloth.z));
            print *= 1.0 - lining;
          } else {
            /* Sewn edges, and buttons down the breast. */
            print = edge(abs(P.z + 2.42) - 0.02) * 0.6;
            vec2 c = vec2(P.x, fract(P.y * 1.7) - 0.5);
            print = max(print, edge(length(c * vec2(1.0, 0.59)) - 0.075) * step(0.4, vWay.z) * step(along, 0.0) * step(2.6, P.y));
          }
          vec3 albedo = mix(uCloth * (1.0 + 0.5 * (wide.b - 0.5)), uLine, print);
          if (uKind == 2) albedo = mix(albedo, uLine * 0.55 + uCloth * 0.2, lining);
          if (uKind == 3) albedo = mix(albedo, uCloth * 0.6, lining);
          /* The weave. */
          float near = 1.0 - smoothstep(0.006, 0.03, px);
          vec2 thread = q * 60.0;
          float weave = 0.5 + 0.5 * sin(thread.x) * sin(thread.y);
          albedo *= mix(1.0, uKind == 4 ? 1.0 : 0.80 + 0.36 * weave, near) * (1.0 + 0.24 * (fine.b - 0.5));
          float wet = 1.0 - uFluff;
          albedo *= mix(1.0, uKind == 4 ? 0.95 : 0.5, wet);
          vec3 T = unit(cross(vec3(0.0, 1.0, 0.02), N)), B = cross(N, T);
          vec2 slope = (wide.rg - 0.5) * 0.45 + (fine.rg - 0.5) * (uKind == 4 ? 0.10 : 0.28) * near;
          vec3 n = unit(N - T * slope.x - B * slope.y);
          float free = vCloth.x;
          float bright = smoothstep(0.35, 1.0, uDawn) * (1.0 - uEclipse.x);
          vec3 E = openSky(n) * free + openSun(n) * (1.0 - uEclipse.x) * smoothstep(0.1, 0.55, free) + lampLight(vWorld, n);
          /* Light that comes through at the edges. */
          float rim = pow(1.0 - sat(dot(n, V)), 3.0) * sq(sat(0.5 - 0.5 * dot(V, uSunDir)));
          E += vec3(2.4, 1.35, 0.75) * bright * rim * 0.8 * free;
          vec3 c = albedo * E;
          vec3 R = reflect(-V, n);
          float F = pow(1.0 - sat(dot(V, n)), 5.0);
          bool clasp = uKind == 2 && vCloth.z > 0.5;
          if (clasp) c = c * 0.3 + atmosphere(vec3(R.x, abs(R.y), R.z)) * vec3(0.95, 0.80, 0.55) * 0.8;
          c += atmosphere(vec3(R.x, abs(R.y), R.z)) * ((uKind == 4 ? 0.10 : 0.012) + (uKind == 4 ? 0.8 : 0.22) * F + 0.2 * wet * F) * free;
          if (uKind == 4) c += vec3(2.2, 1.3, 0.8) * bright * pow(sat(dot(R, uSunDir)), 60.0) * free;
          outColor = vec4(develop(applyFog(c, vWorld, cameraPosition), vWorld), 1.0);
          if (gone) discard;
        }`,
    }));
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
  }

  put(wear: Looks['wear'], g: BufferGeometry | null) {
    this.kind.value = KIND[wear];
    this.mesh.visible = !!g;
    if (g) this.mesh.geometry = g;
  }
}
