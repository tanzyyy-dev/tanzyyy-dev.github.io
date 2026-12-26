import { AdditiveBlending, BufferAttribute, BufferGeometry, GLSL3, Points, Matrix4, ShaderMaterial, Vector4, type Texture } from 'three';
import { GLSL, uniforms } from '../core/shared';
import { mulberry } from './kit';

/**
 * Motes that fill the air around the camera. While time stands still they hang
 * exactly where they are, and the visitor walks through them.
 */
export function createDust(count: number) {
  const rnd = mulberry(311);
  const pos = new Float32Array(count * 3);
  const info = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    pos.set([rnd(), rnd(), rnd()], i * 3);
    info.set([rnd() ** 3, rnd()], i * 2);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('aInfo', new BufferAttribute(info, 2));
  const own = uniforms({
    /** Brightness of the ambient light in the room the visitor is in. */
    uAmbient: { value: 1 },
    /** Upright shaft of light: x, z, radius, power. */
    uBeam: { value: new Vector4(0, 0, 1, 0) },
    uAmount: { value: 1 },
    /** Light drawn on the floor of work 2, which the motes above it catch. */
    uSpectrum: { value: null as Texture | null },
    uSpectrumPower: { value: 0 },
    uRoom: { value: new Matrix4() },
  });
  const points = new Points(g, new ShaderMaterial({
    glslVersion: GLSL3, transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: own,
    vertexShader: /* glsl */ `
      ${GLSL}
      uniform float uAmbient; uniform vec4 uBeam; uniform float uAmount;
      uniform sampler2D uSpectrum; uniform float uSpectrumPower; uniform mat4 uRoom;
      in vec2 aInfo;
      out vec3 vWorld; out float vA; out vec3 vTint;
      const vec3 cell = vec3(22.0, 9.0, 22.0);
      void main() {
        float t = uFlowTime;
        vec3 p = position * cell;
        p += vec3(sin(t * 0.11 + aInfo.y * 40.0), 0.0, cos(t * 0.09 + aInfo.y * 70.0)) * 0.7;
        p += vec3(0.16, -0.025, 0.07) * t * (0.4 + uFlow) + vec3(0.0, sin(t * 0.21 + aInfo.y * 90.0) * 0.3, 0.0);
        vec3 o = cameraPosition - vec3(cell.x * 0.5, 3.4, cell.z * 0.5);
        p = mod(p - o, cell) + o;
        /* They give way to the figure, and stay parted a little behind it. */
        vec3 f = p - (uFigure + vec3(0.0, 0.85, 0.0));
        f.y *= 0.42;
        float d = length(f);
        p += unit(f * vec3(1.0, 0.3, 1.0) + 1e-4) * 0.42 * (1.0 - smoothstep(0.15, 1.0, d));
        vWorld = p;
        vec3 l = uLamp - p;
        float near = uLampPower / (0.10 + dot(l, l) * 3.2);
        float shaft = uBeam.w * (1.0 - smoothstep(0.75, 1.0, length(p.xz - uBeam.xy) / max(uBeam.z, 0.01))) * step(p.y, 16.0);
        vec4 q = viewMatrix * vec4(p, 1.0);
        float dist = -q.z;
        float away = (1.0 - smoothstep(7.0, 11.0, distance(p.xz, cameraPosition.xz))) * smoothstep(0.35, 1.3, dist) * smoothstep(0.05, 0.4, p.y);
        vA = (0.10 * uAmbient * (0.6 + 1.4 * uDawn) + near * 0.42 + shaft * 0.5) * away * (0.35 + aInfo.x) * uAmount;
        vTint = mix(vec3(0.85, 0.92, 1.0), uLampColor, 0.35);
        if (uSpectrumPower > 0.0) {
          vec3 r = (uRoom * vec4(p, 1.0)).xyz;
          if (max(abs(r.x) - 9.4, abs(r.z) - 10.4) < 0.0) {
            vec3 c = textureLod(uSpectrum, r.xz / 22.0 + 0.5, 0.0).rgb * uSpectrumPower;
            float l = dot(c, vec3(0.3, 0.5, 0.2));
            vTint = mix(vTint, c / (max(l, 0.0) + 1e-3), sat(l * 4.0));
            vA += min(l, 3.0) * 0.32 * away * (0.4 + aInfo.x);
          }
        }
        gl_Position = projectionMatrix * q;
        float size = (0.007 + 0.013 * aInfo.x) * uResolution.y * projectionMatrix[1][1] / max(dist, 0.1);
        vA *= min(1.0, size * size);
        gl_PointSize = clamp(size, 1.0, 9.0);
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL}
      in vec3 vWorld; in float vA; in vec3 vTint; out vec4 outColor;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = vA * (1.0 - smoothstep(0.25, 1.0, d));
        outColor = vec4(develop(vTint * a, vWorld), 1.0);
      }`,
  }));
  points.frustumCulled = false;
  points.renderOrder = 28;
  return { points, uniforms: own };
}
