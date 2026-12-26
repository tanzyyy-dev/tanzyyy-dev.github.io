import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, GLSL3, Points, ShaderMaterial, Vector4, type Vector3Like } from 'three';
import { SAFE } from '../core/safe';
import { GLSL, shared, uniforms } from '../core/shared';
import { TOP, WELL } from './place';

/** Lights that live down here and shine on sand and stone: place and strength, and their colours. */
export const GLOWS = 6;
export const glows = {
  uGlowAt: { value: Array.from({ length: GLOWS }, () => new Vector4(0, -99, 0, 0)) },
  uGlowHue: { value: Array.from({ length: GLOWS }, () => new Color(0.4, 0.8, 1)) },
};

/** How sand and stone are lit under water. */
export const WATER = /* glsl */ `
uniform vec4 uGlowAt[${GLOWS}]; uniform vec3 uGlowHue[${GLOWS}];
/* The net of light that small waves throw on whatever lies below them. */
float net(vec2 p, float t) {
  vec2 w = textureLod(uNoise, p * 0.021 + vec2(t * 0.0031, -t * 0.0022), 4.0).rg - 0.5;
  float a = textureLod(uNoise, p * 0.034 + w * 0.30 + vec2(t * 0.0060, t * 0.0041), 3.6).b;
  float b = textureLod(uNoise, p * 0.041 - w * 0.26 - vec2(t * 0.0052, -t * 0.0067), 3.6).b;
  float r = sat(1.0 - abs(a - b) * 11.0);
  /* Far away the lines run together into an even light. */
  return mix(r * r * r, 0.16, smoothstep(6.0, 34.0, length(p - cameraPosition.xz)) * 0.75);
}
/* Morning that comes in through the pool above. */
float well(vec3 p) {
  float r = length(p.xz);
  return (1.0 - smoothstep(${(WELL.r1 - 5).toFixed(1)}, ${(WELL.r1 + 3).toFixed(1)}, r)) * mix(0.55, 1.0, sat(p.y / ${TOP.toFixed(1)}));
}
vec3 waterLight(vec3 p, vec3 n) {
  float up = n.y * 0.5 + 0.5;
  float r = length(p.xz);
  float lines = net(p.xz + n.xz * 0.6 + p.y * 0.3, uTime);
  vec3 e = mix(vec3(0.010, 0.030, 0.052), vec3(0.036, 0.125, 0.172), up);
  e += vec3(0.42, 1.02, 1.12) * sat(n.y * 0.8 + 0.2) * (well(p) * (0.42 + 2.7 * lines) + exp(-r * r * 0.0011) * (0.05 + 0.30 * lines) + 0.05 * lines);
  for (int i = 0; i < ${GLOWS}; i++) {
    vec3 l = uGlowAt[i].xyz - p;
    float d2 = dot(l, l);
    e += uGlowHue[i] * uGlowAt[i].w * sat(dot(n, l) / sqrt(d2 + 1e-3) * 0.7 + 0.3) / (1.0 + d2 * 0.09);
  }
  return e + lampLight(p, n) * 1.15;
}`;

const MAX = 420;
/** Bubbles: they leave, wobble, grow a little and are gone before the surface. */
export class Bubbles {
  points: Points<BufferGeometry, ShaderMaterial>;
  private from = new BufferAttribute(new Float32Array(MAX * 3).fill(-99), 3).setUsage(DynamicDrawUsage);
  private info = new BufferAttribute(new Float32Array(MAX * 4), 4).setUsage(DynamicDrawUsage);
  private next = 0;

  constructor() {
    const g = new BufferGeometry();
    g.setAttribute('position', this.from);
    g.setAttribute('aInfo', this.info);
    this.points = new Points(g, new ShaderMaterial({
      glslVersion: GLSL3, transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: uniforms({}),
      vertexShader: /* glsl */ `${SAFE}
        precision highp float;
        uniform float uTime; uniform vec2 uResolution;
        in vec4 aInfo; /* birth, size, life, seed */
        out float vA; out vec3 vWorld;
        void main() {
          float t = uTime - aInfo.x, life = max(aInfo.z, 0.01); /* nothing has risen yet: 0 */
          float rise = (1.0 + 9.0 * aInfo.y) * (t - 0.3 * (1.0 - exp(-t * 3.3)));
          vWorld = position + vec3(sin(t * (5.0 + aInfo.w * 4.0) + aInfo.w * 40.0), 0.0, cos(t * (4.4 + aInfo.w * 5.0) + aInfo.w * 70.0)) * 0.05 * min(t, 1.5) + vec3(0.0, rise, 0.0);
          vA = step(0.0, t) * smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(life * 0.7, life, t));
          vec4 q = viewMatrix * vec4(vWorld, 1.0);
          gl_Position = vA > 0.0 && q.z < -0.1 ? projectionMatrix * q : vec4(0.0, 0.0, 2.0, 1.0);
          gl_PointSize = clamp(aInfo.y * (1.0 + 0.12 * t) * uResolution.y * projectionMatrix[1][1] / max(-q.z, 1e-4), 1.5, 60.0);
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        in float vA; in vec3 vWorld; out vec4 outColor;
        void main() {
          vec2 q = gl_PointCoord * 2.0 - 1.0;
          float d = length(q);
          if (d > 1.0) discard;
          float rim = smoothstep(0.62, 0.92, d) * (1.0 - smoothstep(0.94, 1.0, d));
          float spot = 1.0 - smoothstep(0.0, 0.30, length(q - vec2(-0.32, -0.42)));
          vec3 c = vec3(0.30, 0.62, 0.70) * (rim * 0.34 + spot * 0.9 + 0.03) + lampLight(vWorld, unit(uLamp - vWorld + 1e-4)) * 0.10 * (rim + spot);
          outColor = vec4(c * vA * (1.0 - fogAmount(vWorld, cameraPosition)), 1.0);
        }`,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 24;
  }
  blow(at: Vector3Like, count: number, wide = 0.12, size = 0.03) {
    const now = shared.uTime.value;
    for (let k = 0; k < count; k++) {
      const i = this.next;
      this.next = (i + 1) % MAX;
      const r = () => (Math.random() - 0.5) * 2 * wide;
      this.from.setXYZ(i, at.x + r(), at.y + r(), at.z + r());
      this.info.setXYZW(i, now + Math.random() * 0.35, size * (0.35 + 1.1 * Math.random() ** 2), 2.2 + Math.random() * 2.6, Math.random());
    }
    this.from.needsUpdate = this.info.needsUpdate = true;
  }
}
