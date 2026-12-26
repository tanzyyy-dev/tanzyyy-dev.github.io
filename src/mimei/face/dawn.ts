import {
  BufferAttribute,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  NearestFilter,
  RGBAFormat,
  Vector3,
  WebGLRenderTarget,
  type Group,
  type WebGLRenderer,
} from 'three';
import { SAFE } from '../core/safe';
import { GLSL, shared } from '../core/shared';
import { depthMaterial, SHADE, SmallShade } from './shade';
import { around, lend, Mirror, Pass, type Shade } from './light';
import { FACE, mood } from './head';
import { gather, HAIR_VERTEX } from './hair';

/** Numbers of the morning on the face. uVeil: millimetres above the eyes down to which the sun has come. */
export const morning = {
  uVeil: { value: -999 },
  uGround: { value: new Vector3() },
  uAir: { value: 0.5 },
  uHooded: { value: 1 },
  uHeadO: { value: new Vector3() },
};
export const shadow = new SmallShade(2048, 0.62);
/** The museum's sun with the shadow of hood and hair, the night that leaves the hood from above, haze and print. */
export const DAWN: Shade = {
  uniforms: { ...shared, ...shadow.uniforms, ...morning } as never,
  glsl: /* glsl */ `
    ${GLSL} ${SHADE}
    uniform float uVeil; uniform vec3 uHeadO;
    float veilAt(vec3 w) {
      vec3 p = uToHead * (w - uHeadO) * 1000.0; float e = 9.0 * (texture(uNoise, p.xy / 130.0).b - 0.5) + 0.10 * abs(p.x);
      float k = smoothstep(-17.0, 17.0, p.y + e - uVeil); return mix(0.03, 1.0, k * k);
    }
    vec3 sunAt(vec3 w, vec3 n) { return uSunE * shadeAt(w, n, hash12(gl_FragCoord.xy) * 6.2832, 0.0042); }
    vec3 sunFast(vec3 w, vec3 n) {
      vec3 q = (uShadeM * vec4(w + n * 0.0012, 1.0)).xyz; if (any(greaterThan(abs(q - 0.5), vec3(0.5)))) return uSunE; q.z -= 0.0011;
      float a = hash12(gl_FragCoord.xy) * 6.2832, s = 0.0; mat2 r = mat2(cos(a), sin(a), -sin(a), cos(a));
      for (int i = 0; i < 4; i++) s += shadeTap(q, r * DISC[i * 4 + 3] * 0.0022 / max(uShadeSpan, 1e-3)); return uSunE * s * 0.25;
    }
    /* for the wet white of the eye: sixteen looks at the same places everywhere, no grain */
    vec3 sunFine(vec3 w, vec3 n) {
      vec3 q = (uShadeM * vec4(w + n * 0.0012, 1.0)).xyz; if (any(greaterThan(abs(q - 0.5), vec3(0.5)))) return uSunE; q.z -= 0.0011; float s = 0.0;
      for (int i = 0; i < 16; i++) s += shadeTap(q, DISC[i] * 0.0022 / max(uShadeSpan, 1e-3)); return uSunE * s * 0.0625;
    }
    vec3 finish(vec3 c, vec3 w) { return develop(applyFog(c, w, cameraPosition), w); }
  `,
};
const AROUND = /* glsl */ `
  ${GLSL} uniform mat3 uToHead; uniform vec3 uGround; uniform float uAir; uniform float uHooded;
  vec3 radiance(vec3 h) {
    vec3 d = h * uToHead;
    vec3 c = mix(uGround * (0.35 + 0.65 * (1.0 - smoothstep(-0.5, 0.0, d.y))), atmosphere(unit(vec3(d.x, max(d.y, 0.0) + 0.02, d.z))), smoothstep(-0.10, 0.06, d.y));
    /* seen out of the hood: only what lies before it; around it the red lining glows a little */
    float open = mix(1.0, smoothstep(-0.10, 0.40, h.z - 0.42 * max(h.y, 0.0)), uHooded);
    return mix(vec3(0.090, 0.0125, 0.0100) * dot(uGround, vec3(1.4)), c, open) * uAir;
  }
`;
/** What the face sees of the morning, as a mirror image and as nine numbers. */
export class Morning {
  mirror: Mirror;
  private small = lend(
    new WebGLRenderTarget(32, 32, {
      type: HalfFloatType,
      format: RGBAFormat,
      depthBuffer: false,
      minFilter: NearestFilter,
      magFilter: NearestFilter,
    }),
  );
  private pass: Pass;
  private read = new Float32Array(32 * 32 * 4);
  private dirs: number[][] = [];
  constructor() {
    const u = { ...shared, ...morning, uToHead: around.uToHead } as never;
    this.mirror = new Mirror(AROUND, u);
    this.pass = new Pass(
      /* glsl */ `${SAFE}
        ${AROUND} out vec4 o;
        vec3 un(vec2 p) {
          p = p * 2.0 - 1.0; vec3 d = vec3(p, 1.0 - abs(p.x) - abs(p.y));
          if (d.z < 0.0) d.xy = (1.0 - abs(d.yx)) * vec2(d.x >= 0.0 ? 1.0 : -1.0, d.y >= 0.0 ? 1.0 : -1.0); return unit(d);
        }
        void main() {
          vec3 s = vec3(0.0); for (int i = 0; i < 9; i++) s += radiance(un(vQ + (vec2(i % 3, i / 3) - 1.0) / 96.0)); o = vec4(s / 9.0, 1.0);
        }
      `,
      u,
    );
    let sum = 0;
    for (let j = 0; j < 32; j++)
      for (let i = 0; i < 32; i++) {
        const x = ((i + 0.5) / 32) * 2 - 1,
          y = ((j + 0.5) / 32) * 2 - 1,
          z = 1 - Math.abs(x) - Math.abs(y);
        let a = x,
          b = y;
        if (z < 0) {
          a = (1 - Math.abs(y)) * (x >= 0 ? 1 : -1);
          b = (1 - Math.abs(x)) * (y >= 0 ? 1 : -1);
        }
        const l = Math.hypot(a, b, z),
          w = 1 / l ** 3;
        sum += w;
        this.dirs.push([a / l, b / l, z / l, w]);
      }
    for (const d of this.dirs) d[3] *= (4 * Math.PI) / sum;
  }
  update(gl: WebGLRenderer, hairToo = true) {
    this.mirror.render(gl);
    const keep = gl.getRenderTarget();
    this.pass.render(gl, this.small);
    const c = gl.getContext() as WebGL2RenderingContext;
    c.readPixels(0, 0, 32, 32, c.RGBA, c.FLOAT, this.read);
    gl.setRenderTarget(keep);
    const sky = around.uSky.value;
    for (const s of sky) s.set(0, 0, 0);
    const lobes: number[][] = [],
      m = around.uToHead.value.elements;
    let mean = [0, 0, 0];
    this.dirs.forEach(([x, y, z, w], k) => {
      const r = this.read[k * 4] * w,
        g = this.read[k * 4 + 1] * w,
        b = this.read[k * 4 + 2] * w;
      const Y = [
        0.282095,
        0.488603 * y,
        0.488603 * z,
        0.488603 * x,
        1.092548 * x * y,
        1.092548 * y * z,
        0.315392 * (3 * z * z - 1),
        1.092548 * x * z,
        0.546274 * (x * x - y * y),
      ];
      for (let i = 0; i < 9; i++) {
        sky[i].x += r * Y[i];
        sky[i].y += g * Y[i];
        sky[i].z += b * Y[i];
      }
      mean = [mean[0] + r, mean[1] + g, mean[2] + b];
      if (hairToo) {
        const l = ((0.3 * r + 0.6 * g + 0.1 * b) * 22) / (2 * Math.PI);
        /* back to the world */ lobes.push([m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z, l]);
      }
    });
    if (hairToo) {
      const l = 0.3 * mean[0] + 0.6 * mean[1] + 0.1 * mean[2] || 1;
      gather(lobes, [mean[0] / l, mean[1] / l, mean[2] / l]);
    }
  }
}
/** Skin and hair as the sun sees them. */
export function casts(inner: Group, skin: Mesh, hair: { uniforms: Record<string, { value: unknown }>; count: number }, share = 1) {
  shadow.add(
    skin,
    depthMaterial(
      `${SAFE}${FACE} void main() { vec3 p, n; face(p, n); gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0); }`,
      mood as never,
      2,
    ),
  );
  const S = 12,
    many = Math.floor(hair.count * share),
    v: number[] = [],
    idx: number[] = [];
  for (let j = 0; j <= S; j++) {
    v.push(-1, j / S, 0, 1, j / S, 0);
    if (j < S) {
      const q = j * 2;
      idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
    }
  }
  const g = new InstancedBufferGeometry();
  g.setIndex(idx);
  g.setAttribute('position', new BufferAttribute(new Float32Array(v), 3));
  g.setAttribute('aLock', new InstancedBufferAttribute(new Uint8Array(many * 4), 4, true));
  g.instanceCount = many;
  const m = depthMaterial(
    /* glsl */ `${SAFE}
      ${HAIR_VERTEX} uniform vec3 uSunDir;
      void main() {
        vec3 p, d; strand(gl_InstanceID, position.y, p, d); vec4 w = modelMatrix * vec4(p, 1.0); vec3 T = unit(mat3(modelMatrix) * d);
        w.xyz += unit(cross(T, uSunDir) + 1e-6) * position.x * ${(0.00022 / Math.sqrt(share)).toFixed(6)};
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    { ...hair.uniforms, ...shared } as never,
    2,
  );
  const mesh = new Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.layers.set(3);
  shadow.camera.layers.enableAll();
  inner.add(mesh);
  shadow.add(mesh, m);
  return mesh;
}
