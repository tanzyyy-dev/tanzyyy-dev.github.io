import { BufferAttribute, BufferGeometry, AdditiveBlending, DataTexture, GLSL3, LinearFilter, Points, RedFormat, RepeatWrapping, ShaderMaterial, UnsignedByteType, Vector3 } from 'three';
import { SAFE } from '../core/safe';
import { GLSL, uniforms } from '../core/shared';
import { SONGS } from './songs';

const BANDS = 48;
const ROWS = 256;
/** Moments kept per second, and how fast they travel over the water in metres per second. */
const RATE = 30;
const SPEED = 11;
const [NEAR, FAR] = [11.5, 74];

/**
 * Small lights on the sea around the ring. Each circle of them is a moment of
 * the music: it leaves the stones when it sounds and goes out to the horizon.
 * Around the circle lie the pitches, low notes in front of the stones.
 */
export class Waves {
  points: Points<BufferGeometry, ShaderMaterial>;
  hue = new Vector3(0.7, 0.85, 1);
  /** Low notes, 0 to 1, and all together. */
  bass = 0;
  level = 0;
  private data = new Uint8Array(BANDS * ROWS);
  private map: DataTexture;
  private head = 0;
  private since = 0;
  private uniforms;

  constructor(coarse: boolean) {
    const [around, rings] = coarse ? [128, 30] : [192, 46];
    const at = new Float32Array(around * rings * 3);
    let n = 0;
    for (let j = 0; j < rings; j++) {
      const r = NEAR + (FAR - NEAR) * (j / (rings - 1)) ** 1.35;
      for (let i = 0; i < around; i++) {
        at[n++] = ((i + (j % 2) * 0.5) / around) * Math.PI * 2;
        at[n++] = r;
        at[n++] = ((i * 7919 + j * 104729) % 997) / 997;
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(at, 3));
    this.map = new DataTexture(this.data, BANDS, ROWS, RedFormat, UnsignedByteType);
    this.map.wrapT = RepeatWrapping;
    this.map.magFilter = this.map.minFilter = LinearFilter;
    this.uniforms = uniforms({ uMap: { value: this.map }, uHead: { value: 0 }, uHue: { value: this.hue } });
    this.points = new Points(g, new ShaderMaterial({
      glslVersion: GLSL3, transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: this.uniforms,
      vertexShader: /* glsl */ `${SAFE}
        uniform sampler2D uMap; uniform float uHead; uniform vec2 uResolution; uniform float uTime;
        out float vPower; out vec3 vWorld;
        void main() {
          float r = position.y;
          /* Between two stones the pitches rise and fall again. */
          float x = abs(fract(position.x * ${(SONGS.length / (Math.PI * 2)).toFixed(5)}) * 2.0 - 1.0);
          float row = uHead - 1.5 - (r - ${NEAR.toFixed(1)}) * ${(RATE / SPEED).toFixed(4)};
          float v = textureLod(uMap, vec2(mix(0.5, ${BANDS - 0.5}, x) / ${BANDS}.0, row / ${ROWS}.0), 0.0).r;
          float far = 1.0 - smoothstep(${(FAR * 0.45).toFixed(1)}, ${FAR.toFixed(1)}, r);
          v *= mix(0.45, 1.0, far);
          float drift = sin(uTime * 0.7 + position.z * 40.0);
          vWorld = vec3(sin(position.x) * r, 0.10 + v * v * 2.6 + 0.04 * drift, cos(position.x) * r);
          vPower = (0.05 + 0.03 * drift + 2.3 * v * v) * far;
          vec4 p = viewMatrix * vec4(vWorld, 1.0);
          gl_Position = projectionMatrix * p;
          float size = 0.17 + 0.42 * v;
          float px = size * uResolution.y * projectionMatrix[1][1] / max(gl_Position.w, 1e-4) * 0.5;
          gl_PointSize = clamp(px, 2.0, 48.0);
          /* What is smaller than a pixel is fainter instead. */
          vPower *= min(1.0, px * 0.5);
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        uniform vec3 uHue;
        in float vPower; in vec3 vWorld; out vec4 outColor;
        void main() {
          float d = length(gl_PointCoord * 2.0 - 1.0);
          if (d > 1.0) discard;
          vec3 c = uHue * ((1.0 - smoothstep(0.0, 0.5, d)) * 1.4 + pow(1.0 - d, 2.4) * 0.5);
          outColor = vec4(develop(c, vWorld) * vPower * (1.0 - fogAmount(vWorld, cameraPosition)), 1.0);
        }`,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 25;
  }

  /** Take in what is heard now; without it the sea grows calm. */
  update(dt: number, levels: Uint8Array | null, step: number) {
    this.since += dt * RATE;
    if (this.since > 8) this.since = 8;
    while (this.since >= 1) {
      this.since--;
      this.head++;
      const row = (this.head % ROWS) * BANDS;
      let low = 0;
      let all = 0;
      for (let b = 0; b < BANDS; b++) {
        let v = 0;
        if (levels) {
          const [from, to] = [b, b + 1].map((q) => (48 * 2 ** ((q / BANDS) * 7.4)) / step);
          for (let i = Math.floor(from); i <= Math.min(levels.length - 1, Math.max(Math.floor(from), Math.ceil(to) - 1)); i++) v = Math.max(v, levels[i] / 255);
          v = Math.min(1, Math.max(0, (v + (b / BANDS) * 0.16 - 0.42) * 1.9));
        }
        this.data[row + b] = Math.round(v * 255);
        all += v / BANDS;
        if (b < 12) low += v / 12;
      }
      this.bass += (low - this.bass) * 0.5;
      this.level += (all - this.level) * 0.3;
      this.map.needsUpdate = true;
    }
    this.uniforms.uHead.value = (this.head % ROWS) + this.since;
  }
}
