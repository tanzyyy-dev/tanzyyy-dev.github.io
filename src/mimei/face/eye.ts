import { BufferAttribute, BufferGeometry, Color, GLSL3, Group, Matrix3, Mesh, ShaderMaterial, Vector2, Vector3, type IUniform } from 'three';
import { SAFE } from '../core/safe';
import { mood } from './head';
import { around, MIRROR, type Shade } from './light';

export interface EyeData {
  lids: Record<'left' | 'right', Record<'open' | 'closed' | 'smile', [number[][], number[]]>>;
}
/** Radius of the eyeball by the angle from the line of sight (metres): a sphere with the bulge of the cornea. */
const ease = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};
export const radius = (a: number) => 0.01449 + 0.00163 * ease((0.52 - a) / 0.52);
function ballGeometry() {
  const R = 56,
    S = 72,
    p: number[] = [],
    idx: number[] = [];
  for (let i = 0; i <= R; i++) {
    const a = Math.pow(i / R, 1.25) * 1.95;
    for (let j = 0; j <= S; j++) {
      const f = (j / S) * Math.PI * 2,
        r = radius(a);
      p.push(Math.sin(a) * Math.cos(f) * r, Math.sin(a) * Math.sin(f) * r, Math.cos(a) * r);
      if (i < R && j < S) {
        const q = i * (S + 1) + j;
        idx.push(q, q + S + 1, q + 1, q + 1, q + S + 1, q + S + 2);
      }
    }
  }
  const g = new BufferGeometry();
  g.setIndex(idx);
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  return g;
}
/** How the light of a room makes a window in the eye: direction, half size in radians, strength. */
export const windowLight = {
  uPane: { value: new Vector3(0.7, 0.36, 0.62).normalize() },
  uPaneSize: { value: new Vector2(0.84, 0.5) },
  uPanePower: { value: new Color(13.5, 15.5, 18.5) },
  /* 1: a row of panes, 0: one soft patch of sky */ uPaneRow: { value: 1 },
};
export function createEyes(d: EyeData, balls: number[][], shade: Shade) {
  const group = new Group(),
    geo = ballGeometry();
  const sh = shade;
  const eyes = (['left', 'right'] as const).map((side, k) => {
    const lid = Array.from({ length: 32 }, () => new Vector2()),
      uni = {
        ...around,
        ...windowLight,
        ...sh.uniforms,
        uEye: { value: new Matrix3() },
        uLid: { value: lid },
        uSide: { value: k ? -1 : 1 },
        /* where the lids meet at the temple and at the nose, now */ uEnd: { value: 1 },
        uIn: { value: 0.68 },
        uIris: { value: 0.00572 },
        uPupil: { value: 0.315 },
        uWet: { value: 0.16 },
      };
    const mesh = new Mesh(
      geo,
      new ShaderMaterial({
        glslVersion: GLSL3,
        uniforms: uni,
        vertexShader:
          'uniform mat3 uEye; out vec3 vL; out vec3 vWorld; out vec3 vHead; void main() { vL = position; vHead = uEye * position; vec4 w = modelMatrix * vec4(vHead, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: /* glsl */ `${SAFE}
          precision highp float; precision highp sampler2D; uniform mat4 modelMatrix; ${MIRROR} ${sh.glsl}
          uniform mat3 uEye; uniform vec2 uLid[32]; uniform float uSide; uniform float uEnd; uniform float uIn; uniform float uWet;
          uniform float uIris; uniform float uPupil; uniform vec3 uPane; uniform vec2 uPaneSize; uniform float uPaneRow; uniform vec3 uPanePower;
          in vec3 vL; in vec3 vWorld; in vec3 vHead; out vec4 o;
          #define sat(x) clamp(x, 0.0, 1.0)
          float ss(float a, float b, float x) { float w = b - a, t = w > 0.0 ? clamp((x - a) / w, 0.0, 1.0) : w < 0.0 ? clamp((x - a) / w, 0.0, 1.0) : step(a, x); return t * t * (3.0 - 2.0 * t); }
          float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
          float noise(vec2 p) {
            vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + vec2(1, 1)), f.x), f.y);
          }
          /* noise around a circle: closes after one turn */
          float ring(float a, float n, float r) {
            float x = a / 6.2831853 * n; float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
            return mix(noise(vec2(mod(i, n) * 7.31, r)), noise(vec2(mod(i + 1.0, n) * 7.31, r)), f);
          }
          float pane1(vec2 w, vec2 c, vec2 h, float k) { vec2 q = abs(w - c) / h; return k * ss(1.25, 0.62, q.x) * ss(1.25, 0.55, q.y); }
          vec2 lidAt(float az) {
            float x = clamp((degrees(az) + 60.0) / 120.0 * 31.0, 0.0, 30.999); int i = int(x); return mix(uLid[i], uLid[i + 1], fract(x));
          }
          void main() {
            float len = max(length(vL), 1e-6), th = acos(clamp(vL.z / len, -1.0, 1.0)); vec3 q = vL * 1000.0; /* true normal of the turned profile */
            float t = clamp((0.52 - th) / 0.52, 0.0, 1.0), dr = -0.00163 * 6.0 * t * (1.0 - t) / 0.52;
            vec3 er = vL / len, et = th > 1e-4 ? (er * cos(th) - vec3(0, 0, 1)) / max(sin(th), 1e-5) : vec3(0.0); vec3 nl = unit(er * len - et * dr);
            mat3 toWorld = mat3(modelMatrix) * uEye;
            vec3 N = unit(toWorld * nl), V = unit(cameraPosition - vWorld), Vl = unit(V * toWorld);
            /* place between the lids, in millimetres */
            float az = angle(vHead.x, vHead.z), el = asin(clamp(vHead.y / len, -1.0, 1.0)); vec2 lid = lidAt(az);
            float du = (lid.x - el) * 14.6, dl = (el - lid.y) * 14.6, gap = (lid.x - lid.y) * 14.6;
            float near = ss(-0.10, 3.4, du) * 0.72 + 0.28 * ss(0.0, 6.5, du); near *= mix(0.62, 1.0, ss(-0.05, 1.5, dl));
            near *= mix(0.58, 1.0, ss(0.5, 4.6, gap)); float temple = (uEnd - uSide * az) * 14.6;
            /* millimetres from the outer corner: there the white lies in shade and turns to flesh */
            near *= mix(0.40, 1.0, ss(-0.2, 4.2, temple)); float nose = (uIn + uSide * az) * 14.6; /* and from the inner one */
            near *= mix(0.62, 1.0, ss(-0.2, 2.8, nose)); float shadowed = clamp(near, 0.0, 1.0);
            vec3 Ne = unit(mix(N, unit(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0)), 0.12)); vec3 sunE = sunFine(vWorld, Ne);
            vec3 E = evenly(Ne) * mix(0.16, 0.97, shadowed) + sunE * clamp(dot(Ne, uSunDir), 0.0, 1.0) * ss(0.0, 2.2, du) * 0.62;
            E *= veilAt(vWorld) * (1.0 - 0.10 * ss(0.50, 0.86, uSide * az));
            /* white of the eye: not white, faintly veined towards the corners */
            float out_ = length(q.xy); vec2 sp = vec2(q.x * uSide, q.y);
            float vein = pow(sat(1.0 - abs(2.0 * noise(vec2(sp.y * 1.3 + 2.0 * noise(sp * 0.9), sp.x * 0.25 + 4.0)) - 1.0)), 14.0) + 0.5 * pow(sat(1.0 -
              abs(2.0 * noise(vec2(sp.y * 2.9 + 3.0 * noise(sp * 1.7 + 5.0), sp.x * 0.5 + 9.0)) - 1.0)), 18.0);
            float side_ = ss(6.0, 12.5, out_); vec3 white = mix(vec3(0.625, 0.590, 0.568), vec3(0.640, 0.500, 0.470), side_ * 0.72);
            white = mix(vec3(0.44, 0.245, 0.215), white, ss(0.5, 3.4, gap)); float inward = ss(-0.04, 0.52, -uSide * az);
            /* the side of the nose: shows wide when she looks aside */
            white *= 1.0 - vec3(0.03, 0.17, 0.17) * vein * (0.15 + 0.85 * side_ + 0.9 * side_ * inward);
            white *= mix(vec3(1.0), vec3(0.94, 0.865, 0.84), inward); white *= 0.95 + 0.08 * noise(sp * 0.8);
            /* iris: seen through the cornea, on a plane behind it */
            vec3 rd = refract(-Vl, nl, 1.0 / 1.336); const float PLANE = 13.02; float k = (PLANE - q.z) / min(rd.z, -0.05);
            vec2 ip = q.xy + rd.xy * max(k, 0.0); float R = max(uIris * 1000.0, 1e-3), rho = length(ip) / R, a = angle(ip.y, ip.x);
            float fib = ring(a, 90.0, rho * 1.6) * 0.55 + ring(a, 210.0, rho * 3.0 + 7.0) * 0.45, fold = ring(a, 34.0, rho * 1.1 + 3.0);
            float pupil = uPupil * (1.0 + 0.012 * sin(a * 3.0 + 1.0)); float coll = pupil + 0.17 + 0.05 * (fold - 0.5);
            vec3 deep = vec3(0.0100, 0.0052, 0.0044), brown = vec3(0.0285, 0.0128, 0.0082);
            vec3 ir = mix(deep, brown, sat(0.24 + 0.72 * pow(max(fib, 0.0), 1.5) * (0.65 + 0.7 * fold))); ir *= mix(1.35, 1.0, ss(0.0, 0.10, abs(rho - coll)));
            ir *= mix(0.60, 1.0, ss(pupil, pupil + 0.13, rho)); ir = mix(ir, vec3(0.010, 0.0062, 0.0055), ss(0.70, 0.99, rho) * 0.90);
            /* light is gathered on the side away from the lamp */
            vec3 G = unit((uSky[3] * vec3(1, 0, 0) + uSky[1] * vec3(0, 1, 0) + uSky[2] * vec3(0, 0, 1)) + 1e-4) ;
            vec3 Ld = unit(vec3(uSky[3].g, uSky[1].g, uSky[2].g) + uSunE.g * uSunDir * 2.0 + 1e-4); vec2 Lp = (vec3(Ld * toWorld)).xy;
            float gather = 1.0 + 2.9 * clamp(-dot(ip / R, Lp), -0.27, 1.0) * ss(0.2, 0.9, rho);
            ir *= gather * (0.74 + 0.52 * noise(ip * 0.85 + 11.0)); /* no iris is of one colour */ float hole = ss(pupil + 0.060, pupil - 0.045, rho);
            ir = mix(ir, vec3(0.0022, 0.0018, 0.0018), hole);
            /* the iris lies deeper and is more in the shadow of the lid */
            float iu = du - 0.9; float ishade = mix(0.17, 1.0, ss(-0.6, 5.2, iu));
            vec3 Ei = evenly(Ne) * ishade * mix(0.7, 1.0, ss(0.0, 1.0, dl)) + sunE * clamp(dot(Ne, uSunDir), 0.0, 1.0) * ss(0.2, 2.0, iu) * 0.9;
            Ei *= veilAt(vWorld); float edge = ss(R * 1.105, R * 0.935, out_ - 0.10 * (noise(vec2(a * 5.0, 1.0)) - 0.5));
            float shell = ss(R * 1.32, R * 0.98, out_); white = mix(white, vec3(0.215, 0.165, 0.150), shell * 0.62); {
              /* the same at the temple */
              white = mix(white, vec3(0.42, 0.235, 0.205), 0.80 * ss(3.3, 0.1, temple));
              /* towards the nose the white goes over into the moist corner */
              white = mix(white, vec3(0.44, 0.275, 0.245), ss(4.6, 0.0, nose) * 0.80);
              white = mix(white, vec3(0.45, 0.225, 0.190), 0.85 * ss(1.7, -0.1, nose));
            }
            vec3 c = mix(white * E, ir * Ei * 1.42, edge * step(0.0, vL.z)); {
              /* seen along its surface the wet eye lets less light out again */
              float g = 1.0 - clamp(dot(N, V), 0.0, 1.0); c *= 1.0 - 0.95 * g * g * g * g;
            }
            /* wet film */
            float nv = sat(dot(N, V)); vec3 Rr = reflect(-V, N); float F = 0.024 + 0.976 * pow(1.0 - nv, 5.0) * ss(0.02, 0.42, nv);
            vec3 Rh = transpose(mat3(modelMatrix)) * Rr;
            /* what leaves sideways meets lids, lashes and nose, not the room */
            float free = ss(-0.15, 1.35, du - 1.6 * sat(Rh.y)) * ss(-0.1, 0.5, dl) * mix(0.10, 1.0, ss(-0.05, 0.62, Rh.z));
            vec3 sh0 = mirror(Rr, 0.35) * F * mix(0.12, 1.0, free) * mix(uWet, 1.0, ss(R * 1.0, R * 1.35, out_) * 0.5);
            /* the window, broken by its bars and by the lashes */
            vec3 wx = unit(cross(vec3(0, 1, 0), uPane)), wy = cross(uPane, wx);
            vec2 w = vec2(dot(Rr, wx), dot(Rr, wy)) / max(dot(Rr, uPane), 0.05); vec2 ws = w / uPaneSize; float rough = noise(ws * 6.0 + 7.0) - 0.5;
            float whole = ss(1.12, 0.45, abs(ws.x) + 0.25 * noise(ws * 5.0)) * ss(1.12, 0.40, abs(ws.y) + 0.25 * noise(ws * 4.0 + 7.0));
            vec2 wr = vec2(ws.x, ws.y + 0.40 * ws.x + 0.52) + 0.07 * rough;
            float parts = pane1(wr, vec2(-0.74, 0.10), vec2(0.155, 0.40), 0.75) + pane1(wr, vec2(-0.36, 0.22), vec2(0.17, 0.46), 1.0) + pane1(wr,
              vec2(0.10, 0.02), vec2(0.13, 0.34), 0.80) + pane1(wr, vec2(0.52, 0.06), vec2(0.21, 0.40), 1.0) + 0.030 * whole;
            float pane = mix(whole, parts, uPaneRow) * step(0.0, dot(Rr, uPane)); float lash = 0.62 + 0.38 * noise(vec2(vHead.x * 5200.0, 3.0));
            pane *= mix(lash, 1.0, ss(1.2, 3.4, du)) * ss(0.3, 1.5, du); c += (sh0 + uPanePower * pane * F) * veilAt(vWorld); {
              vec3 H = unit(V + uSunDir); float nh = sat(dot(N, H)); float g = pow(nh, 2600.0) * 330.0 + pow(nh, 260.0) * 2.0;
              c += sunE * F * min(g, 60.0) * ss(0.2, 1.0, du);
            }
            /* tears along the lower lid */
            float tear = 0.26 * exp(-sq(max(dl - 0.05, 0.0)) / 0.014); vec3 Nt = unit(N + mat3(modelMatrix) * vec3(0.0, 0.85, 0.0));
            vec3 Rt = reflect(-V, Nt);
            c += tear * (mirror(Rt, 1.0) * 0.022 + uPanePower * 0.0016 * ss(0.2, 0.9, dot(Rt, uPane))) * mix(0.3, 1.0, shadowed) * veilAt(vWorld);
            o = vec4(finish(c, vWorld), 1.0);
          }
        `,
      }),
    );
    mesh.position.set(balls[k][0], balls[k][1], balls[k][2]);
    mesh.frustumCulled = false;
    group.add(mesh);
    const x = new Vector3(),
      y = new Vector3(),
      up = new Vector3(0, 1, 0);
    const L = d.lids[side];
    return {
      mesh,
      uniforms: uni,
      look(g: Vector3) {
        x.crossVectors(up, g).normalize();
        y.crossVectors(g, x);
        uni.uEye.value.set(x.x, y.x, g.x, x.y, y.y, g.y, x.z, y.z, g.z);
        mood.uGaze.value[k].copy(g);
      },
      lids(blink: number, smile: number) {
        const o = 1 - blink - smile * (1 - 0.65 * blink),
          s = 1 - o - blink;
        for (let i = 0; i < 32; i++)
          for (const c of [0, 1] as const) {
            const v = L.open[0][i][c] * o + L.closed[0][i][c] * blink + L.smile[0][i][c] * s;
            if (c) lid[i].y = v;
            else lid[i].x = v;
          }
        const at = (m: [number[][], number[]]) => (k ? -m[1][0] : m[1][1]);
        uni.uEnd.value = at(L.open) * o + at(L.closed) * blink + at(L.smile) * s;
        const inner = (m: [number[][], number[]]) => (k ? m[1][1] : -m[1][0]);
        uni.uIn.value = inner(L.open) * o + inner(L.closed) * blink + inner(L.smile) * s;
      },
    };
  });
  return {
    group,
    eyes,
    set(gaze: Vector3[], blink: number, smile: number) {
      eyes.forEach((e, k) => {
        e.look(gaze[k]);
        e.lids(blink, smile);
      });
    },
  };
}
