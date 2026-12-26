import {
  BufferAttribute,
  BufferGeometry,
  GLSL3,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  RepeatWrapping,
  ShaderMaterial,
  UnsignedByteType,
  Vector3,
  WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';
import { Pass } from '../core/engine';
import { SAFE } from '../core/safe';
import { GLSL, shared, uniforms } from '../core/shared';
import { depthMaterial, SHADE, type SmallShade } from './shade';
import type { Pack } from './packed';

/** Light on the cloth of the hood: sun, lit ground, how much sky gets in, the veil of night. */
export const glow = {
  uSunE: { value: new Vector3(2.5, 1.62, 1.02) },
  uGround: { value: new Vector3(0.42, 0.29, 0.2) },
  uAir: { value: 1 },
  uLamped: { value: 1 },
  uVeil: { value: -999 },
};
export const SKINLIGHT = /* glsl */ `
  uniform vec3 uSunE; uniform vec3 uGround; uniform float uAir; uniform float uLamped; uniform float uVeil;
  float ggx(float nh, float a) { float a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.0; return a2 / max(PI * d * d, 1e-9); }
  /* The sun has come down to uVeil (millimetres above the eyes); below it is still night inside the hood. x: how much is seen, y: the red line of first light. */
  vec2 unveiled(vec3 p) {
    float e = 9.0 * (texture(uNoise, p.xy / 130.0).b - 0.5) + 0.10 * abs(p.x); float k = smoothstep(-17.0, 17.0, p.y + e - uVeil);
    return vec2(k * k, 4.0 * k * (1.0 - k));
  }
  float vis(float nl, float nv, float a) { float k = a * 0.5; return 0.25 / max((nl * (1.0 - k) + k) * (nv * (1.0 - k) + k), 1e-6); }
  /* what stands around: sky above, the lit sand below */
  vec3 around(vec3 d) {
    vec3 up = atmosphere(unit(vec3(d.x, max(d.y, 0.0) + 0.02, d.z))); return mix(uGround, up, smoothstep(-0.10, 0.06, d.y)) * uAir;
  }
  /* the same sky as an even light: what a surface sees is half of it, so nothing in it is sharp */
  vec3 ambient(vec3 n) {
    float south = clamp(0.5 + 0.5 * dot(unit(n.xz + 1e-5), unit(uSunDir.xz)) * sqrt(max(0.0, 1.0 - n.y * n.y)), 0.0, 1.0);
    float k = smoothstep(0.0, 1.0, uDawn);
    vec3 low = mix(mix(vec3(0.070, 0.085, 0.122), vec3(0.47, 0.50, 0.55), pow(1.0 - south, 3.0)), mix(vec3(0.42, 0.41, 0.52), vec3(1.42, 0.98, 0.76),
      south * south * (1.6 - 0.6 * south)), k);
    vec3 high = mix(vec3(0.016, 0.023, 0.050), vec3(0.17, 0.24, 0.40), k);
    return (high * (0.5 + 0.5 * n.y) * 1.2 + low * 1.25 * (1.0 - 0.45 * abs(n.y)) + uGround * k * (0.55 - 0.45 * n.y)) * uAir;
  }
`;
/** Eight by eight threads of a twill, milled a little: rg slope, b height, a how loose the fibre is. */
export function weaveTexture(gl: WebGLRenderer, size = 512) {
  const t = new WebGLRenderTarget(size, size, {
    type: UnsignedByteType,
    wrapS: RepeatWrapping,
    wrapT: RepeatWrapping,
    minFilter: LinearMipmapLinearFilter,
    magFilter: LinearFilter,
    generateMipmaps: true,
    depthBuffer: false,
    anisotropy: 8,
  });
  new Pass(
    /* glsl */ `
      ${GLSL}
      in vec2 vUv; out vec4 o; const float N = 8.0; float wrapNoise(vec2 u, float f) { return texture(uNoise, u * f).b; }
      float thread(float across, float along, float id, float up) {
        float x = across * 2.0 - 1.0; float round_ = sqrt(max(0.0, 1.0 - x * x * 0.92)); float bow = 0.5 + 0.5 * cos((along) * PI);
        float twist = 0.5 + 0.5 * sin((across * 2.4 + along * 2.0 + id) * 6.2832); return up * (round_ * (0.62 + 0.38 * bow) + twist * 0.10 * round_);
      }
      float height(vec2 u) {
        vec2 p = u * N; p += (vec2(texture(uNoise, u * 2.0).b, texture(uNoise, u * 2.0 + 0.37).b) - 0.5) * 0.55; vec2 i = floor(p), f = p - i;
        float k = mod(i.x + i.y, 4.0); float warp = step(k, 1.5); float along = warp > 0.5 ? (k + f.y) - 1.0 : ((k - 2.0) + f.x) - 1.0;
        float a = thread(f.x, along, i.x * 0.37, 1.0), b = thread(f.y, along, i.y * 0.53, 1.0); float h = mix(b * 0.92, a, warp);
        float fuzz = texture(uNoise, u * 6.0).b * 0.5 + texture(uNoise, u * 13.0 + 0.2).b * 0.5; return h * 0.75 + (fuzz - 0.5) * 0.5;
      }
      void main() {
        float e = 1.0 / ${size.toFixed(1)}; float h = 0.0; vec2 s = vec2(0.0); for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
          float q = height(vUv + vec2(i, j) * e); h += q; s += vec2(i, j) * q;
        }
        h /= 9.0; o = vec4(0.5 - s * 0.55, h * 0.8 + 0.1, texture(uNoise, vUv * 9.0 + 0.6).b);
      }
    `,
    { ...shared } as never,
  ).render(gl, t);
  gl.setRenderTarget(null);
  return t.texture;
}
/** The cloth has two sides and an edge: rings run from the hem over the outside to the rim, around it, and back inside. */
export function createHood(
  gl: WebGLRenderer,
  shade: SmallShade,
  pack: Pack<{ rings: number; spokes: number }>,
  fit: (p: Float32Array) => void = () => {},
) {
  const { rings: R, spokes: S } = pack.meta,
    [P, N, O, U] = ['V', 'N', 'O', 'U'].map((k) => pack.get(k));
  fit(P);
  const TH = 1.3,
    BEND = 7,
    rows = R + BEND + R,
    n = rows * (S + 1),
    pos = new Float32Array(n * 3),
    nor = new Float32Array(n * 3),
    tan = new Float32Array(n * 3),
    info = new Float32Array(n * 4);
  const idx: number[] = [];
  for (let r = 0; r < rows; r++)
    for (let i = 0; i <= S; i++) {
      const s = i % S,
        k = r * (S + 1) + i,
        outer = r < R,
        inner = r >= R + BEND,
        j = outer ? R - 1 - r : inner ? r - R - BEND : 0,
        v = j * S + s,
        x = P.subarray(v * 3, v * 3 + 3),
        m = N.subarray(v * 3, v * 3 + 3);
      const turn = outer ? 0 : inner ? Math.PI : (Math.PI * (r - R + 1)) / (BEND + 1);
      const w = S + v - S * 0 && ((s + 1) % S) + (v - s),
        q = P.subarray(w * 3, w * 3 + 3),
        g = Math.hypot(q[0] - x[0], q[1] - x[1], q[2] - x[2]) || 1;
      const b = v + S < R * S ? P.subarray((v + S) * 3, (v + S) * 3 + 3) : null;
      let e = b ? [x[0] - b[0], x[1] - b[1], x[2] - b[2]] : [0, 0, 0];
      const d = e[0] * m[0] + e[1] * m[1] + e[2] * m[2];
      e = e.map((a, c) => a - d * m[c]);
      const l = Math.hypot(e[0], e[1], e[2]) || 1;
      const c = Math.cos(turn),
        z = Math.sin(turn);
      const dir = [0, 1, 2].map((a) => m[a] * c + (e[a] / l) * z);
      const th = TH * (1 + 0.9 * Math.exp(-((U[v * 2 + 1] / 9) ** 4)));
      for (let a = 0; a < 3; a++) {
        pos[k * 3 + a] = x[a] + dir[a] * th;
        nor[k * 3 + a] = dir[a];
        tan[k * 3 + a] = (q[a] - x[a]) / g;
      }
      const open = outer ? O[v * 2] : inner ? O[v * 2 + 1] : O[v * 2] + ((O[v * 2 + 1] - O[v * 2]) * (r - R + 1)) / (BEND + 1);
      info.set(
        [
          U[v * 2] + (i === S ? U[(j * S + S - 1) * 2] + g - 0 : 0) * (i === S ? 1 : 0),
          inner ? -U[v * 2 + 1] - TH * Math.PI : outer ? U[v * 2 + 1] : -TH * turn,
          open,
          inner ? 1 : 0,
        ],
        k * 4,
      );
      if (i === S) info[k * 4] = U[(j * S + S - 1) * 2] + g;
      if (r < rows - 1 && i < S) idx.push(k, k + 1, k + S + 1, k + 1, k + S + 2, k + S + 1);
    }
  const g = new BufferGeometry();
  g.setIndex(idx);
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(nor, 3));
  g.setAttribute('aAlong', new BufferAttribute(tan, 3));
  g.setAttribute('aInfo', new BufferAttribute(info, 4));
  const own = uniforms({ ...glow, ...shade.uniforms, uWeave: { value: weaveTexture(gl) } });
  const mesh = new Mesh(
    g,
    new ShaderMaterial({
      glslVersion: GLSL3,
      side: 2,
      uniforms: own,
      vertexShader: /* glsl */ `${SAFE}
        in vec3 aAlong; in vec4 aInfo; out vec3 vWorld; out vec3 vN; out vec3 vT; out vec4 vInfo; out vec3 vP; flat out vec3 vEye;
        uniform float uTime;
        void main() {
          vec3 p = position; float loose_ = (1.0 - smoothstep(-210.0, 60.0, p.y)) * 0.8 + 0.2 * smoothstep(-90.0, 20.0, p.z);
          p += unit(vec3(p.x, 0.0, p.z + 40.0) + 1e-4) * loose_ * (1.5 * sin(uTime * 1.3 + p.x * 0.021 + p.y * 0.013) + 0.8 * sin(uTime * 2.9 +
            p.x * 0.047 - p.z * 0.03));
          vec4 w = modelMatrix * vec4(p, 1.0); mat3 m = mat3(modelMatrix); vEye = (cameraPosition - modelMatrix[3].xyz) * m / max(dot(m[0], m[0]), 1e-12);
          vWorld = w.xyz; vP = position; vN = unit(m * normal); vT = unit(m * aAlong); vInfo = aInfo;
          gl_Position = projectionMatrix * viewMatrix * w;
        }
      `,
      fragmentShader: /* glsl */ `
        ${GLSL} ${SHADE} ${SKINLIGHT}
        uniform sampler2D uWeave; in vec3 vWorld; in vec3 vN; in vec3 vT; in vec4 vInfo; in vec3 vP; flat in vec3 vEye; out vec4 outColor;
        void main() {
          bool gone = vInfo.y < -12.0 && vP.y < -96.0 && vP.z < 0.0;
          /* the lining where only folds could show it */
          vec3 V = unit(cameraPosition - vWorld), N = unit(vN + V * 1e-5), L = uSunDir;
          float down = vInfo.y, inside = 1.0 - smoothstep(-12.1, -11.5, down); float ao = clamp(vInfo.z, 0.0, 1.0);
          /* the lower lining lies in the shade of neck and folds: it darkens before it ends */
          float deepIn = inside * (1.0 - smoothstep(-93.0, -54.0, vP.y)) * (1.0 - smoothstep(5.0, 46.0, vP.z));
          /* seen from behind, the outer cloth shows the lining too */
          if (!gl_FrontFacing && inside < 0.5) {
            inside = 1.0; N = -N; deepIn = (1.0 - smoothstep(-93.0, -40.0, vP.y)) * (1.0 - smoothstep(5.0, 46.0, vP.z)); ao *= 0.30 * mix(1.0, 0.45, deepIn);
          }
          /* and so does what has folded over behind the neck, seen through the opening */
          else if (inside < 0.5 && vP.z < -10.0 && vP.y < -92.0 && vEye.z > 0.0) {
            vec2 h = mix(vEye.xy, vP.xy, vEye.z / max(vEye.z - vP.z, 1e-3)); if (abs(h.x) < 90.0 && h.y > -215.0) {
              inside = 1.0; ao *= 0.30 * mix(0.22, 1.0, 1.0 - smoothstep(-150.0, -92.0, vP.y)); deepIn = 1.0;
              /* begins as dark as the lining above it */
            }
          }
          vec3 T = unit(vT - N * dot(N, vT) + 1e-5), B = cross(N, T); vec2 uv = vInfo.xy / 8.6;
          vec4 w = texture(uWeave, uv * mix(1.0, 1.9, inside)); vec2 s = (w.rg - 0.5) * 2.0;
          /* a hem folded over and stitched down; the lining begins behind it */
          float hem = abs(abs(down + 2.0) - 9.2); float stitch = exp(-hem * hem / 0.42); float beat = abs(fract(vInfo.x / 4.6) - 0.5) * 2.0;
          float dent = stitch * smoothstep(0.15, 0.5, beat);
          float puff = (exp(-sq((abs(down + 2.0) - 7.4) / 1.5)) - exp(-sq((abs(down + 2.0) - 11.0) / 1.5))) * 0.28 * sign(down + 2.0);
          vec3 Ns = unit(N + (T * s.x + B * s.y) * mix(0.62, 0.26, inside) + B * puff * 0.9 * (inside > 0.5 ? 0.6 : 1.0));
          float cloudy = texture(uNoise, vInfo.xy / 210.0).b, worn = texture(uNoise, vInfo.xy / 61.0 + 0.4).b;
          vec3 wool = mix(vec3(0.050, 0.056, 0.094), vec3(0.088, 0.092, 0.130), cloudy) * (0.72 + 0.62 * w.b) * (0.90 + 0.2 * worn);
          wool += vec3(0.05, 0.045, 0.04) * smoothstep(0.66, 0.92, w.a) * 0.35;
          vec3 silk = mix(vec3(0.20, 0.018, 0.017), vec3(0.29, 0.034, 0.026), cloudy) * (0.80 + 0.36 * w.b); vec3 albedo = mix(wool, silk, inside);
          vec3 yarn = vec3(0.62, 0.40, 0.17); albedo = mix(albedo, yarn, dent * 0.85);
          albedo *= 1.0 - 0.5 * stitch * (1.0 - smoothstep(0.15, 0.5, beat)); float nl = dot(Ns, L), nv = max(sat(dot(Ns, V)), 1e-3);
          float turn = hash12(gl_FragCoord.xy + fract(uTime) * 47.0) * 6.2832;
          float lit = shadeAt(vWorld, N, turn, 0.0048).y * smoothstep(0.03, 0.34, dot(N, L)) * (1.0 - 0.94 * deepIn);
          /* the folds are made of flat pieces: fade before their edges shade each other */
          vec3 H = unit(V + L); float nh = sat(dot(Ns, H)); float si = sqrt(max(0.0, 1.0 - nh * nh)); float inv = mix(3.2, 2.2, inside);
          float sheen = (2.0 + inv) * pow(si, inv) / (2.0 * PI) / max(4.0 * (sat(nl) + nv - sat(nl) * nv) + 0.05, 0.05);
          vec3 sun = uSunE * lit * sat((nl + 0.06) / 1.06) * mix(1.7, 1.0, inside);
          vec3 aoc = mix(vec3(ao), pow(vec3(ao), vec3(0.55, 1.0, 1.05)), inside); aoc *= 1.0 - 0.72 * deepIn;
          vec3 c = albedo * (sun + ambient(N) * aoc + uLamped * lampLight(vWorld, N) * ao);
          c += uSunE * PI * lit * sat(nl) * sheen * mix(vec3(0.020, 0.0195, 0.024), vec3(0.050, 0.008, 0.006), inside); if (inside > 0.5) {
            float r1 = 0.30; c += uSunE * PI * min(ggx(nh, r1) * vis(sat(nl), nv, r1) * 0.05 * sat(nl), 1.0) * lit * vec3(1.0, 0.62, 0.5);
          }
          c += dent * uSunE * PI * min(ggx(nh, 0.16) * vis(sat(nl), nv, 0.16) * 0.55 * sat(nl), 3.0) * vec3(1.0, 0.72, 0.36) * lit;
          /* loose fibres at the outline */ float edge = pow(1.0 - sat(dot(N, V)), 4.0) * (1.0 - inside * 0.6);
          c += edge * ao * (ambient(N) * 0.055 + uSunE * lit * 0.05 * sat(nl + 0.4));
          { vec2 k = unveiled(vP); c *= mix(1.0, mix(0.03, 1.0, k.x), inside * (1.0 - smoothstep(-40.0, -13.0, down))); }
          c = applyFog(c, vWorld, cameraPosition); outColor = vec4(develop(c, vWorld), 1.0);
          if (gone) discard;
        }
      `,
    }),
  );
  mesh.frustumCulled = false;
  shade.add(mesh, depthMaterial('void main() { gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }', {}));
  return { mesh, uniforms: own };
}
