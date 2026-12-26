import { BufferAttribute, BufferGeometry, DoubleSide, GLSL3, Mesh, ShaderMaterial, type IUniform } from 'three';
import { clamp } from '../core/director';
import { SAFE } from '../core/safe';
import { bytes, decode } from './packed';
import { carry, light } from './worn';

/** Half the thickness of the cloth, in metres: a little more than was sewn, or the rim would be thinner than a pixel. */
const THICK = 0.0026;
/** Steps around the rim. */
const BEND = 4;

/** The hood of the finale with few triangles: `cowl.bin` is `hood.bin`, thinned out. */
export async function loadCowl() {
  const { meta, f } = decode<{ rings: number; spokes: number }>(await bytes('/mimei/face/cowl.bin'));
  const { rings: R, spokes: S } = meta;
  const rows = R + BEND + R;
  const at = new Float32Array(rows * S * 3);
  const normal = new Float32Array(rows * S * 3);
  const info = new Float32Array(rows * S * 4);
  const index: number[] = [];
  const p = (k: number) => [f.at[k * 3], f.at[k * 3 + 1], f.at[k * 3 + 2]];
  for (let r = 0; r < rows; r++) {
    // From the hem over the outside to the rim, around it, and back inside.
    const outer = r < R;
    const inner = r >= R + BEND;
    const j = outer ? R - 1 - r : inner ? r - R - BEND : 0;
    const turn = outer ? 0 : inner ? Math.PI : (Math.PI * (r - R + 1)) / (BEND + 1);
    for (let s = 0; s < S; s++) {
      const from = j * S + s;
      const k = r * S + s;
      const x = p(from);
      const n = [0, 1, 2].map((c) => f.normal[from * 3 + c] / 127);
      const next = p(S + s);
      const e = [0, 1, 2].map((c) => x[c] - (j ? x[c] : next[c]));
      const d = e[0] * n[0] + e[1] * n[1] + e[2] * n[2];
      const flat = e.map((v, c) => v - d * n[c]);
      const l = Math.hypot(...flat) || 1;
      const down = f.sewn[from * 2 + 1];
      const thick = THICK * (1 + 0.8 * Math.exp(-((down / 0.012) ** 2)));
      // Down there the lining keeps away from the folds, or it would come out through them.
      const lift = thick + (inner ? 0.02 * clamp((down - 0.06) / 0.14) : 0);
      for (let c = 0; c < 3; c++) {
        const dir = n[c] * Math.cos(turn) + (flat[c] / l) * Math.sin(turn);
        at[k * 3 + c] = x[c] + dir * lift;
        normal[k * 3 + c] = dir;
      }
      const open = f.free[from * 2] + (f.free[from * 2 + 1] - f.free[from * 2]) * (turn / Math.PI);
      info.set([f.sewn[from * 2], down, open / 255, turn / Math.PI], k * 4);
      const t = (s + 1) % S;
      // The lining ends in the dark behind the neck.
      if (r < rows - 1 && !(inner && x[1] < -0.34)) index.push(k, r * S + t, k + S, r * S + t, (r + 1) * S + t, k + S);
    }
  }
  const g = new BufferGeometry();
  g.setIndex(index);
  g.setAttribute('position', new BufferAttribute(at, 3));
  g.setAttribute('normal', new BufferAttribute(normal, 3));
  g.setAttribute('aInfo', new BufferAttribute(info, 4));
  return g;
}

export const cowl = (g: BufferGeometry, uniforms: Record<string, IUniform>) =>
  new Mesh(
    g,
    new ShaderMaterial({
      glslVersion: GLSL3, side: DoubleSide, uniforms,
      vertexShader: /* glsl */ `${SAFE}
        ${carry}
        in vec4 aInfo;
        out vec3 vWorld; out vec3 vN; out vec3 vIn; out vec4 vInfo; out vec3 vB; out vec3 vRest;
        void main() {
          /* It goes along with the head, less and less the lower it lies. */
          float along = 0.8 * smoothstep(-0.27, -0.06, position.y);
          vec3 q = EYES + 1.06 * mix(position, NECK + turned(position - NECK), along), n = unit(mix(normal, turned(normal), along));
          /* On the shoulders it rests on the cloak, whatever the cloak does there. */
          float low = 1.0 - smoothstep(1.17, 1.36, q.y), h = clamp((q.y - 0.03) / 1.36, 0.0, 1.0);
          vec2 axis = vec2(0.0, 0.035 * h * h), away = q.xz - axis;
          float a = angle(away.x / 1.08, away.y / 0.84);
          float over = length(cloak(a, h).xz - axis) + mix(0.017, 0.008, aInfo.w) - length(away);
          q.xz += unit(away) * 0.5 * (over + sqrt(over * over + 0.0004)) * low;
          /* Breath lifts the chest. */
          q.xz += n.xz * 0.0035 * (0.5 + 0.5 * sin(uGait.z * 1.5 - 0.5)) * low;
          q = carried(q);
          vRest = position; vIn = q; vInfo = aInfo;
          vWorld = (modelMatrix * vec4(q, 1.0)).xyz;
          vN = mat3(modelMatrix) * n;
          vB = mat3(modelMatrix) * unit(vec3(position.x, 0.0, position.z + 0.05) + 1e-4);
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
        }`,
      fragmentShader: /* glsl */ `${SAFE}
        ${light}
        uniform vec3 uWool, uLining;
        in vec4 vInfo; in vec3 vB; in vec3 vRest;
        void main() {
          vec3 N = unit(vN), V = unit(cameraPosition - vWorld), B = unit(vB);
          float inside = smoothstep(0.62, 0.80, vInfo.w), down = vInfo.y;
          vec3 weave = texture(uNoise, vec2(vInfo.x * 1.4, down * 2.0)).rgb, fine = texture(uNoise, vInfo.xy * 7.0).rgb;
          N = unit(N + vec3(weave.r - 0.5, weave.g - 0.5, 0.0) * 0.22 * (1.0 - 0.6 * inside));
          vec3 wool = mix(vec3(0.085, 0.090, 0.118), vec3(0.120, 0.120, 0.145), weave.b) * uWool * (0.88 + 0.24 * fine.b);
          /* By daylight the red is an old one: next to a small face a bright one would be all one sees. */
          vec3 silk = mix(vec3(0.120, 0.021, 0.021), vec3(0.170, 0.034, 0.030), weave.b) * uLining;
          vec3 albedo = mix(wool, silk, inside);
          /* The seam of the rim, in gold thread; from afar it is only a warmer line. */
          float px = fwidth(down) + 1e-5, seam = (1.0 - smoothstep(0.0, px + 0.0012, abs(down - 0.0085))) * (1.0 - inside) * min(1.0, 0.0030 / px);
          albedo = mix(albedo, vec3(0.56, 0.37, 0.17), seam * 0.75 * mix(0.65, step(0.32, fract(vInfo.x / 0.0085)), 1.0 - smoothstep(0.001, 0.003, px)));
          float ao = vInfo.z;
          vec3 E = atmosphere(vec3(0.0, 1.0, 0.0)) * (0.5 + 0.5 * N.y) * 1.2;
          E += atmosphere(unit(vec3(N.x + 0.4 * B.x, 0.04, N.z + 0.4 * B.z) + 1e-4)) * 1.35 * (1.0 - 0.4 * abs(N.y));
          E *= mix(0.35 + 0.65 * ao, 0.80 * ao, inside) * uAmbient;
          float day = smoothstep(0.35, 1.0, uDawn), nl = dot(N, uSunDir);
          float outside = sat(nl * 0.92 + 0.08) * smoothstep(-0.10, 0.35, dot(B, uSunDir) + 0.7 * max(0.0, N.y));
          float in_ = sat(nl) * sunlit() / max(uAmbient, 1e-3);
          E += mix(outside * mix(0.55, 1.0, ao), in_, inside) * day * uAmbient * vec3(1.55, 1.06, 0.74);
          E += lampLight(vWorld, N) * 0.9 * mix(1.0, ao, inside);
          /* Behind the neck there is no bottom to be seen. */
          float deep = inside * (1.0 - smoothstep(-0.19, -0.075, vRest.y)) * (1.0 - smoothstep(-0.02, 0.045, vRest.z));
          E *= 1.0 - 0.93 * deep;
          vec3 c = albedo * E;
          float rim = pow(1.0 - sat(abs(dot(N, V))), 3.0) * (1.0 - inside);
          c += rim * ao * (atmosphere(unit(reflect(-V, B) * vec3(1.0, 0.5, 1.0) + vec3(0.0, 0.02, 0.0))) * uAmbient * 0.12 + lampLight(vWorld, B) * 0.04);
          show(c);
        }`,
    }),
  );
