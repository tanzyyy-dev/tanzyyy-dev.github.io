import { BufferAttribute, BufferGeometry, GLSL3, ShaderMaterial, Vector3, Vector4 } from 'three';
import { SAFE } from '../core/safe';
import { GLSL, uniforms } from '../core/shared';
import { OPEN_AIR } from './loose';

const { min } = Math;
/** Lights near the stone that the material can take in at once. */
export const FIRES = 4;

/** Stone over the sea before dawn: sky, sun, the light that goes along, and the nearest lanterns. */
export function weathered() {
  const own = uniforms({ uFires: { value: Array.from({ length: FIRES }, () => new Vector4(0, -99, 0, 0)) } });
  const material = new ShaderMaterial({
    glslVersion: GLSL3, uniforms: own,
    vertexShader: /* glsl */ `${SAFE}
      in vec2 aShade; out vec3 vWorld; out vec3 vN; out float vOpen;
      void main() {
        mat4 m = modelMatrix;
        #ifdef USE_INSTANCING
        m = m * instanceMatrix;
        #endif
        vec4 w = m * vec4(position, 1.0);
        vWorld = w.xyz; vN = mat3(m) * normal; vOpen = aShade.x;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL}
      ${OPEN_AIR}
      uniform vec4 uFires[${FIRES}];
      in vec3 vWorld; in vec3 vN; in float vOpen; out vec4 outColor;
      vec4 grain(vec3 p, vec3 n, float k) {
        vec3 w = pow(abs(n), vec3(4.0)); w /= max(w.x + w.y + w.z, 1e-4);
        return texture(uNoise, p.zy * k) * w.x + texture(uNoise, p.xz * k) * w.y + texture(uNoise, p.xy * k) * w.z;
      }
      void main() {
        vec3 N = unit(vN), V = unit(cameraPosition - vWorld);
        float close = 1.0 - smoothstep(3.0, 26.0, distance(cameraPosition, vWorld));
        vec4 wide = grain(vWorld, N, 0.09), near = grain(vWorld, N, 0.42), fine = grain(vWorld, N, 2.1);
        vec3 T = unit(abs(N.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : cross(vec3(0.0, 1.0, 0.0), N)), B = cross(N, T);
        vec2 slope = (wide.rg - 0.5) * 0.3 + (near.rg - 0.5) * 0.6 + (fine.rg - 0.5) * 0.7 * close;
        vec3 n = unit(N - T * slope.x - B * slope.y);
        vec3 albedo = vec3(0.39, 0.383, 0.370) * (1.0 + 0.6 * (wide.b - 0.5) + 0.4 * (near.b - 0.5) + 0.3 * (fine.b - 0.5) * close);
        albedo *= 1.0 - 0.45 * max(near.a, fine.a * close);
        float wet = 1.0 - smoothstep(0.05, 0.75, vWorld.y + (wide.b - 0.5) * 0.7);
        albedo *= mix(1.0, 0.36, wet);
        vec3 E = (openSky(n) + openSun(n)) * vOpen + lampLight(vWorld, n);
        for (int i = 0; i < ${FIRES}; i++) {
          vec3 l = uFires[i].xyz - vWorld; float d2 = max(dot(l, l), 1e-6);
          E += uLampColor * uFires[i].w * sat(dot(n, l) / sqrt(d2) * 0.8 + 0.2) / (1.2 + d2);
        }
        /* Where the dog will come down again. */
        vec3 p = vWorld - uPup.xyz;
        if (p.y < 0.3) E *= 1.0 - 0.72 * (1.0 - smoothstep(0.12, 0.52, length(p.xz))) * smoothstep(-3.0, 0.0, p.y) * sat(N.y);
        vec3 c = albedo * E;
        vec3 R = reflect(-V, n);
        c += atmosphere(vec3(R.x, abs(R.y), R.z)) * mix(0.05, 0.5, wet) * (0.05 + 0.95 * pow(1.0 - sat(dot(V, n)), 5.0)) * vOpen;
        outColor = vec4(develop(applyFog(c, vWorld, cameraPosition), vWorld), 1.0);
      }`,
  });
  return { material, fires: own.uFires.value };
}

/** Flat faces, put down one after another. */
export class Mason {
  pos: number[] = [];
  nor: number[] = [];
  shade: number[] = [];
  quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, sa = 1, sb = 1, sc = 1, sd = 1) {
    const n = b.clone().sub(a).cross(d.clone().sub(a)).normalize();
    for (const [p, s] of [[a, sa], [b, sb], [c, sc], [a, sa], [c, sc], [d, sd]] as [Vector3, number][]) {
      this.pos.push(p.x, p.y, p.z);
      this.nor.push(n.x, n.y, n.z);
      this.shade.push(s, 0);
    }
  }
  /** A stone given by where its corners go: a from 0 to 1 along, b from -1 to 1 across, y up. */
  stone(at: (a: number, b: number, y: number) => Vector3, top: number, low: number, bevel: [number, number], parts = 1) {
    const [ba, bb] = bevel;
    const rise = min(0.05, (top - low) * 0.3);
    for (let i = 0; i < parts; i++) {
      const [p, q] = [i / parts, (i + 1) / parts];
      const [tp, tq] = [i ? p : ba, i < parts - 1 ? q : 1 - ba];
      const b1 = 1 - bb;
      this.quad(at(tp, -b1, top), at(tp, b1, top), at(tq, b1, top), at(tq, -b1, top));
      this.quad(at(p, 1, top - rise), at(q, 1, top - rise), at(tq, b1, top), at(tp, b1, top));
      this.quad(at(q, -1, top - rise), at(p, -1, top - rise), at(tp, -b1, top), at(tq, -b1, top));
      this.quad(at(p, 1, low), at(q, 1, low), at(q, 1, top - rise), at(p, 1, top - rise), 0.35, 0.35, 0.9, 0.9);
      this.quad(at(q, -1, low), at(p, -1, low), at(p, -1, top - rise), at(q, -1, top - rise), 0.35, 0.35, 0.9, 0.9);
      this.quad(at(q, -1, low), at(q, 1, low), at(p, 1, low), at(p, -1, low), 0.3, 0.3, 0.3, 0.3);
    }
    const b1 = 1 - bb;
    this.quad(at(0, -1, top - rise), at(0, 1, top - rise), at(ba, b1, top), at(ba, -b1, top));
    this.quad(at(1, 1, top - rise), at(1, -1, top - rise), at(1 - ba, -b1, top), at(1 - ba, b1, top));
    this.quad(at(0, -1, low), at(0, 1, low), at(0, 1, top - rise), at(0, -1, top - rise), 0.3, 0.3, 0.8, 0.8);
    this.quad(at(1, 1, low), at(1, -1, low), at(1, -1, top - rise), at(1, 1, top - rise), 0.3, 0.3, 0.8, 0.8);
  }
  build() {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('aShade', new BufferAttribute(new Float32Array(this.shade), 2));
    return g;
  }
}

/** A round floor: rings of stones ([how many, out to where]), each a finger apart from the next and shifted against each other. `deep` is how far its edge goes down. */
export function paving(k: Mason, rings: [number, number][], y: number, deep = 2.6) {
  const { sin, cos, max, PI } = Math;
  const seg = 96;
  const outer = rings[rings.length - 1][1];
  const at = (r: number, q: number, up: number) => new Vector3(sin(q) * r, y + up, cos(q) * r);
  let r0 = 0.02;
  for (const [n, r1] of rings) {
    const each = seg / n;
    for (let i = 0; i < n; i++) {
      const [a, b] = [i / n, (i + 1) / n].map((v) => (v + (n % 3 ? 0 : 0.5 / n)) * PI * 2);
      const drop = n > 1 ? 0.018 * sin(i * 12.9 + n) : 0;
      const gap = n > 1 ? 0.016 : 0;
      const parts = max(1, Math.round(each));
      for (let j = 0; j < parts; j++) {
        const [p, q] = [j / parts, (j + 1) / parts].map((v) => a + gap / r1 + (b - a - (2 * gap) / r1) * v);
        const o = r1 - gap;
        k.quad(at(r0, p, drop), at(o, p, drop), at(o, q, drop), at(r0, q, drop));
        k.quad(at(o, p, -0.12), at(o, q, -0.12), at(o, q, drop), at(o, p, drop), 0.3, 0.3, 0.9, 0.9);
        if (r1 === outer) k.quad(at(o - 0.12, p, -deep), at(o - 0.12, q, -deep), at(o - 0.12, q, -0.1), at(o - 0.12, p, -0.1), 0.35, 0.35, 0.8, 0.8);
      }
    }
    r0 = r1 + 0.016;
  }
  // What lies in the joints.
  for (let i = 0; i < seg; i++) {
    const [p, q] = [i / seg, (i + 1) / seg].map((v) => v * PI * 2);
    k.quad(at(0.02, p, -0.07), at(outer - 0.1, p, -0.07), at(outer - 0.1, q, -0.07), at(0.02, q, -0.07), 0.25, 0.25, 0.25, 0.25);
  }
}
