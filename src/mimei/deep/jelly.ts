import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, GLSL3, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Vector3 } from 'three';
import { clamp } from '../core/director';
import { SAFE } from '../core/safe';
import { GLSL, uniforms } from '../core/shared';
import type { Stage } from '../stage';
import { mulberry } from '../world/kit';
import { Gathering } from './gathering';
import { bed } from './place';
import { glows } from './water';

const { sin, cos, hypot, PI, max, min } = Math;
/** D E F A B flat, upwards; the large ones have the low notes. */
const NOTES = [50, 57, 62, 64, 65, 69, 70, 74, 76, 77, 81, 82, 86];
/** So many have to be touched by hand before all of them join in. */
export const ENOUGH = 5;

interface One {
  x: number;
  y: number;
  z: number;
  size: number;
  phase: number;
  beat: number;
  glow: number;
  /** Seconds until the light of a neighbour arrives; negative when nothing is on its way. */
  due: number;
  far: number;
  touched: boolean;
  near: boolean;
  note: number;
  p: Vector3;
}

/** Jellyfish that light up and sound when somebody comes close, and pass it on. */
export class Jellies extends Gathering {
  private all: One[] = [];
  private at: InstancedBufferAttribute;
  private state: InstancedBufferAttribute;
  private tide = 0;

  constructor(s: Stage) {
    super(s, 0);
    const rnd = mulberry(31);
    const count = s.quality.mobile ? 15 : 21;
    for (let i = 0; i < count; i++) {
      const big = i === 0;
      const size = big ? 2.1 : 0.34 + rnd() ** 1.6 * 0.62;
      const a = i * 2.4 + rnd();
      const r = big ? 2.4 : 2.2 + 7.6 * Math.sqrt(i / count);
      const [x, z] = [this.hall.x + sin(a) * r, this.hall.z + cos(a) * r];
      const y = bed(x, z) + (big ? 8.6 : i % 3 === 0 ? 4 + rnd() * 3.5 : 1.7 + rnd() * 1.1);
      const rank = Math.round((1 - clamp((size - 0.34) / 0.62)) * (NOTES.length - 3)) + 2;
      this.all.push({ x, y, z, size, phase: rnd() * 6, beat: (big ? 0.34 : 0.75 - 0.35 * size) * (0.9 + rnd() * 0.2), glow: 0, due: -1, far: 0, touched: false, near: false, note: big ? NOTES[0] : NOTES[rank], p: new Vector3(x, y, z) });
    }
    this.at = new InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(DynamicDrawUsage);
    this.state = new InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(DynamicDrawUsage);
    for (const g of [bell(s.quality.mobile), arms(s.quality.mobile)]) {
      g.setAttribute('aAt', this.at);
      g.setAttribute('aState', this.state);
      g.instanceCount = count;
      const mesh = new Mesh(g, skin(g.getAttribute('aArm') !== undefined));
      mesh.frustumCulled = false;
      mesh.renderOrder = 23;
      this.group.add(mesh);
    }
    s.sound.preloadInstrument('glass', 'bell');
  }

  /** The one the visitor points at, if it is within reach. */
  pick(o: Vector3, d: Vector3) {
    const { player } = this.s;
    let best: One | null = null;
    let least = 1;
    for (const j of this.all) {
      const q = v.copy(j.p).sub(o);
      const along = q.dot(d);
      if (along < 0 || hypot(j.p.x - player.x, j.p.z - player.z) > 13) continue;
      const miss = q.addScaledVector(d, -along).length() / max(j.size * 1.25, along * 0.035);
      if (miss < least) [best, least] = [j, miss];
    }
    if (best) this.touch(best);
    return !!best;
  }
  /** The nearest one, for the keyboard. */
  reach() {
    const { player } = this.s;
    const by = (j: One) => hypot(j.p.x - player.x, j.p.y - player.y - 1.2, j.p.z - player.z) + (j.touched ? 3 : 0);
    const j = this.all.reduce((a, b) => (by(b) < by(a) ? b : a));
    if (by(j) > 10) return false;
    this.touch(j);
    return true;
  }

  private touch(j: One) {
    this.sing(j, 1);
    j.touched = true;
    // The light goes on from one to the next, as far as it lasts.
    for (const k of this.all) {
      if (k === j) continue;
      const d = k.p.distanceTo(j.p);
      if (d < (this.met ? 14 : 5.5) && k.due < 0) [k.due, k.far] = [0.16 + d * 0.13, d];
    }
    if (!this.met && this.all.filter((k) => k.touched).length >= ENOUGH) {
      for (const k of this.all) if (k !== j) [k.due, k.far] = [0.8 + k.p.distanceTo(j.p) * 0.2, 4];
      this.answer();
    }
  }
  private sing(j: One, loud: number) {
    j.glow = max(j.glow, 0.5 + 0.7 * loud);
    const low = j.note < 60;
    this.s.sound.note(low ? 'bell' : 'glass', low ? j.note + 12 : j.note, { gain: (low ? 0.5 : 0.30) * loud, at: j.p, reach: 9, echo: 1, attack: 0.012 });
  }

  remember() {
    this.met = true;
    for (const j of this.all) j.touched = true;
  }

  update(dt: number, away: number) {
    const { player, time } = this.s;
    this.group.visible = away < 62;
    if (!this.group.visible) return;
    this.tide += dt;
    this.all.forEach((j, i) => {
      const t = j.phase + time * j.beat;
      j.p.set(j.x + sin(time * 0.09 + j.phase) * 0.7, j.y + 0.22 * j.size * sin(t * 2 * PI - 0.9) + sin(time * 0.13 + j.phase * 2) * 0.35, j.z + cos(time * 0.08 + j.phase * 3) * 0.7);
      const d = hypot(j.p.x - player.x, (j.p.y - player.y - 1) * 0.8, j.p.z - player.z);
      const near = d < j.size * 1.15 + 0.85;
      if (near && !j.near) this.touch(j);
      j.near = near;
      if (j.due >= 0) {
        j.due -= dt;
        if (j.due < 0) this.sing(j, 0.75 / (1 + j.far * 0.22));
      }
      const rest = this.met ? 0.34 + 0.12 * sin(time * 0.5 + j.phase) : j.touched ? 0.22 : 0.05;
      j.glow += (rest - j.glow) * (1 - Math.exp(-dt * 0.8));
      this.at.setXYZW(i, j.p.x, j.p.y, j.p.z, j.size);
      this.state.setXYZW(i, t, j.glow, j.phase, i ? 0 : 1);
    });
    this.at.needsUpdate = this.state.needsUpdate = true;
    // The brightest two shine on the ground.
    const lit = [...this.all].sort((a, b) => b.glow * b.size - a.glow * a.size);
    for (let i = 0; i < 2; i++) {
      const j = lit[i];
      glows.uGlowAt.value[i].set(j.p.x, j.p.y - 0.3, j.p.z, min(2.4, j.glow * (0.7 + j.size)));
      glows.uGlowHue.value[i].setRGB(0.45, 0.72, 0.95);
    }
  }
}
const v = new Vector3();

/** The bell as angle and way from the crown (0) over the rim (0.62) back up inside (1). */
function bell(coarse: boolean) {
  const [rows, seg] = coarse ? [16, 28] : [22, 44];
  const pos: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) pos.push((i / seg) * PI * 2, j / rows, 0);
  for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) {
    const a = j * (seg + 1) + i;
    idx.push(a, a + seg + 1, a + 1, a + 1, a + seg + 1, a + seg + 2);
  }
  return shape(pos, idx);
}
/** Threads from the rim, and in the middle a few that are wide and frilled. */
function arms(coarse: boolean) {
  const pos: number[] = [];
  const arm: number[] = [];
  const idx: number[] = [];
  const seg = coarse ? 12 : 20;
  const thin = coarse ? 14 : 26;
  for (let n = 0; n < thin + 5; n++) {
    const wide = n >= thin;
    const first = pos.length / 3;
    const a = wide ? (n / 5) * PI * 2 : (n / thin) * PI * 2;
    for (let j = 0; j <= seg; j++) for (const s of [-1, 1]) {
      pos.push(a, j / seg, s);
      arm.push(wide ? 1 : 0, (n * 0.618) % 1);
    }
    for (let j = 0; j < seg; j++) {
      const q = first + j * 2;
      idx.push(q, q + 1, q + 3, q, q + 3, q + 2);
    }
  }
  const g = shape(pos, idx);
  g.setAttribute('aArm', new BufferAttribute(new Float32Array(arm), 2));
  return g;
}
function shape(pos: number[], idx: number[]) {
  const g: InstancedBufferGeometry = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  (g as BufferGeometry).setIndex(idx);
  return g;
}

function skin(threads: boolean) {
  return new ShaderMaterial({
    glslVersion: GLSL3, side: DoubleSide, transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: uniforms({}),
    defines: threads ? { THREADS: '' } : {},
    vertexShader: /* glsl */ `${SAFE}
      #define PI 3.14159265359
      uniform float uTime;
      in vec4 aAt; in vec4 aState;
      #ifdef THREADS
      in vec2 aArm;
      #endif
      out vec3 vWorld; out vec3 vN; out vec4 vState; out vec3 vQ;
      /* It draws itself together quickly, and opens slowly. */
      float squeeze(float t) { float u = fract(t); return u < 0.32 ? smoothstep(0.0, 0.32, u) : 1.0 - smoothstep(0.32, 1.0, u); }
      vec3 dome(float a, float v) {
        float k = squeeze(aState.x - v * 0.16);
        float inside = smoothstep(0.62, 0.66, v), u = v < 0.64 ? v / 0.64 : 1.0 - (v - 0.64) / 0.36 * 0.72;
        float r = sin(min(u, 1.0) * PI * 0.56) * mix(1.06, 0.74, k * u) * (1.0 - 0.07 * inside);
        float y = cos(min(u, 1.0) * PI * 0.56) * mix(0.62, 0.84, k) * (1.0 - 0.18 * inside);
        /* Lobes along the rim. */
        r *= 1.0 + 0.045 * cos(a * 16.0) * smoothstep(0.72, 1.0, u);
        y -= 0.05 * cos(a * 16.0) * smoothstep(0.8, 1.0, u);
        return vec3(sin(a) * r, y, cos(a) * r);
      }
      void main() {
        vState = aState;
        float a = position.x, v = position.y;
        #ifdef THREADS
        float wide = aArm.x, one = aArm.y;
        float k = squeeze(aState.x - 0.12 - v * 0.55);
        vec3 root = wide > 0.5 ? vec3(sin(a) * 0.16, 0.10, cos(a) * 0.16) : dome(a, 0.64);
        float len = wide > 0.5 ? 1.9 + one : 2.4 + 2.2 * one;
        float t = aState.x * 2.2 + aState.z;
        vec3 p = root + vec3(0.0, -v * len * mix(1.0, 0.84, k), 0.0);
        p.xz += (vec2(sin(v * 5.0 - t * 1.6 + one * 30.0), cos(v * 4.3 - t * 1.3 + one * 50.0)) * 0.20 * v + root.xz * 0.35 * v * (0.4 - k)) ;
        float w = wide > 0.5 ? (0.13 + 0.045 * sin(v * 15.0 + one * 20.0 - t * 2.0)) * (1.0 - 0.75 * v) : 0.0045 + 0.005 / max(aAt.w, 1e-3);
        vec3 c = aAt.xyz + p * aAt.w;
        vec3 side = unit(cross(vec3(0.0, 1.0, 0.0), cameraPosition - c) + 1e-4);
        if (wide > 0.5) side = unit(side + 0.8 * vec3(sin(v * 9.0 + one * 9.0), 0.0, cos(v * 9.0 + one * 9.0)));
        vWorld = c + side * position.z * w * aAt.w;
        vN = vec3(0.0); vQ = vec3(v, wide, position.z);
        #else
        vec3 p = dome(a, v), pa = dome(a + 0.02, v) - p, pv = dome(a, min(1.0, v + 0.01)) - dome(a, max(0.0, v - 0.01));
        vN = unit(cross(pv, pa) + 1e-5);
        vWorld = aAt.xyz + p * aAt.w;
        vQ = vec3(a, v, 0.0);
        #endif
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL}
      in vec3 vWorld; in vec3 vN; in vec4 vState; in vec3 vQ; out vec4 outColor;
      void main() {
        float glow = vState.y;
        vec3 cold = mix(vec3(0.20, 0.52, 0.95), vec3(0.50, 0.42, 0.95), sat(vState.z / 6.0) * 0.7);
        vec3 lit = mix(cold, vec3(0.92, 0.95, 1.0), sat(glow * 0.55));
        vec3 c;
        #ifdef THREADS
        float v = sat(vQ.x);
        c = lit * (vQ.y > 0.5 ? 0.055 * (1.0 - abs(vQ.z)) : 0.16) * pow(1.0 - v, 1.2) * (0.35 + 2.4 * glow);
        /* Light runs down the threads. */
        c += lit * (1.0 - smoothstep(0.0, 0.10, abs(fract(v * 1.2 - vState.x * 0.9) - 0.5))) * glow * 0.5 * (1.0 - v);
        #else
        vec3 V = unit(cameraPosition - vWorld);
        float f = sq(sat(1.0 - abs(dot(unit(vN), V)))), v = vQ.y;
        float u = v < 0.64 ? v / 0.64 : 1.0;
        float ribs = pow(clamp(0.5 + 0.5 * cos(vQ.x * 16.0), 0.0, 1.0), 8.0) * smoothstep(0.25, 0.9, u);
        /* Four rings in the crown, as in a moon jelly. */
        vec2 q = vec2(sin(vQ.x), cos(vQ.x)) * u; q = abs(q) - 0.20;
        float ring = (1.0 - smoothstep(0.02, 0.055, abs(length(q) - 0.13))) * step(v, 0.64);
        c = cold * (0.05 + 0.55 * f) * (0.45 + 0.9 * glow) + lit * (ribs * 0.10 + ring * 0.42 + 0.06 + 0.32 * smoothstep(0.9, 1.0, u) * step(v, 0.64)) * (0.25 + 2.4 * glow);
        c += lampLight(vWorld, unit(uLamp - vWorld + 1e-4)) * 0.05 * (0.3 + f);
        #endif
        float veil = exp(-distance(vWorld, cameraPosition) * 0.026) * smoothstep(0.4, 3.6, distance(vWorld, cameraPosition));
        outColor = vec4(develop(c, vWorld) * veil, 1.0);
      }`,
  });
}
