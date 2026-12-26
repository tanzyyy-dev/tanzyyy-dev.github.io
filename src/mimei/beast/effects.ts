import {
  AdditiveBlending, BufferAttribute, BufferGeometry, DynamicDrawUsage, GLSL3, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial,
  Vector3, type Vector3Like,
} from 'three';
import { clamp, ease, mix } from '../core/director';
import { SAFE } from '../core/safe';
import { GLSL, uniforms } from '../core/shared';
import type { Spray } from '../world/spray';
import { block, carve, geometry, open } from '../world/carve';
import { paint } from '../world/script';
import { Strand, thread } from '../world/thread';
import { stoneOfTheBeast } from './body';
import { ARENA, FLAMES, Fight, type Mark } from './fight';
import { GLOW, Glow } from './glow';

/**
 * Everything of the encounter that is neither the beast nor the visitor. One
 * rule runs through all of it: what is the colour of fire can hurt, and what is
 * white belongs to the visitor.
 */
const { sin, cos, PI, hypot, random } = Math;
const v = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const FIRE = 'const vec3 FIRE = vec3(1.0, 0.40, 0.11);';

/* ------------------------------------------------------ marks on the water */

export const KIND = { paw: 0, echo: 0, leap: 0, word: 1, drop: 2, spin: 3, lane: 4, burn: 5 };
const MOST = 40;

/** Where something is about to come down: an outline from the beginning, filled as the moment comes closer. */
export class Marks {
  mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private at = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(DynamicDrawUsage);
  private look = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(DynamicDrawUsage);
  private n = 0;

  constructor() {
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1]), 3));
    g.setIndex([0, 2, 1, 0, 3, 2]);
    g.setAttribute('aAt', this.at);
    g.setAttribute('aLook', this.look);
    g.instanceCount = 0;
    this.mesh = new Mesh(g, new ShaderMaterial({
      glslVersion: GLSL3, transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: uniforms({}),
      vertexShader: /* glsl */ `${SAFE}
        in vec4 aAt; /* x, z, radius, how far the moment has come (0 to 1) */
        in vec4 aLook; /* kind, strength, angle, length */
        out vec2 vQ; out vec4 vLook; out float vT; out vec3 vWorld; out float vR;
        void main() {
          bool lane = aLook.x > 3.5 && aLook.x < 4.5;
          vec2 p = lane ? vec2(position.x * aAt.z, (position.z * 0.5 + 0.5) * aLook.w) : position.xz * aAt.z * 1.3;
          vQ = lane ? vec2(position.x, p.y) : position.xz * 1.3;
          float c = cos(aLook.z), s = sin(aLook.z);
          vWorld = vec3(aAt.x + p.x * c + p.y * s, 0.03, aAt.y - p.x * s + p.y * c);
          vLook = aLook; vT = aAt.w; vR = aAt.z;
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        in vec2 vQ; in vec4 vLook; in float vT; in vec3 vWorld; in float vR; out vec4 outColor;
        ${FIRE}
        float pads(vec2 p) {
          float d = length((p - vec2(0.0, -0.24)) / vec2(0.46, 0.38)) - 1.0;
          vec2 q = vec2(abs(p.x), p.y);
          d = min(d, length((q - vec2(0.20, 0.52)) / vec2(0.155, 0.23)) - 1.0);
          return min(d, length((q - vec2(0.55, 0.20)) / vec2(0.145, 0.22)) - 1.0);
        }
        void main() {
          int kind = int(vLook.x + 0.5);
          float grain = texture(uNoise, vWorld.xz * 0.21).b, fine = texture(uNoise, vWorld.xz * 0.9).b;
          vec2 way = vWorld.xz - vec2(uTime * 0.5, uTime * 0.9);
          float tongues = texture(uNoise, way * 0.09).b * 0.7 + texture(uNoise, way * 0.31 + 0.4).b * 0.5;
          float a = 0.0;
          if (kind == 4) {
            /* The way it is going to run, scratched by its claws. */
            float edge = 1.0 - smoothstep(0.0, 0.045, abs(abs(vQ.x) - 0.95 + 0.05 * grain));
            float claw = (1.0 - smoothstep(0.0, 0.10, abs(abs(vQ.x) - 0.30))) + (1.0 - smoothstep(0.0, 0.08, abs(vQ.x))) + (1.0 - smoothstep(0.0, 0.08, abs(abs(vQ.x) - 0.62)));
            float run = fract(vQ.y * 0.16 - uTime * 1.9 + 0.10 * abs(vQ.x));
            float ends = smoothstep(0.0, 2.0, vQ.y) * (1.0 - smoothstep(vLook.w - 3.0, vLook.w, vQ.y));
            a = (edge * 0.9 + claw * pow(run, 3.0) * (0.35 + 1.1 * vT) * (0.5 + fine) + 0.05 + 0.12 * vT * vT) * ends;
          } else if (kind == 5) {
            /* All of the sea but for one circle: first a glow that closes in on it, then fire. */
            float d = length(vQ) * vR, r = vLook.w;
            float from = length(vWorld.xz - vec2(${ARENA.x.toFixed(1)}, ${ARENA.z.toFixed(1)}));
            float burns = step(1.0, vT), near = min(vT * vT, 1.0);
            float reach = smoothstep(0.0, mix(6.0, 0.7, near), d - r - mix(24.0, 0.0, near));
            a = reach * (0.03 + 0.16 * near * tongues + burns * (0.02 + 1.15 * pow(max(tongues, 0.0), 4.0)));
            a += burns * (1.0 - smoothstep(0.0, 1.1, d - r)) * 0.3 * (0.4 + tongues);
            a *= step(r, d) * (1.0 - smoothstep(${(ARENA.r - 0.8).toFixed(1)}, ${ARENA.r.toFixed(1)}, from));
            float rim = (1.0 - smoothstep(0.02, 0.10, abs(d - r + 0.06))) * (0.75 + 0.25 * sin(uTime * 5.0)) + 0.05 * step(d, r);
            outColor = vec4((FIRE * a * 1.4 + vec3(1.0, 0.92, 0.80) * rim * 1.3) * vLook.y * (1.0 - fogAmount(vWorld, cameraPosition)), 1.0);
            return;
          } else {
            float d = length(vQ);
            float wide = 0.030 + 0.05 / max(vR, 1e-3);
            float ring = 1.0 - smoothstep(0.0, wide, abs(d - 0.97 + 0.02 * grain));
            /* The filling reaches the outline exactly when the blow falls. */
            float t = vT * vT * (1.5 - 0.5 * vT);
            float fill = (1.0 - smoothstep(t - 0.10, t + 0.02, d)) * step(d, 1.0);
            float front = (1.0 - smoothstep(0.0, 0.09, abs(d - t))) * step(d, 1.0) * step(0.02, vT);
            if (kind == 0) {
              float p = pads(vQ);
              a = ring * 1.1 + (1.0 - smoothstep(-0.10, 0.05, p)) * (0.20 + 1.1 * vT) * (0.55 + 0.7 * grain) + fill * 0.16 + front * 0.6;
            } else if (kind == 3) {
              float turn = angle(vQ.y, vQ.x) * 1.9099 + uTime * 2.2 * vLook.w;
              a = ring * (0.35 + 0.9 * smoothstep(0.35, 0.65, abs(fract(turn) - 0.5) * 2.0)) + smoothstep(0.72, 1.0, d) * step(d, 1.0) * 0.16;
            } else a = ring * 1.05 + fill * (0.22 + 0.25 * grain) + front * 0.8;
          }
          if (a < 0.004) discard;
          /* It lies on the water like the glow of a fire below. */
          outColor = vec4(FIRE * a * vLook.y * 1.5 * (0.92 + 0.08 * sin(uTime * 21.0)) * (1.0 - fogAmount(vWorld, cameraPosition)), 1.0);
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
  }
  begin() {
    this.n = 0;
  }
  add(kind: number, x: number, z: number, r: number, t: number, strength = 1, angle = 0, length = 0) {
    if (this.n >= MOST || strength < 0.01) return;
    this.at.setXYZW(this.n, x, z, r, clamp(t));
    this.look.setXYZW(this.n++, kind, strength, angle, length);
  }
  end() {
    this.mesh.geometry.instanceCount = this.n;
    this.at.needsUpdate = this.look.needsUpdate = true;
  }
}

/* --------------------------------------------------------- walls of water */

const AROUND = 160;
const ROWS = 6;
const WAVES = 8;

/** Rings of water that run outwards; as high as they look, and low enough to jump. */
export class Walls {
  mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private at = new InstancedBufferAttribute(new Float32Array(WAVES * 4), 4).setUsage(DynamicDrawUsage);
  private n = 0;

  constructor() {
    const pos: number[] = [];
    const idx: number[] = [];
    for (let j = 0; j <= ROWS; j++) for (let i = 0; i <= AROUND; i++) pos.push(i / AROUND, j / ROWS, 0);
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < AROUND; i++) {
      const a = j * (AROUND + 1) + i;
      idx.push(a, a + 1, a + AROUND + 2, a, a + AROUND + 2, a + AROUND + 1);
    }
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setIndex(idx);
    g.setAttribute('aAt', this.at);
    g.instanceCount = 0;
    this.mesh = new Mesh(g, new ShaderMaterial({
      glslVersion: GLSL3, side: 2, transparent: true, depthWrite: false, uniforms: uniforms({ uFoam: { value: 1 } }),
      vertexShader: /* glsl */ `${SAFE}
        precision highp float;
        uniform float uTime; uniform sampler2D uNoise;
        in vec4 aAt; /* x, z, radius, height */
        out vec3 vWorld; out vec3 vN; out vec2 vQ; out float vHigh;
        void main() {
          float a = position.x * 6.2831853;
          vec2 d = vec2(sin(a), cos(a));
          /* From the long back over the crest to the steep front. */
          float s = clamp(position.y, 0.0, 1.0);
          float n = textureLod(uNoise, vec2(position.x * 3.0, aAt.z * 0.021 + aAt.x), 0.0).b;
          float high = aAt.w * (0.72 + 0.62 * n);
          float out1 = mix(-1.5, 0.30, pow(s, 0.8)) + 0.34 * exp(-sq((s - 0.8) / 0.12));
          float up = pow(max(sin(3.14159 * pow(s, 2.1)), 0.0), 1.35);
          vec2 p = aAt.xy + d * (aAt.z + out1);
          vWorld = vec3(p.x, up * high + 0.012, p.y);
          vN = unit(vec3(d.x * (s - 0.62) * 2.4, 0.7, d.y * (s - 0.62) * 2.4));
          vQ = vec2(position.x, s); vHigh = up;
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        uniform float uFoam; /* white in the dark would look as if it were the visitor's */
        in vec3 vWorld; in vec3 vN; in vec2 vQ; in float vHigh; out vec4 outColor;
        ${FIRE}
        void main() {
          vec3 V = unit(cameraPosition - vWorld);
          vec3 N = unit(vN + (texture(uNoise, vWorld.xz * 0.35 + uTime * 0.1).rgb - 0.5) * 0.7);
          if (dot(N, V) < 0.0) N = reflect(N, V);
          float f = 0.06 + 0.94 * pow(1.0 - sat(dot(N, V)), 3.0);
          vec3 c = atmosphere(unit(reflect(-V, N) * vec3(1.0, 0.4, 1.0) + vec3(0.0, 0.04, 0.0))) * (0.25 + f) + vec3(0.012, 0.018, 0.024) + lampLight(vWorld, N) * 0.12;
          float foam = smoothstep(0.42, 0.66, texture(uNoise, vec2(vQ.x * 34.0, vQ.y * 1.3 - uTime * 0.7)).b + 0.5 * vHigh - 0.24);
          c += foam * skyTint() * 2.4 * uFoam;
          c = develop(c, vWorld);
          /* Fire shines through where the water is thin. */
          float crest = pow(max(vHigh, 0.0), 5.0);
          c += FIRE * (crest * (0.9 + 1.4 * foam) + 0.10 * vHigh);
          float a = smoothstep(0.0, 0.35, vHigh) * 0.92 + 0.06;
          outColor = vec4(mix(c, fogColor(vWorld - cameraPosition), fogAmount(vWorld, cameraPosition)), a * smoothstep(0.0, 0.06, vQ.y) * (1.0 - smoothstep(0.94, 1.0, vQ.y)));
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
  }
  begin() {
    this.n = 0;
  }
  add(x: number, z: number, r: number, high: number) {
    if (this.n < WAVES && high > 0.02) this.at.setXYZW(this.n++, x, z, r, high);
  }
  end() {
    this.mesh.geometry.instanceCount = this.n;
    this.at.needsUpdate = true;
  }
}

/* ---------------------------------------------------------- stone letters */

const CELLS = 72;
/** A letter as a block of stone, one metre high. */
function glyph(mask: Uint8ClampedArray, channel: number) {
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < CELLS && y < CELLS && mask[(y * CELLS + x) * 4 + channel] > 110;
  const R = 9;
  const far = new Float32Array(CELLS * CELLS);
  for (let y = 0; y < CELLS; y++) for (let x = 0; x < CELLS; x++) {
    const me = inside(x, y);
    let best = R * R;
    for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) {
      const d = a * a + b * b;
      if (d < best && inside(x + a, y + b) !== me) best = d;
    }
    far[y * CELLS + x] = (me ? -1 : 1) * (Math.sqrt(best) - 0.5);
  }
  const at = (x: number, y: number) => far[clamp(y, 0, CELLS - 1) * CELLS + clamp(x, 0, CELLS - 1)];
  const f = (x: number, y: number, z: number) => {
    const [u, w] = [(x + 0.6) / 1.2 * CELLS - 0.5, (0.6 - y) / 1.2 * CELLS - 0.5];
    const [i, j] = [Math.floor(u), Math.floor(w)];
    const [s, t] = [u - i, w - j];
    const d = mix(mix(at(i, j), at(i + 1, j), s), mix(at(i, j + 1), at(i + 1, j + 1), s), t) * (1.2 / CELLS) - 0.016;
    // Rounded edges, as if it had lain in the sea for long.
    const [p, q] = [d + 0.03, Math.abs(z) - 0.13 + 0.03];
    return hypot(Math.max(p, 0), Math.max(q, 0)) + Math.min(Math.max(p, q), 0) - 0.03;
  };
  const { pos, idx } = carve(f, [-0.62, -0.62, -0.17], [0.62, 0.62, 0.17], 0.031);
  return geometry(pos, idx, {
    uv: { size: 2, of: (x, y, z) => [(x + z) * 4, (y + z * 0.5) * 4] },
    aInfo: { size: 2, of: (x, y, z, n) => [0.3 + 0.7 * open((a, b, c) => block([a, b, c], [0, 0, 0], [0.5, 0.5, 0.1], 0.05), x, y, z, n, [0.1]), clamp((0.09 - Math.abs(z)) / 0.05) * 0.55] },
  }, f, 0.014);
}

interface Letter {
  mesh: Mesh<BufferGeometry, ShaderMaterial>;
  t: number;
  land: number;
  from: Vector3;
  to: Vector3;
  spin: number;
  lean: number;
  gone: boolean;
}
/** How high the letters stand. */
const TALL = 2.5;

/* ------------------------------------------------------------ the visitor */

interface Bolt {
  t: number;
  long: number;
  from: Vector3;
  bend: Vector3;
  aim: (out: Vector3) => unknown;
  hit: (at: Vector3) => void;
}
interface Ember {
  t: number;
  long: number;
  from: Vector3;
  to: Vector3;
  high: number;
}

export class Effects {
  group = new Group();
  glow = new Glow(460);
  private marks = new Marks();
  readonly walls = new Walls();
  private edgeAt = new Strand(120);
  private edge = thread(this.edgeAt);
  private letters: Letter[] = [];
  /** Each letter twice: as it is read, and as a sign nobody can read yet. */
  private shapes: BufferGeometry[][] = [];
  private stone = uniforms({ uFire: { value: 0.9 }, uFlash: { value: 0 }, uPale: { value: 0.62 }, uAmbient: { value: 1 }, uGrain: { value: 0.35 } });
  private material = stoneOfTheBeast(this.stone);
  private bolts: Bolt[] = [];
  private embers: Ember[] = [];
  /** Brightness of each of the five flames, and of the circle around the place. */
  flames = Array.from({ length: FLAMES }, () => 0);
  ring = 0;
  /** How many flames the visitor starts with. */
  most = FLAMES;
  private spinAt = 0;

  constructor(private spray: Spray, private ripple: (x: number, z: number, size: number) => void) {
    const n = 120;
    const on = (i: number) => [ARENA.x + sin((i / n) * 2 * PI) * ARENA.r, 0.04, ARENA.z + cos((i / n) * 2 * PI) * ARENA.r, (i / n) * 40];
    for (let i = 0; i < n; i++) this.edgeAt.add(on(i), on(i + 1));
    this.edge.uniforms.uWidth.value = 0.035;
    this.edge.uniforms.uLeast.value = 1.1;
    this.edge.uniforms.uInk.value.setRGB(1, 0.9, 0.78);
    this.edge.uniforms.uStream.value = 0.5;
    this.group.add(this.edge.mesh, this.marks.mesh, this.walls.mesh, this.glow.points);
  }

  /** Carve the letters of its voice; gives way to the picture in between. */
  async build(word: string, wait: () => Promise<unknown>) {
    for (const ch of word) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = CELLS;
      const c = canvas.getContext('2d', { willReadFrequently: true })!;
      c.globalCompositeOperation = 'lighter';
      paint(c, 0, 0, CELLS, CELLS, { lines: [ch], vertical: true, size: 0.86 });
      const { data } = c.getImageData(0, 0, CELLS, CELLS);
      const pair = [glyph(data, 0)];
      await wait();
      pair.push(glyph(data, 1));
      await wait();
      this.shapes.push(pair);
    }
  }

  /** Hide everything that is in the air or on the water. */
  clear() {
    for (const l of this.letters) l.mesh.removeFromParent();
    this.letters = [];
    this.bolts = [];
    this.embers = [];
    for (const list of [this.marks, this.walls]) {
      list.begin();
      list.end();
    }
  }

  /** Throw a light; it finds its own way to the aim. */
  throw(from: Vector3Like, aim: Bolt['aim'], hit: Bolt['hit']) {
    const to = v();
    aim(to);
    const d = to.distanceTo(from as Vector3);
    const side = random() < 0.5 ? -1 : 1;
    const [ax, az] = [-(to.z - from.z) / (d || 1), (to.x - from.x) / (d || 1)];
    const wide = side * (0.8 + random() * 2.4);
    this.bolts.push({ t: 0, long: 0.34 + 0.011 * d, from: v(from.x, from.y, from.z), bend: v(ax * wide, 1.2 + random() * 2.6, az * wide), aim, hit });
  }

  /** The n-th letter of its voice flies from the mouth to a mark. */
  word(n: number, from: Vector3Like, mark: Mark, legible: boolean, towards: number) {
    const pair = this.shapes[n % this.shapes.length];
    if (!pair) return;
    const mesh = new Mesh(pair[legible ? 0 : 1], this.material);
    mesh.frustumCulled = false;
    this.group.add(mesh);
    this.letters.push({ mesh, t: 0, land: mark.land, from: v(from.x, from.y, from.z), to: v(mark.x, TALL * 0.32, mark.z), spin: towards, lean: (random() - 0.5) * 0.5, gone: false });
  }

  /** Burning drops leave the coat and come down on their marks. */
  scatter(from: Vector3Like, marks: Mark[]) {
    for (const m of marks) {
      const d = hypot(m.x - from.x, m.z - from.z) || 1;
      const f = v(from.x + ((m.x - from.x) / d) * 2, from.y + random() * 3, from.z + ((m.z - from.z) / d) * 2);
      this.embers.push({ t: 0, long: m.land, from: f, to: v(m.x, 0, m.z), high: 3 + random() * 5 });
    }
  }

  /**
   * One frame. `dt` is the time of the fight, `real` that of the visitor; `me`
   * is where the visitor stands.
   */
  update(dt: number, real: number, time: number, fight: Fight | null, me: Vector3Like, pose: (glow: Glow) => void) {
    const { glow, marks, walls } = this;
    glow.begin();
    marks.begin();
    walls.begin();
    pose(glow);
    this.edge.uniforms.uGlow.value = this.ring * 0.42;
    this.edge.mesh.visible = this.ring > 0.01;

    if (fight) {
      for (const m of fight.marks) {
        const k = clamp(m.t / 0.12);
        const angle = m.a ?? (m.kind === 'paw' || m.kind === 'leap' ? fight.heading : 0);
        marks.add(KIND[m.kind], m.x, m.z, m.r, m.t / m.land, k, angle);
      }
      const { lane, calm } = fight;
      if (calm) marks.add(KIND.burn, calm.x, calm.z, ARENA.r * 1.7, calm.near, clamp(fight.t / 0.2), 0, calm.r);
      if (lane) marks.add(KIND.lane, lane.x + sin(lane.a) * lane.done, lane.z + cos(lane.a) * lane.done, 1.95, clamp(fight.t / lane.from), clamp(fight.t / 0.25), lane.a, Math.max(1, lane.length - lane.done + 4));
      const spin = fight.act === 'spin' && !fight.open ? 1 : 0;
      this.spinAt += (spin - this.spinAt) * (1 - Math.exp(-dt * 6));
      if (this.spinAt > 0.02) marks.add(KIND.spin, fight.x, fight.z, 4.7, 0, this.spinAt, 0, fight.way);
      for (const w of fight.waves) walls.add(w.x, w.z, w.r, 0.62 * clamp(w.t / 0.12) * clamp((ARENA.r * 1.7 - w.r) / 8));
    }

    for (const l of [...this.letters]) this.fly(l, dt);
    for (const e of [...this.embers]) {
      e.t += dt / e.long;
      if (e.t >= 1) {
        this.embers.splice(this.embers.indexOf(e), 1);
        this.spray.burst({ x: e.to.x, y: 0.05, z: e.to.z }, { count: 14, out: 1.4, up: 2.6, size: 0.035, glow: 1, life: 0.6, weight: 0.8 });
        this.ripple(e.to.x, e.to.z, 0.3);
        continue;
      }
      for (let i = 0; i < 4; i++) {
        const t = Math.max(0, e.t - i * 0.022);
        p0.lerpVectors(e.from, e.to, t).y += 4 * e.high * t * (1 - t);
        glow.add(p0, mix(1.5, 0.7, i / 4), 1.1 * (1 - i / 4.5), GLOW.ember, e.high + i);
      }
    }

    for (const b of [...this.bolts]) {
      b.t += real / b.long;
      b.aim(p1);
      if (b.t >= 1) {
        this.bolts.splice(this.bolts.indexOf(b), 1);
        b.hit(p1.clone());
        continue;
      }
      for (let i = 0; i < 7; i++) {
        const t = clamp(b.t - i * 0.035);
        const q = t * t * (1.6 - 0.6 * t);
        p0.lerpVectors(b.from, p1, q).addScaledVector(b.bend, 4 * q * (1 - q) * (1 - 0.35 * q));
        glow.add(p0, mix(1.0, 0.45, i / 7), 1.25 * (1 - i / 7.5) ** 1.5, GLOW.light, i);
      }
    }

    // What the visitor has left: five small flames that go round them.
    this.flames.forEach((k, i) => {
      if (k < 0.01) return;
      const a = time * 0.9 + (i / this.most) * PI * 2;
      const r = 0.92 + 0.05 * sin(time * 2.1 + i);
      p0.set(me.x + sin(a) * r, me.y + 1.02 + 0.16 * sin(a * 2 + time * 0.7), me.z + cos(a) * r);
      glow.add(p0, 0.72 * ease(clamp(k)) + 0.5 * Math.max(0, k - 1), 0.75 * Math.min(1.6, k), GLOW.light, i);
    });
    glow.end();
    marks.end();
    walls.end();
  }

  private fly(l: Letter, dt: number) {
    const before = l.t;
    l.t += dt;
    const u = l.t / l.land;
    const m = l.mesh;
    if (u < 1) {
      const q = u ** 1.15;
      m.position.lerpVectors(l.from, l.to, q).y += 4 * 3.6 * q * (1 - q);
      m.scale.setScalar(TALL * mix(0.28, 1, ease(clamp(u * 1.5))));
      m.rotation.set((1 - u) * -5.5, l.spin, (1 - u) * l.lean * 6 + l.lean, 'YXZ');
      return;
    }
    if (before < l.land) {
      this.spray.burst({ x: l.to.x, y: 0.05, z: l.to.z }, { count: 110, out: 3.4, up: 6.4, wide: 0.9, size: 0.04, life: 1.2 });
      this.ripple(l.to.x, l.to.z, 1);
    }
    // It stands there for a moment, so that it can be read, and goes down.
    const s = l.t - l.land;
    m.position.copy(l.to).y += 0.07 * Math.exp(-s * 6) * sin(s * 40) - Math.max(0, s - 1.1) ** 1.7 * 1.5;
    m.rotation.set(0.10 * Math.exp(-s * 4) * sin(s * 22), l.spin, l.lean, 'YXZ');
    if (m.position.y < -TALL * 0.75) {
      m.removeFromParent();
      this.letters.splice(this.letters.indexOf(l), 1);
    }
  }
}
const [p0, p1] = [v(), v()];
