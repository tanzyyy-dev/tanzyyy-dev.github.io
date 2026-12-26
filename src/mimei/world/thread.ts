import { AdditiveBlending, BufferAttribute, Color, DynamicDrawUsage, GLSL3, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, ShaderMaterial, Vector4 } from 'three';
import { SAFE } from '../core/safe';
import { GLSL, uniforms } from '../core/shared';

/** Segments of a path: x, y, z, time at both ends. Shared by every drawing of it. */
export class Strand {
  geometry = new InstancedBufferGeometry();
  private data: InstancedInterleavedBuffer;
  count = 0;

  constructor(private max: number) {
    const g = this.geometry;
    g.setAttribute('position', new BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.data = new InstancedInterleavedBuffer(new Float32Array(max * 8), 8, 1).setUsage(DynamicDrawUsage);
    g.setAttribute('aA', new InterleavedBufferAttribute(this.data, 4, 0));
    g.setAttribute('aB', new InterleavedBufferAttribute(this.data, 4, 4));
    g.instanceCount = 0;
  }
  clear() {
    this.count = 0;
    this.geometry.instanceCount = 0;
  }
  /** Append one segment; the same point twice makes a dot. */
  add(a: ArrayLike<number>, b: ArrayLike<number>) {
    if (this.count >= this.max) return;
    this.put(this.count++, a, b);
    this.geometry.instanceCount = this.count;
  }
  put(i: number, a: ArrayLike<number>, b: ArrayLike<number>) {
    this.data.array.set(a, i * 8);
    this.data.array.set(b, i * 8 + 4);
    this.data.addUpdateRange(i * 8, 8);
    this.data.needsUpdate = true;
  }
}

/** A line of light drawn along a strand, as thick as it needs to be to be seen. */
export function thread(strand: Strand) {
  const own = uniforms({
    /** Horizontal scale, vertical scale, height per second, base height. */
    uFit: { value: new Vector4(1, 1, 0, 0) },
    uWidth: { value: 0.01 },
    uLeast: { value: 1 },
    /** The line is lit up to this moment. */
    uHead: { value: 1e9 },
    uGlow: { value: 1 },
    /** Pulses that run along the line in the direction of time. */
    uStream: { value: 0 },
    uInk: { value: new Color(1, 0.4, 0.2) },
  });
  const mesh = new Mesh(strand.geometry, new ShaderMaterial({
    glslVersion: GLSL3, transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: own,
    vertexShader: /* glsl */ `${SAFE}
      in vec4 aA, aB;
      uniform vec4 uFit; uniform float uWidth, uLeast; uniform vec2 uResolution;
      out vec3 vQ; out vec3 vWorld; out float vWhen; out float vThin;
      vec3 fit(vec4 q) { return vec3(q.x * uFit.x, q.y * uFit.y + q.w * uFit.z + uFit.w, q.z * uFit.x); }
      void main() {
        vec4 wa = modelMatrix * vec4(fit(aA), 1.0), wb = modelMatrix * vec4(fit(aB), 1.0);
        vec4 a = viewMatrix * wa, b = viewMatrix * wb;
        /* What lies behind the eye is cut off; pushed in front of it, a far segment would fill the picture. */
        float cut = -0.1, from = 0.0, to = 1.0;
        if (max(a.z, b.z) > cut) {
          float apart = max(abs(b.z - a.z), 1e-6), at = (cut - a.z) / apart * (b.z < a.z ? -1.0 : 1.0);
          if (a.z > cut) from = b.z > cut ? 2.0 : at;
          else to = at;
        }
        float t = mix(from, to, position.x);
        vec4 a0 = a;
        a = mix(a0, b, from); b = mix(a0, b, to);
        vec2 d = b.xy / max(-b.z, 1e-4) - a.xy / max(-a.z, 1e-4);
        float l = length(d);
        d = l > 1e-6 ? d / l : vec2(1.0, 0.0);
        vec4 p = mix(a, b, position.x);
        float pixel = -p.z * 2.0 / max(uResolution.y * projectionMatrix[1][1], 1.0);
        float w = max(max(uWidth, uLeast * pixel), 1e-6);
        vThin = min(1.0, uWidth / w * 1.6 + 0.25);
        float run = l * -p.z / w;
        p.xy += (d * (position.x * 2.0 - 1.0) + vec2(-d.y, d.x) * position.y) * w;
        vQ = vec3(position.x > 0.5 ? run + 1.0 : -1.0, position.y, run);
        vWorld = mix(wa, wb, t).xyz;
        vWhen = mix(aA.w, aB.w, t);
        gl_Position = from > 1.0 ? vec4(0.0, 0.0, 2.0, 1.0) : projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL}
      uniform float uHead, uGlow, uStream; uniform vec3 uInk;
      in vec3 vQ; in vec3 vWorld; in float vWhen, vThin; out vec4 outColor;
      void main() {
        float d = length(vec2(max(max(-vQ.x, vQ.x - vQ.z), 0.0), vQ.y));
        if (d > 1.0) discard;
        float lit = 1.0 - smoothstep(-0.6, 0.0, vWhen - uHead);
        float front = exp(-abs(uHead - vWhen) * 0.35) * step(vWhen, uHead);
        float g = (1.0 - smoothstep(0.12, 0.55, d)) * 1.4 + sq(1.0 - d) * 0.6;
        g *= 1.0 + uStream * 2.6 * pow(clamp(0.5 + 0.5 * cos(vWhen * 1.25 - uTime * 4.2), 0.0, 1.0), 9.0);
        vec3 c = mix(uInk, vec3(1.0, 0.92, 0.84), front * 0.7) * g * lit * uGlow * vThin * (1.0 + front * 2.0);
        outColor = vec4(develop(c, vWorld) * (1.0 - fogAmount(vWorld, cameraPosition)), 1.0);
      }`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  return { mesh, uniforms: own };
}
export type Thread = ReturnType<typeof thread>;
