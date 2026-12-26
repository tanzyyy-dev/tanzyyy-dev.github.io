import { BufferAttribute, BufferGeometry, CustomBlending, DynamicDrawUsage, GLSL3, OneFactor, OneMinusSrcAlphaFactor, Points, ShaderMaterial, type Vector3Like } from 'three';
import { SAFE } from '../core/safe';
import { GLSL, uniforms } from '../core/shared';

/** What a glow is: fire between the stones, the swallowed sun, a knot at rest, a knot that can be undone, the visitor's own light, an open eye on the islet, a star of the dream. */
export const GLOW = { ember: 0, sun: 1, knot: 2, bare: 3, light: 4, eye: 5, star: 6 } as const;

/** Every light of the beast and of the one who faces it, gathered anew each frame and drawn at once. */
export class Glow {
  points: Points<BufferGeometry, ShaderMaterial>;
  private at: BufferAttribute;
  private info: BufferAttribute;
  private n = 0;

  /** `through` lights are seen through stone. */
  constructor(private max = 260, through = false) {
    const g = new BufferGeometry();
    this.at = new BufferAttribute(new Float32Array(max * 3), 3).setUsage(DynamicDrawUsage);
    this.info = new BufferAttribute(new Float32Array(max * 4), 4).setUsage(DynamicDrawUsage);
    g.setAttribute('position', this.at);
    g.setAttribute('aInfo', this.info);
    this.points = new Points(g, new ShaderMaterial({
      glslVersion: GLSL3, transparent: true, depthWrite: false, depthTest: !through, uniforms: uniforms({}),
      // Light is added to what lies behind it, except where alpha says that it covers.
      blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */ `${SAFE}
        uniform vec2 uResolution;
        in vec4 aInfo; /* size in metres, power, kind, phase */
        out vec4 vInfo; out vec3 vWorld;
        void main() {
          vInfo = aInfo; vWorld = position;
          vec4 p = viewMatrix * vec4(position, 1.0);
          /* Towards the eye a little, so that a light is not cut by the stone it sits on. */
          p.xyz *= 1.0 - min(0.35, aInfo.x * (aInfo.z > 1.5 && aInfo.z < 4.5 ? 0.42 : 0.10) / max(0.1, -p.z));
          gl_Position = projectionMatrix * p;
          gl_PointSize = clamp(aInfo.x * uResolution.y * projectionMatrix[1][1] / max(gl_Position.w, 1e-4) * 0.5, 2.0, uResolution.y * 0.7);
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        in vec4 vInfo; in vec3 vWorld; out vec4 outColor;
        const vec3 FIRE = vec3(1.0, 0.40, 0.11);
        void main() {
          vec2 q = gl_PointCoord * 2.0 - 1.0;
          float d = length(q);
          vec4 grain = texture(uNoise, q * 0.32 + vec2(uTime * 0.013, uTime * 0.007));
          float a = angle(q.y, q.x), ray = texture(uNoise, vec2(a * 0.32 + vInfo.w, d * 0.10 - uTime * 0.02)).b;
          if (d > 1.0) discard;
          float halo = pow(1.0 - d, 2.6);
          int kind = int(vInfo.z + 0.5);
          float beat = 0.88 + 0.12 * sin(uTime * 6.3 + vInfo.w * 5.0) * sin(uTime * 3.9 + vInfo.w * 3.0);
          vec3 c = vec3(0.0);
          float cover = 0.0;
          if (kind == 6) {
            float cross4 = pow(sat(1.0 - abs(q.x) * abs(q.y) * 60.0), 3.0) * pow(1.0 - d, 3.0);
            c = vec3(0.72, 0.86, 1.10) * ((1.0 - smoothstep(0.02, 0.17, d)) * 3.2 + halo * 0.45 + cross4 * 0.35) * (0.9 + 0.1 * sin(uTime * 5.0 + vInfo.w * 3.0));
          }
          else if (kind == 0 || kind == 5) {
            c = FIRE * (halo * 0.75 + (1.0 - smoothstep(0.0, 0.16, d)) * 1.6) * beat;
            /* Against a bright sky in the distance, light alone cannot be seen: there it is painted. */
            if (kind == 5) {
              cover = (1.0 - smoothstep(0.30, 0.54, d)) * smoothstep(14.0, 36.0, distance(vWorld, cameraPosition)) * smoothstep(0.35, 1.0, uDawn);
              c = mix(c, vec3(1.0, 0.13, 0.02) * 0.9 * min(1.0, vInfo.y) / max(vInfo.y, 1e-4), cover);
            }
          }
          else if (kind == 1) {
            float r = 0.36;
            float disc = 1.0 - smoothstep(r - 0.02, r + 0.02, d);
            c = mix(vec3(1.0, 0.33, 0.06), vec3(1.0, 0.74, 0.36), 1.0 - smoothstep(0.0, r, d)) * disc * (1.6 + 3.2 * grain.b);
            float rays = 0.7 + 0.6 * ray;
            c += FIRE * pow(sat(1.0 - (d - r * 0.8) / (1.0 - r * 0.8)), 3.0) * 1.1 * rays * (1.0 - disc);
          } else if (kind == 2) {
            c = FIRE * ((1.0 - smoothstep(0.0, 0.05, abs(d - 0.40))) * 0.30 + halo * 0.26 + (1.0 - smoothstep(0.05, 0.13, d)) * 0.7) * beat;
          } else if (kind == 3) {
            /* A knot: threads of light wound around each other. */
            float w = a + uTime * 1.6;
            float strands = pow(clamp(0.5 + 0.5 * sin(w * 3.0 + d * 13.0), 0.0, 1.0), 5.0) + pow(clamp(0.5 + 0.5 * sin(-w * 3.0 + d * 11.0 + uTime * 2.0), 0.0, 1.0), 5.0);
            float ball = 1.0 - smoothstep(0.10, 0.42, d);
            c = mix(FIRE, vec3(1.0, 0.86, 0.62), ball) * (ball * (1.5 + 2.6 * strands) + halo * 1.1);
            c += vec3(1.0, 0.80, 0.50) * (1.0 - smoothstep(0.0, 0.035, abs(d - 0.60 - 0.06 * sin(uTime * 7.0)))) * 1.5 * step(0.35, fract(w * 0.4775 + uTime * 0.1));
          } else {
            c = uLampColor * ((1.0 - smoothstep(0.06, 0.22, d)) * 4.5 + halo * 0.7);
            c = develop(c, vWorld);
          }
          outColor = vec4(c * vInfo.y * (1.0 - fogAmount(vWorld, cameraPosition) * (1.0 - 0.75 * cover)), cover);
        }`,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 26;
  }

  begin() {
    this.n = 0;
  }
  add(p: Vector3Like, size: number, power: number, kind: number, phase = 0) {
    if (this.n >= this.max || power < 0.004 || size <= 0) return;
    this.at.setXYZ(this.n, p.x, p.y, p.z);
    this.info.setXYZW(this.n, size, power, kind, phase);
    this.n++;
  }
  end() {
    this.points.geometry.setDrawRange(0, this.n);
    this.at.needsUpdate = this.info.needsUpdate = true;
  }
}
