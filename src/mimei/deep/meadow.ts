import { BufferAttribute, DoubleSide, DynamicDrawUsage, GLSL3, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial } from 'three';
import { clamp } from '../core/director';
import { SAFE } from '../core/safe';
import { GLSL, uniforms } from '../core/shared';
import type { Stage } from '../stage';
import { mulberry } from '../world/kit';
import { Gathering } from './gathering';
import { bed } from './place';
import { WATER, glows } from './water';

const { hypot, sin, cos, PI, max } = Math;
/** Share of the meadow that has to shine. */
export const SHARE = 0.55;

/** Sea pens: they light up where someone walks slowly, and hide in the sand from whoever runs. */
export class Meadow extends Gathering {
  private at: Float32Array;
  private lit: Float32Array;
  private hid: Float32Array;
  private wave: Float32Array;
  private state: InstancedBufferAttribute;
  private count: number;
  /** Seconds since the whole meadow began to answer. */
  private since = -1;
  private from: [number, number] = [0, 0];
  private tone = 0;

  constructor(s: Stage) {
    super(s, 2);
    const count = (this.count = s.quality.mobile ? 560 : 1150);
    const rnd = mulberry(5);
    this.at = new Float32Array(count * 4);
    this.lit = new Float32Array(count);
    this.hid = new Float32Array(count);
    this.wave = new Float32Array(count);
    const info = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      const r = Math.sqrt((i + 0.5) / count) * (this.hall.r - 0.9);
      const a = i * 2.39996 + rnd() * 0.5;
      const [x, z] = [this.hall.x + sin(a) * r, this.hall.z + cos(a) * r];
      this.at.set([x, bed(x, z), z, rnd() * PI], i * 4);
      info.set([0.42 + 0.62 * rnd() ** 1.5, rnd()], i * 2);
    }
    const seg = 7;
    const pos: number[] = [];
    const idx: number[] = [];
    for (const across of [0, 1]) for (let j = 0; j <= seg; j++) {
      const q = pos.length / 3;
      pos.push(-1, j / seg, across, 1, j / seg, across);
      if (j < seg) idx.push(q, q + 1, q + 3, q, q + 3, q + 2);
    }
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setIndex(idx);
    g.setAttribute('aAt', new InstancedBufferAttribute(this.at, 4));
    g.setAttribute('aInfo', new InstancedBufferAttribute(info, 2));
    this.state = new InstancedBufferAttribute(new Float32Array(count * 2), 2).setUsage(DynamicDrawUsage);
    g.setAttribute('aState', this.state);
    g.instanceCount = count;
    const mesh = new Mesh(g, new ShaderMaterial({
      glslVersion: GLSL3, side: DoubleSide, uniforms: uniforms({ ...glows }),
      vertexShader: /* glsl */ `${SAFE}
        uniform float uTime; uniform vec3 uFigure; uniform vec4 uPup;
        in vec4 aAt; in vec2 aInfo; in vec2 aState;
        out vec3 vWorld; out vec3 vQ; out vec3 vN; out vec2 vState;
        void main() {
          float h = position.y, tall = aInfo.x * (1.0 - 0.86 * aState.y);
          float a = aAt.w + position.z * 1.5708, t = uTime * 0.8 + aInfo.y * 6.0;
          vec2 side = vec2(cos(a), sin(a));
          float w = 0.115 * aInfo.x * smoothstep(0.10, 0.34, h) * sqrt(max(0.0, 1.0 - pow(max(h, 0.0), 3.0))) + 0.011;
          vec3 p = vec3(aAt.x, aAt.y + h * tall, aAt.z);
          p.xz += side * position.x * w + vec2(sin(t + aAt.x * 0.5), cos(t * 0.8 + aAt.z * 0.5)) * 0.09 * h * h;
          vec2 d = aAt.xz - uFigure.xz; float l = length(d);
          float by = step(abs(uFigure.y - aAt.y), 1.2);
          p.xz += d / (l + 0.01) * (1.0 - smoothstep(0.25, 0.75, l)) * 0.34 * h * by;
          p.y -= (1.0 - smoothstep(0.2, 0.55, l)) * 0.35 * h * tall * by;
          d = aAt.xz - uPup.xz; l = length(d);
          p.xz += d / (l + 0.01) * (1.0 - smoothstep(0.1, 0.45, l)) * 0.2 * h;
          vWorld = p; vQ = vec3(position.x * w / max(0.115 * aInfo.x, 1e-4), h, aInfo.y); vN = vec3(-side.y, 0.3, side.x); vState = aState;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        ${WATER}
        in vec3 vWorld; in vec3 vQ; in vec3 vN; in vec2 vState; out vec4 outColor;
        void main() {
          float x = abs(vQ.x), h = vQ.y;
          /* Feathers grow upwards from the stem. */
          float barb = 0.5 + 0.5 * sin((h - x * 0.13) * 78.0);
          if (x > 0.12 && barb < 0.20 + 0.5 * x) discard;
          vec3 N = unit(vN), V = unit(cameraPosition - vWorld);
          if (dot(N, V) < 0.0) N = -N;
          vec3 albedo = mix(vec3(0.17, 0.14, 0.15), vec3(0.34, 0.26, 0.27), h);
          vec3 c = albedo * waterLight(vWorld, N) * (0.35 + 0.65 * h);
          vec3 hue = mix(vec3(0.10, 0.62, 0.66), vec3(0.42, 0.90, 0.62), vQ.z);
          float tip = smoothstep(0.35, 1.0, h) * (0.45 + 0.55 * smoothstep(0.35, 0.95, x)) + 0.22 * (1.0 - smoothstep(0.0, 0.14, x));
          c += mix(hue, vec3(0.94, 1.0, 0.90), sat(vState.x - 0.85)) * tip * vState.x * (0.85 + 0.15 * sin(uTime * 1.7 + vQ.z * 40.0)) * 1.15;
          outColor = vec4(develop(applyFog(c, vWorld, cameraPosition), vWorld), 1.0);
        }`,
    }));
    mesh.frustumCulled = false;
    this.group.add(mesh);
  }

  /** Share of it that shines. */
  get shining() {
    let n = 0;
    for (const v of this.wave) if (v > 0.3) n++;
    return n / this.count;
  }
  remember() {
    this.met = true;
    this.wave.fill(0.42);
    this.lit.fill(0.42);
  }

  update(dt: number, away: number) {
    const { player, sound } = this.s;
    this.group.visible = away < 58;
    if (!this.group.visible) return;
    const low = player.y - bed(player.x, player.z) < 1.4;
    const fast = player.speed > 4.4;
    let fresh = 0;
    let [gx, gz, sum] = [0, 0, 0];
    if (this.since >= 0) this.since += dt;
    for (let i = 0; i < this.count; i++) {
      const [x, z] = [this.at[i * 4], this.at[i * 4 + 2]];
      const d = hypot(x - player.x, z - player.z);
      if (low && d < (fast ? 3.4 : 1.9)) {
        if (fast) this.hid[i] = 1;
        else if (player.speed > 0.2 || this.wave[i] > 0.1) {
          if (this.wave[i] < 0.3) fresh++;
          this.wave[i] = 1;
        }
      }
      // What has been lit goes on shining for a long time, and then for good.
      if (!this.met) this.wave[i] = max(0, this.wave[i] - dt / 70);
      let want = this.met ? 0.42 + 0.5 * max(0, 1 - d / 3) : this.wave[i] * 0.85;
      if (this.since >= 0 && this.since < 9) {
        const front = this.since * 4.2 - hypot(x - this.from[0], z - this.from[1]);
        if (front < 0) want = max(want * 0.6, this.wave[i] * 0.6);
        else want = max(want, 1.7 * Math.exp(-front * 0.22));
      }
      this.lit[i] += (want * (1 - this.hid[i]) - this.lit[i]) * (1 - Math.exp(-dt * (want > this.lit[i] ? 5 : 1.1)));
      this.hid[i] = max(0, this.hid[i] - dt * (this.hid[i] > 0.92 ? 0.045 : 0.6));
      this.state.array[i * 2] = this.lit[i];
      this.state.array[i * 2 + 1] = clamp(this.hid[i] * 1.2);
      gx += x * this.lit[i];
      gz += z * this.lit[i];
      sum += this.lit[i];
    }
    this.state.needsUpdate = true;
    const g = glows.uGlowAt.value[2];
    if (sum > 1) g.set(gx / sum, bed(gx / sum, gz / sum) + 1.6, gz / sum, 1.1 * clamp(sum / (this.count * 0.4)));
    glows.uGlowHue.value[2].setRGB(0.22, 0.75, 0.66);
    this.tone -= dt;
    if (fresh && this.tone < 0) {
      this.tone = 0.42;
      const n = [62, 64, 65, 69, 70, 74];
      sound.note('pluck', n[Math.floor(Math.random() * n.length)], { gain: 0.16, echo: 1, at: { x: player.x, y: player.y, z: player.z } });
    }
    if (!this.met && fresh && this.shining > SHARE) {
      this.since = 0;
      this.from = [player.x, player.z];
      this.wave.fill(0.42);
      this.answer();
    }
  }
}
