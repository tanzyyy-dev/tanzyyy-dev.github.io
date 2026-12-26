import { AdditiveBlending, BufferAttribute, BufferGeometry, DynamicDrawUsage, GLSL3, Points, ShaderMaterial, type Vector3Like } from 'three';
import { SAFE } from '../core/safe';
import { GLSL, shared, uniforms } from '../core/shared';

export interface Burst {
  count: number;
  /** Metres per second outwards and upwards, and how unevenly. */
  out: number;
  up: number;
  /** Radius of the place it starts from. */
  wide?: number;
  size?: number;
  /** 0 is water, 1 is light, 2 is sand. */
  glow?: number;
  life?: number;
  /** How much it falls: 1 for water, less for sparks. */
  weight?: number;
  /** A common direction, added to every drop. */
  along?: [number, number, number];
}

/** Drops of water and sparks of light, thrown once and then left to gravity. */
export class Spray {
  points: Points<BufferGeometry, ShaderMaterial>;
  private next = 0;
  private from: BufferAttribute;
  private way: BufferAttribute;
  private info: BufferAttribute;
  private till = -1;

  constructor(private max: number) {
    const g = new BufferGeometry();
    const attribute = (n: number) => new BufferAttribute(new Float32Array(max * n), n).setUsage(DynamicDrawUsage);
    this.from = attribute(4);
    this.way = attribute(4);
    this.info = attribute(3);
    (this.from.array as Float32Array).fill(-1e3);
    g.setAttribute('position', this.from);
    g.setAttribute('aWay', this.way);
    g.setAttribute('aInfo', this.info);
    this.points = new Points(g, new ShaderMaterial({
      glslVersion: GLSL3, transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: uniforms({}),
      vertexShader: /* glsl */ `${SAFE}
        precision highp float;
        uniform float uTime; uniform vec2 uResolution;
        in vec4 aWay; /* velocity, birth */
        in vec3 aInfo; /* size, life, light + weight */
        out float vA; out vec3 vWorld; out float vGlow;
        void main() {
          float t = uTime - aWay.w;
          float weight = fract(aInfo.z) * 2.0;
          vGlow = floor(aInfo.z);
          /* Air slows small things down. */
          float s = (1.0 - exp(-t * 1.1)) / 1.1;
          vWorld = position + aWay.xyz * s - vec3(0.0, 4.6 * weight * t * t, 0.0);
          vA = step(0.0, t) * step(t, aInfo.y) * (1.0 - smoothstep(0.55, 1.0, t / max(aInfo.y, 1e-4)));
          if (vWorld.y < -0.02) vA = 0.0;
          vec4 q = viewMatrix * vec4(vWorld, 1.0);
          gl_Position = vA > 0.0 && q.z < -0.1 ? projectionMatrix * q : vec4(0.0, 0.0, 2.0, 1.0);
          gl_PointSize = clamp(aInfo.x * uResolution.y * projectionMatrix[1][1] / max(-q.z, 1e-4), 1.0, 40.0);
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        in float vA; in vec3 vWorld; in float vGlow; out vec4 outColor;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          vec3 water = (atmosphere(vec3(0.0, 0.08, -1.0)) * 0.42 + lampLight(vWorld, unit(uLamp - vWorld + 1e-4)) * 0.25) * (1.0 - smoothstep(0.25, 1.0, d));
          /* Against the sun every drop is a lamp. */
          float day = smoothstep(0.3, 1.0, uDawn) * (1.0 - uEclipse.x);
          if (day > 0.0) water += vec3(2.5, 1.7, 1.1) * day * (0.16 + 1.7 * pow(sat(0.5 + 0.5 * dot(unit(vWorld - cameraPosition), uSunDir)), 9.0)) * (1.0 - smoothstep(0.25, 1.0, d));
          vec3 light = vec3(1.0, 0.62, 0.30) * ((1.0 - smoothstep(0.1, 0.42, d)) * 4.0 + pow(max(0.0, 1.0 - d), 2.5) * 0.8);
          vec3 sand = vec3(0.30, 0.215, 0.13) * (0.45 + 0.55 * day) * (1.0 - smoothstep(0.55, 1.0, d));
          outColor = vec4(develop((vGlow > 1.5 ? sand : mix(water, light, vGlow)) * vA, vWorld) * (1.0 - fogAmount(vWorld, cameraPosition)), 1.0);
        }`,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 24;
    this.points.visible = false;
  }

  burst(at: Vector3Like, b: Burst) {
    const now = shared.uTime.value;
    const life = b.life ?? 1.6;
    const n = Math.min(b.count, this.max);
    for (let k = 0; k < n; k++) {
      const i = this.next;
      this.next = (this.next + 1) % this.max;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * (b.wide ?? 0.2);
      const out = b.out * (0.35 + 0.9 * Math.random());
      const up = b.up * (0.25 + 0.95 * Math.random() ** 1.5);
      const [ax, ay, az] = b.along ?? [0, 0, 0];
      this.from.setXYZW(i, at.x + Math.sin(a) * r, at.y, at.z + Math.cos(a) * r, 1);
      this.way.setXYZW(i, Math.sin(a) * out + ax, up + ay, Math.cos(a) * out + az, now + Math.random() * 0.05);
      this.info.setXYZ(i, (b.size ?? 0.05) * (0.5 + Math.random()), life * (0.5 + 0.6 * Math.random()), (b.glow ?? 0) + Math.min(0.99, (b.weight ?? 1) * 0.5));
    }
    for (const q of [this.from, this.way, this.info]) q.needsUpdate = true;
    this.till = Math.max(this.till, now + life * 1.2);
    this.points.visible = true;
  }

  /** Costs nothing while nothing flies. */
  update() {
    if (this.points.visible && shared.uTime.value > this.till) this.points.visible = false;
  }
}
