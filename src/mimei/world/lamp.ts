import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, GLSL3, Points, ShaderMaterial, Vector3 } from 'three';
import { SAFE } from '../core/safe';
import { GLSL, shared, uniforms } from '../core/shared';

const glow = /* glsl */ `
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float core = 1.0 - smoothstep(0.05, 0.17, d);
  float halo = pow(max(0.0, 1.0 - d), 3.2);`;

/**
 * The companion light. It rests by the shoulder and flies to whatever the
 * visitor points at; it is hand, brush and voice in one.
 */
export class Lamp {
  points: Points<BufferGeometry, ShaderMaterial>;
  pos = new Vector3(0, 2, 0);
  private vel = new Vector3();
  /** Where a work wants the light; null lets it go back to the shoulder. */
  target: Vector3 | null = null;
  /** 0..1, how strongly it is pressing on something. */
  press = 0;
  power = 1;
  /** Seen from close by it would be a second sun. */
  size = 1;
  color = new Color(1, 1, 1);
  own = uniforms({ uSize: { value: 1 } });
  private at = new Vector3();

  constructor() {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(3), 3));
    this.points = new Points(g, new ShaderMaterial({
      glslVersion: GLSL3, transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: this.own,
      vertexShader: /* glsl */ `${SAFE}
        uniform vec3 uLamp; uniform vec2 uResolution; uniform float uSize;
        out vec3 vWorld;
        void main() {
          vWorld = uLamp;
          vec4 p = viewMatrix * vec4(uLamp, 1.0);
          p.z += 0.12;
          gl_Position = projectionMatrix * p;
          gl_PointSize = clamp(uSize * 0.62 * uResolution.y * projectionMatrix[1][1] / max(gl_Position.w, 1e-4) * 0.5, 6.0, uResolution.y * 0.5);
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        in vec3 vWorld; out vec4 outColor;
        void main() {
          ${glow}
          float beat = 0.96 + 0.04 * sin(uTime * 7.0) * sin(uTime * 4.3);
          vec3 c = uLampColor * (core * 5.5 + halo * 0.55) * beat * min(1.6, 0.5 + 0.5 * uLampPower);
          outColor = vec4(develop(c, vWorld), 1.0);
        }`,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 30;
  }

  jump(p: Vector3) {
    this.pos.copy(p);
    this.vel.set(0, 0, 0);
  }

  update(dt: number, time: number, perch: Vector3) {
    this.at.copy(this.target ?? perch);
    if (!this.target) {
      this.at.y += Math.sin(time * 1.7) * 0.035;
      this.at.x += Math.sin(time * 1.1 + 2) * 0.03;
    }
    // Critically damped spring: quick on the hand, lazy on the shoulder.
    const w = this.target ? 19 : 6.5;
    const n = Math.max(1, Math.ceil(dt / 0.012));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      this.vel.x += ((this.at.x - this.pos.x) * w * w - 2 * w * this.vel.x) * h;
      this.vel.y += ((this.at.y - this.pos.y) * w * w - 2 * w * this.vel.y) * h;
      this.vel.z += ((this.at.z - this.pos.z) * w * w - 2 * w * this.vel.z) * h;
      this.pos.addScaledVector(this.vel, h);
    }
    shared.uLamp.value.copy(this.pos);
    shared.uLampColor.value.copy(this.color);
    shared.uLampPower.value = this.power * (1 + this.press * 0.8);
    this.own.uSize.value = this.size * (1 + this.press * 0.35);
  }
}

/** Flames of the stone lanterns; each region is lit by the light that is baked for it. */
export function createFlames(lanterns: number[][]) {
  const n = lanterns.length;
  const pos = new Float32Array(n * 3);
  const info = new Float32Array(n * 2);
  lanterns.forEach(([x, y, z, region], i) => {
    pos.set([x, y, z], i * 3);
    info.set([region, i * 1.7], i * 2);
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('aInfo', new BufferAttribute(info, 2));
  const points = new Points(g, new ShaderMaterial({
    glslVersion: GLSL3, transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: uniforms({}),
    vertexShader: /* glsl */ `${SAFE}
      uniform vec3 uLocal[16]; uniform vec4 uGate; uniform vec2 uResolution; uniform float uTime;
      in vec2 aInfo;
      out vec3 vWorld; out vec3 vGlow;
      void main() {
        vWorld = position;
        int region = clamp(int(aInfo.x + 0.5), 0, 15);
        vec3 l = uLocal[region];
        if (region == 0) l *= position.z > 85.0 ? uGate.x : position.z > 68.0 ? uGate.y : position.z > 51.0 ? uGate.z : uGate.w;
        vGlow = l * (0.92 + 0.08 * sin(uTime * 5.0 + aInfo.y) * sin(uTime * 3.1 + aInfo.y * 2.0));
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
        gl_PointSize = max(2.0, 0.95 * uResolution.y * projectionMatrix[1][1] / max(gl_Position.w, 1e-4) * 0.5);
        if (dot(l, l) < 1e-5) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL}
      in vec3 vWorld; in vec3 vGlow; out vec4 outColor;
      void main() {
        ${glow}
        vec3 c = vGlow * (core * 5.0 + halo * 0.7);
        c *= 1.0 - fogAmount(vWorld, cameraPosition);
        outColor = vec4(develop(c, vWorld), 1.0);
      }`,
  }));
  points.frustumCulled = false;
  points.renderOrder = 29;
  return points;
}
