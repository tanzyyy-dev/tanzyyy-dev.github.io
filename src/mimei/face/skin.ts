import {
  ClampToEdgeWrapping,
  GLSL3,
  HalfFloatType,
  LinearFilter,
  Mesh,
  OrthographicCamera,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  type IUniform,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { SAFE } from '../core/safe';
import { FACE, mood, type HeadData } from './head';
import { around, MIRROR, Pass, type Shade } from './light';
import { lend } from './light';

/** How far light wanders in skin: sums of Gaussians (variances in square millimetres; d'Eon and Luebke). */
const VAR = [0.0064, 0.0484, 0.187, 0.567, 1.99, 7.41],
  WR = [0.233, 0.1, 0.118, 0.113, 0.358, 0.078],
  WG = [0.455, 0.336, 0.198, 0.007, 0.004, 0],
  WB = [0.649, 0.344, 0, 0.007, 0, 0];
const TAPS = 25,
  REACH = 6.2; // millimetres
export function kernel(scale = 1) {
  const o: number[][] = [];
  let s = [0, 0, 0];
  for (let i = 0; i < TAPS; i++) {
    const u = (i / (TAPS - 1)) * 2 - 1,
      r = Math.sign(u) * u * u * REACH;
    o.push([r, 0, 0, 0]);
  }
  for (let i = 0; i < TAPS; i++) {
    const a = i ? Math.abs(o[i][0] - o[i - 1][0]) : 0,
      b = i < TAPS - 1 ? Math.abs(o[i][0] - o[i + 1][0]) : 0,
      w = (a + b) / 2;
    [WR, WG, WB].forEach((W, c) => {
      let v = 0;
      for (let g = 0; g < 6; g++) {
        const q = VAR[g] * scale * scale + 0.004;
        v += (W[g] * Math.exp(-(o[i][0] * o[i][0]) / (2 * q))) / Math.sqrt(2 * Math.PI * q);
      }
      o[i][c + 1] = v * w;
      s[c] += v * w;
    });
  }
  for (const t of o) for (let c = 0; c < 3; c++) t[c + 1] /= s[c];
  return o;
}
const target = (n: number, h = n) =>
  lend(
    new WebGLRenderTarget(n, h, {
      type: HalfFloatType,
      format: RGBAFormat,
      depthBuffer: false,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      wrapS: ClampToEdgeWrapping,
      wrapT: ClampToEdgeWrapping,
    }),
  );
export const SKY_IN = 'in vec4 aSky0; in vec4 aSky1; in vec4 aSky2; in vec4 aSky3; in vec4 aSky4; in vec4 aSky5; in vec4 aSky6;';
/** Nine numbers that say from where a point sees the sky, for the present expression. */
export const SKY_OF = /* glsl */ `
  void skyOf(out vec4 a, out vec4 b, out float c) {
    float s = uSmile, k = uBlink, o = 1.0 - s - k;
    vec4 c1 = vec4(aSky2.yzw, aSky3.x), c2 = vec4(aSky3.yzw, aSky4.x), s1 = vec4(aSky4.zw, aSky5.xy), s2 = vec4(aSky5.zw, aSky6.xy);
    a = (aSky0 * o + c1 * k + s1 * s) * 0.34; b = (aSky1 * o + c2 * k + s2 * s) * 0.34; c = (aSky2.x * o + aSky4.y * k + aSky6.z * s) * 0.34;
  }
`;
export interface SkinOptions {
  size: number;
  skin: Texture;
  relief: Texture;
  lid: Texture;
  lidMask: Texture;
  lidWindow: number[];
  /** Folds that come with the smile, and where they lie on the unrolled skin. */ fold: Texture;
  foldWindow: number[];
  /** where the lids meet at the temples, left and right */ corners?: Vector3[];
  shade: Shade;
}
export function createSkin(d: HeadData, o: SkinOptions) {
  const shade = o.shade;
  const own = {
    ...mood,
    ...around,
    ...shade.uniforms,
    uSkin: { value: o.skin },
    uRelief: { value: o.relief },
    uLidSkin: { value: o.lid },
    uLidMask: { value: o.lidMask },
    uLidWin: { value: new Vector4(...(o.lidWindow as [number, number, number, number])) },
    uFold: { value: o.fold },
    uFoldWin: { value: new Vector4(...(o.foldWindow as [number, number, number, number])) },
    uLit: { value: null as unknown },
    uBump: { value: 0.4 },
    uGloss: { value: new Vector2(0.44, 0.27) },
    uTint: { value: 1 },
    uSunGloss: { value: 0.55 },
    uCorner: { value: o.corners ?? [new Vector3(9, 9, 9), new Vector3(9, 9, 9)] },
    /* the line where the closed lids meet, for the shade under the lashes: six numbers of a curve, begin and end, left eye and right */ uLidLine: {
      value: (
        d.meta.lidline ?? [
          [0, 0, 0, 0, 0, 0, 0, 0],
          [0, 0, 0, 0, 0, 0, 0, 0],
        ]
      ).flatMap((v) => [new Vector4(v[0], v[1], v[2], v[3]), new Vector4(v[4], v[5], v[6], v[7])]),
    },
    /* under a cloak: nothing below x and behind y (metres) is drawn */ uCut: { value: new Vector2(-9, -9) },
  };
  // 1. light arriving on every point of the skin, drawn on the unrolled skin
  const lit = target(o.size),
    mid = target(o.size),
    soft = target(o.size),
    stretch = target(256);
  const flat = new Scene(),
    cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const unroll = (fragment: string) =>
    new ShaderMaterial({
      glslVersion: GLSL3,
      side: 2,
      depthTest: false,
      depthWrite: false,
      uniforms: own,
      vertexShader: /* glsl */ `${SAFE}
        ${FACE} ${SKY_IN} ${SKY_OF} out vec3 vP; out vec3 vN; out vec4 vA; out vec4 vB; out float vC; out vec4 vPart;
        void main() {
          vec3 p, n; face(p, n); vP = p; vN = n; skyOf(vA, vB, vC); vPart = aPart; gl_Position = vec4(aUv * 2.0 - 1.0, 0.0, 1.0);
        }
      `,
      fragmentShader: `precision highp float; precision highp sampler2D; in vec3 vP; in vec3 vN; in vec4 vA; in vec4 vB; in float vC; in vec4 vPart; out vec4 o; ${fragment}`,
    });
  const light = unroll(/* glsl */ `${SAFE}
    ${MIRROR} ${shade.glsl}
    void main() {
      vec3 n = unit(vN);
      vec3 e = uSky[0] * vA.x + uSky[1] * vA.y + uSky[2] * vA.z + uSky[3] * vA.w + uSky[4] * vB.x + uSky[5] * vB.y + uSky[6] * vB.z + uSky[7] * vB.w + uSky[8] * vC;
      float open = vA.x / 0.282095;
      /* where hardly any light arrives its colour is unknown: it stays within what the pictures show */
      e = max(e, 0.0); {
        float l = dot(e, vec3(0.34, 0.56, 0.10));
        if (l > 1e-9) { e = l * clamp(e / l, vec3(0.90, 0.94, 0.82), vec3(1.13, 1.03, 1.12)); e *= l / max(dot(e, vec3(0.34, 0.56, 0.10)), 1e-9); }
      }
      /* light that has bounced off skin is warmer */
      vec3 warm = vec3(1.06, 0.985, 0.955); e *= mix(warm, vec3(1.0), smoothstep(0.35, 1.0, open)); {
        vec3 w = (uHeadM * vec4(vP, 1.0)).xyz, nw = n * uToHead; float nl = dot(nw, uSunDir); if (nl > -0.05) e += sunAt(w, nw) * clamp(nl, 0.0, 1.0);
        e *= veilAt(w);
      }
      o = vec4(e, clamp(open, 0.02, 1.0));
    }
  `),
    measure = unroll('void main() { o = vec4(length(dFdx(vP)) * 1000.0, length(dFdy(vP)) * 1000.0, 0.0, 1.0); }');
  const sheet = new Mesh(d.geometry, light);
  sheet.frustumCulled = false;
  flat.add(sheet);
  const K = kernel();
  const blur = (dir: string, stretchOf: string) => /* glsl */ `${SAFE}
    uniform sampler2D uIn; uniform sampler2D uStretch; uniform vec4 uK[${TAPS}]; out vec4 o;
    void main() {
      vec4 c = texture(uIn, vQ); float mm = texture(uStretch, vQ).${stretchOf} * 256.0;
      /* millimetres from one side of the sheet to the other */
      mm = max(mm, 60.0); vec3 s = vec3(0.0), w = vec3(1e-5); for (int i = 0; i < ${TAPS}; i++) {
        vec4 t = texture(uIn, vQ + ${dir} * uK[i].x / mm); float a = step(0.01, t.a); s += t.rgb * uK[i].yzw * a; w += uK[i].yzw * a;
      }
      o = vec4(s / max(w, 1e-5), c.a);
    }
  `;
  const kUni = { uK: { value: K.flat() } };
  const across = new Pass(blur('vec2(1.0, 0.0)', 'x'), { uIn: { value: lit.texture }, uStretch: { value: stretch.texture }, ...kUni }),
    down = new Pass(blur('vec2(0.0, 1.0)', 'y'), { uIn: { value: mid.texture }, uStretch: { value: stretch.texture }, ...kUni });
  own.uLit.value = soft.texture;
  // 2. the skin itself
  const mesh = new Mesh(
    d.geometry,
    new ShaderMaterial({
      glslVersion: GLSL3,
      side: 0,
      uniforms: own,
      vertexShader: /* glsl */ `${SAFE}
        ${FACE} ${SKY_IN} ${SKY_OF} out vec3 vWorld; out vec3 vN; out vec2 vUv; out vec4 vPart; out vec3 vP; out vec3 vClear;
        void main() {
          vec3 p, n; face(p, n); { vec4 a, b; float c; skyOf(a, b, c); vClear = mat3(modelMatrix) * a.wyz; }
          vec4 w = modelMatrix * vec4(p, 1.0); vWorld = w.xyz; vP = position; vN = unit(mat3(modelMatrix) * n); vUv = aUv; vPart = aPart;
          gl_Position = projectionMatrix * viewMatrix * w;
        }
      `,
      fragmentShader: /* glsl */ `${SAFE}
        precision highp float; precision highp sampler2D; ${MIRROR}
        uniform sampler2D uSkin; uniform sampler2D uLidSkin; uniform sampler2D uLidMask; uniform vec4 uLidWin; uniform sampler2D uFold;
        uniform vec4 uFoldWin; uniform float uSmile; uniform float uBlink; uniform sampler2D uRelief; uniform sampler2D uLit; uniform float uBump;
        uniform vec2 uGloss; uniform float uTint; uniform float uSunGloss; uniform vec2 uCut; uniform vec4 uLidLine[4];
        float mouthOf(vec3 p) { return step(p.y, 0.245); }
        uniform vec3 uBallL; uniform vec3 uBallR; uniform vec3 uCorner[2]; float rnd(float i) { return fract(sin(i * 127.1 + 3.7) * 43758.5453); }
        float wave(float x) { float i = floor(x), f = x - i; f = f * f * (3.0 - 2.0 * f); return mix(rnd(i), rnd(i + 1.0), f); }
        /* shade that the closed lashes throw on the skin below them: x close to the lids, y as far as the lashes reach */
        vec2 lashShade(vec3 p) {
          bool left = p.x > 0.0; float x = abs(p.x), s = (x - 0.030) * 100.0;
          vec4 a = left ? uLidLine[0] : uLidLine[2], b = left ? uLidLine[1] : uLidLine[3]; if (b.w < 0.001 || p.z < 0.06) return vec2(0.0);
          float y = a.x + s * (a.y + s * (a.z + s * (a.w + s * (b.x + s * b.y)))), d = (y - p.y) * 1000.0, t = (x - b.z) / max(b.w - b.z, 1e-4), along =
            smoothstep(-0.02, 0.10, t) * (1.0 - smoothstep(0.96, 1.05, t)), reach = mix(0.72, 1.0, smoothstep(0.05, 0.45, t));
          return along * smoothstep(-0.55, 0.05, d) * vec2(exp(-sq(max(d, 0.0) / (1.45 * reach))), exp(-sq(max(d, 0.0) / (3.1 * reach))));
        }
        ${shade.glsl}
        in vec3 vWorld; in vec3 vN; in vec2 vUv; in vec4 vPart; in vec3 vP; in vec3 vClear; out vec4 outColor;
        float ggx(float nh, float a) { float a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.0; return a2 / max(3.14159265 * d * d, 1e-9); }
        float vis(float nl, float nv, float a) { float k = a * 0.5; return 0.25 / max((nl * (1.0 - k) + k) * (nv * (1.0 - k) + k), 1e-6); }
        float height(vec2 q) { return texture(uRelief, q).r; }
        void main() {
          bool gone = vP.y < uCut.x && vP.z < uCut.y; vec3 V = unit(cameraPosition - vWorld), N = unit(vN); vec4 E = texture(uLit, vUv);
          vec3 skin = texture(uSkin, vUv).rgb; {
            vec2 q = (vUv - uLidWin.xy) / max(uLidWin.zw, 1e-4);
            vec3 lid = texture(uLidSkin, q).rgb; float mask = texture(uLidMask, q).r;
            if (all(greaterThan(q, vec2(0.0))) && all(lessThan(q, vec2(1.0)))) skin = mix(skin, lid, mask *
              smoothstep(0.10, 0.90, uBlink));
          }
          {
            vec2 q = (vUv - uFoldWin.xy) / max(uFoldWin.zw, 1e-4);
            vec3 fold = texture(uFold, q).rgb;
            if (uSmile > 0.001 && all(greaterThan(q, vec2(0.0))) && all(lessThan(q, vec2(1.0)))) skin *= exp((fold * 2.0 - 1.0) * 0.7 * uSmile);
          }
          skin = mix(vec3(0.5, 0.36, 0.30), skin, uTint); float line = (1.0 - vPart.w) * 4.0; {
            /* no drawn line: the roots of the lashes stand in uneven tufts, sparser towards the nose */
            bool left = vP.x > 0.0; vec3 C = left ? uBallL : uBallR;
            float az = (vP.x - C.x) * (left ? 1.0 : -1.0), at = angle(az, vP.z - C.z), s = at * 14.6 - line * (0.35 + 0.9 * at), tuft = 0.40 * wave(s *
              7.1 + 20.0) + 0.34 * wave(s * 3.7 + 60.0) + 0.26 * wave(s * 1.3 + 90.0), w = mix(mix(0.55, 1.22, tuft) * mix(0.62, 1.0,
              smoothstep(-0.62, 0.05, at)), 1.0, uBlink);
            float near = mix(0.30, 0.05, uBlink);
            w = max(w, 0.1); line = (1.0 - smoothstep(near, near + (1.65 - 0.95 * uBlink), line / w)) * mix(1.0, 0.72, uBlink);
            line *= mix(mix(0.80, 1.0, wave(s * 7.1 + 20.0)), 1.0, uBlink);
          }
          float inside = smoothstep(0.3, 0.9, vPart.z), outer = smoothstep(0.030, 0.040, abs(vP.x)) * step(0.245, vP.y);
          line *= 1.0 - 0.92 * inside * outer; skin *= mix(vec3(1.0), vec3(0.13, 0.095, 0.09), line * 0.94); /* where the lashes stand */
          skin = mix(skin, vec3(0.036, 0.021, 0.016), (1.0 - smoothstep(0.30, 1.20, (1.0 - vPart.w) * 4.0)) * line * 0.80 * (1.0 - 0.85 * uBlink));
          /* at their roots the skin itself does not show */
          {
            vec2 q = lashShade(vP) * smoothstep(0.62, 1.0, uBlink);
            skin *= mix(vec3(1.0), vec3(0.20, 0.135, 0.125), 0.90 * q.x) * mix(vec3(1.0), vec3(0.46, 0.37, 0.34), 0.82 * q.y);
          }
          float brim = smoothstep(0.45, 0.92, vPart.w) * (1.0 - mouthOf(vP)); {
            /* where the lids meet at the temple lies a small shade */
            vec3 k = vP - (vP.x > 0.0 ? uCorner[0] : uCorner[1]); k.x *= 0.62;
            skin *= mix(vec3(0.44, 0.31, 0.285), vec3(1.0), smoothstep(0.0006, 0.0032, length(k)));
          }
          {
            float far = smoothstep(0.034, 0.044, abs(vP.x));
            /* towards the temple the wet edge of the lower lid lies in shade */
            skin *= mix(vec3(1.0), mix(vec3(0.47, 0.42, 0.39), mix(mix(vec3(1.72, 1.55, 1.46), vec3(1.05, 0.80, 0.74), far), vec3(0.95, 0.90, 0.88) *
              mix(1.0, 0.86, far), brim), outer), inside);
          }
          skin *= mix(vec3(1.0), vec3(0.26, 0.20, 0.19), brim * smoothstep(0.12, 0.55, vPart.z) * (1.0 - 0.45 * outer) * (1.0 - uBlink));
          /* the edge of the upper lid lies behind the roots of the lashes */
          skin *= mix(vec3(1.0), vec3(0.16, 0.11, 0.10), smoothstep(0.35, 0.80, vPart.z) * (1.0 - step(vP.y, 0.245)) * smoothstep(0.55, 1.0, uBlink));
          /* closed, nothing shines out between the lids */
          float lip = vPart.x, mouth = step(vP.y, 0.245), wet = smoothstep(0.4, 0.8, vPart.z) * (1.0 - mouth), dull = smoothstep(0.02, 0.30,
            vPart.z) * mouth, open = E.a;
          {
            /* in the corner of the eye light has only scattered red: a moist brown pink, no blood */
            float k = smoothstep(0.25, 0.85, vPart.z) * (1.0 - mouth);
            float l = max(dot(E.rgb, vec3(0.34, 0.56, 0.10)), 0.26 * k * dot(evenly(N), vec3(0.34, 0.56, 0.10)));
            E.rgb = mix(E.rgb, l * mix(vec3(1.32, 0.94, 0.86), vec3(1.10, 0.98, 0.93), outer), 0.94 * k);
          }
          /* fine relief: slope of the height picture along the surface */
          vec3 px = dFdx(vWorld), py = dFdy(vWorld); vec2 ux = dFdx(vUv), uy = dFdy(vUv);
          float h0 = height(vUv), hx = height(vUv + ux) - h0, hy = height(vUv + uy) - h0; vec3 r1 = cross(py, N), r2 = cross(N, px);
          float det = dot(px, r1); float amp = 0.00030 * uBump * mix(1.0, 1.6, lip); vec3 g = sign(det) * (hx * r1 + hy * r2) * amp;
          vec3 Ns = unit(abs(det) * N - g); float nv = max(clamp(dot(Ns, V), 0.0, 1.0), 1e-4); vec3 c = skin * E.rgb;
          float ro = mix(uGloss.x, 0.33, lip), ri = mix(uGloss.y, 0.20, lip); if (wet > 0.0) { ro = mix(ro, 0.25, wet); ri = mix(ri, 0.12, wet); }
          float so = clamp(open * 1.3 - 0.15, 0.0, 1.0); vec3 R = reflect(-V, Ns);
          /* the rim of the jaw mirrors the neck behind it and not the wall: the sky is seen in a cone around its clear side */
          float cone = sqrt(clamp(1.0 - open, 0.0, 1.0)), clear = smoothstep(cone - 0.30, cone + 0.02, dot(R, unit(vClear + N * 1e-4)));
          /* a rough skin does not turn into a mirror at its rim */
          float F = 0.036 * mix(0.35, 1.0, clear) + 0.33 * pow(1.0 - nv, 5.0) * smoothstep(0.0, 0.22, nv) * clear;
          vec3 spec = (mirror(R, blurOf(ro, nv)) * 0.80 + mirror(R, blurOf(ri, nv)) * 0.20) * F * so * mix(1.0, 1.25, lip);
          float bare = mix(0.07, 1.0, smoothstep(0.02, 0.14 + 0.30 * clamp(vPart.y, 0.0, 1.0), dot(skin, vec3(0.3, 0.6, 0.1))));
          /* hair roots do not shine like skin */ {
            /* one hard light: a broad sheen, not a wet sparkle on every pore */
            vec3 H = unit(V + uSunDir), Nm = unit(mix(N, Ns, 0.62));
            float nl = clamp(dot(Nm, uSunDir), 0.0, 1.0), nh = clamp(dot(Nm, H), 0.0, 1.0), vh = clamp(dot(V, H), 0.0, 1.0), Fs = 0.028 + 0.972 *
              pow(1.0 - vh, 5.0);
            float a1 = (ro + 0.10) * (ro + 0.10), a2 = (ri + 0.13) * (ri + 0.13);
            float s = (ggx(nh, a1) * vis(nl, nv, a1) * 0.80 + ggx(nh, a2) * vis(nl, nv, a2) * 0.20) * Fs * nl;
            spec += min(s, 5.0) * 3.14159265 * so * uSunGloss * sunFast(vWorld, N);
          }
          spec *= veilAt(vWorld); c += spec * max(bare, wet) * (1.0 - 0.9 * dull); c *= mix(vec3(1.0), vec3(0.20, 0.10, 0.095), dull);
          outColor = vec4(finish(c, vWorld), 1.0);
          if (gone) discard;
        }
      `,
    }),
  );
  mesh.frustumCulled = false;
  let measured = false;
  return {
    mesh,
    uniforms: own,
    lit,
    soft,
    update(gl: WebGLRenderer) {
      const keep = gl.getRenderTarget(),
        auto = gl.autoClear,
        col = gl.getClearAlpha();
      gl.setClearAlpha(0);
      gl.autoClear = true;
      if (!measured) {
        sheet.material = measure;
        gl.setRenderTarget(stretch);
        gl.render(flat, cam);
        measured = true;
      }
      sheet.material = light;
      gl.setRenderTarget(lit);
      gl.render(flat, cam);
      across.render(gl, mid);
      down.render(gl, soft);
      gl.setRenderTarget(keep);
      gl.setClearAlpha(col);
      gl.autoClear = auto;
    },
  };
}
