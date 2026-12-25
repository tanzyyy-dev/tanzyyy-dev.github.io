import { BufferGeometry, GLSL3, Group, Mesh, ShaderMaterial, Vector3, type IUniform } from 'three';
import type { Player } from '../core/player';
import { GLSL } from '../core/shared';
import { Small } from '../face/small';
import { EYES } from '../face/worn';
import { shape, type Figure } from '../world/figure';
import { OPEN_AIR } from '../world/loose';
import { ARM, SOLID, sew } from './cut';
import { FIRST, clothOf, tintOf, type Form, type Fringe, type Looks, type Mien } from './me';
import { comb, skull, type Skull, type Tresses } from './tresses';

const KIND: Record<Looks['wear'], number> = { cloak: 0, down: 1, robe: 2, haori: 3, dress: 4 };
const v3 = (v: readonly number[]) => `vec3(${v.map((q) => q.toFixed(4)).join(', ')})`;

/** Whatever the visitor wears instead of the hood: a whole head, hair, and clothes with sleeves. */
export class Outfit {
  group = new Group();
  private gown: Mesh<BufferGeometry, ShaderMaterial>;
  private kind = { value: 0 };
  private cloth = new Vector3();
  private line = new Vector3();
  private closet = new Map<string, Promise<BufferGeometry>>();
  private styles = new Map<string, Tresses>();
  private far: Skull;
  private turn = 0;
  now: Looks = { ...FIRST };

  static async load(figure: Figure, coarse: boolean) {
    return new Outfit(figure, await Small.load(true), coarse);
  }
  private constructor(private figure: Figure, private head: Small, private coarse: boolean) {
    const moves = figure.moves;
    head.wear(moves);
    const { far, cap } = skull(head.data.at, head.data.tri, head.locks);
    this.far = far;
    head.crown(cap);
    this.gown = new Mesh(new BufferGeometry(), gown({ ...moves, uKind: this.kind, uCloth: { value: this.cloth }, uLine: { value: this.line } }));
    this.gown.frustumCulled = false;
    this.group.add(this.gown, head.group);
    this.group.visible = false;
  }

  /** False if something else was wished for in the meantime. */
  async dress(to: Looks, wait: () => Promise<unknown> = () => new Promise((r) => setTimeout(r, 0))) {
    const turn = ++this.turn;
    let g: BufferGeometry | null = null;
    if (to.wear !== 'cloak') {
      const { wear } = to;
      let made = this.closet.get(wear);
      if (!made) this.closet.set(wear, (made = sew(wear, this.coarse ? 0.0155 : 0.0115, wait)));
      g = await made;
      if (turn !== this.turn) return false;
    }
    if (to.wear !== 'cloak') this.style(to);
    this.now = { ...to };
    if (g) this.gown.geometry = g;
    this.kind.value = KIND[to.wear];
    const [cloth, line] = clothOf(to);
    this.cloth.set(...cloth);
    this.line.set(...line);
    this.group.visible = to.wear !== 'cloak';
    this.figure.don(to.wear === 'cloak' ? 'hood' : to.wear === 'down' ? 'cloak' : 'none', cloth, line);
    return true;
  }
  private combed = '';
  private style(to: Looks) {
    const { hair, wear } = to;
    this.head.tint.set(...tintOf(to));
    const key = `${hair} ${wear}`;
    if (key === this.combed) return;
    this.combed = key;
    let t = this.styles.get(key);
    // From the head into the figure and its clothes, and back again.
    const solid: Skull = ([x, y, z]) => SOLID[wear](x * 1.06, EYES.y + y * 1.06, EYES.z + z * 1.06) / 1.06;
    if (!t) this.styles.set(key, (t = comb(hair, this.head.locks, this.far, solid, this.coarse ? 1.7 : 1)));
    this.head.comb(t);
  }
  rest(seconds: number) {
    this.head.rest(seconds);
  }
  mould(form: Form | undefined) {
    this.head.mould(form);
  }
  fringe(kind: Fringe | null) {
    this.head.fringe(kind);
  }
  feel(mien: Mien | null, held: boolean) {
    this.head.feel(mien, held);
  }
  update(dt: number, time: number, p: Player, eye: Vector3) {
    if (this.group.visible) this.head.update(dt, time, p, eye);
  }
}

function gown(uniforms: Record<string, IUniform>) {
  return new ShaderMaterial({
    glslVersion: GLSL3, uniforms,
    vertexShader: /* glsl */ `
      #define PI 3.14159265359
      ${shape}
      uniform int uKind;
      in vec3 aCloth; in vec3 aArm;
      out vec3 vWorld; out vec3 vN; out vec3 vRest; out vec3 vWay; out vec3 vCloth; out vec3 vB; flat out float vSide;
      const vec3 S = ${v3(ARM[0])}, E = ${v3(ARM[1])};
      void tilt(inout vec3 p, vec3 c, float a) { float k = cos(a), s = sin(a); vec3 q = p - c; p = c + vec3(q.x, q.y * k + q.z * s, q.z * k - q.y * s); }
      void lift(inout vec3 p, vec3 c, float a) { float k = cos(a), s = sin(a); vec3 q = p - c; p = c + vec3(q.x * k - q.y * s, q.x * s + q.y * k, q.z); }
      /* The arms swing against the step, bend in a run, and spread in the air. */
      vec3 swung(vec3 p) {
        float side = aArm.x, go = min(1.0, uGait.y * 0.45), air = min(1.0, abs(uPose.y) * 1.6), run = smoothstep(3.0, 7.0, uGait.y) * (1.0 - 0.8 * air);
        float swing = side * sin(uGait.x * PI) * go * (0.30 + 0.12 * run) * (1.0 - 0.6 * air) + 0.012 * sin(uGait.z * 1.5 + side);
        float up = max(uPose.y, 0.0), down = max(-uPose.y, 0.0);
        vec3 rest = p;
        tilt(p, vec3(side * E.x, E.yz), aArm.y * (0.04 + 0.80 * run + 0.18 * up + 0.5 * max(0.0, swing)));
        tilt(p, vec3(side * S.x, S.yz), swing + 0.12 * run);
        lift(p, vec3(side * S.x, S.yz), side * (0.04 + 0.62 * up + 0.20 * down + 0.10 * run + 0.10 * uPose.z));
        /* Slack cloth goes on hanging. */
        float slack = aArm.z;
        p = mix(p, vec3(p.x, p.y, mix(p.z, rest.z, 0.35)), slack);
        p.xz += uLag * slack * 0.55;
        return p;
      }
      /* Skirts do what the cloak does. */
      vec3 hung(vec3 p) {
        float h = clamp(p.y / 1.36, 0.0, 1.0), a = atan(p.x, p.z + 0.03);
        float loose = pow(1.0 - smoothstep(0.0, 0.80, h), 1.15) * smoothstep(0.0, 0.2, 0.80 - h);
        float speed = uGait.y, step = uGait.x * PI;
        float left = bell(wrapPi(a - 0.42), 0.55) * max(0.0, sin(step)), right = bell(wrapPi(a + 0.42), 0.55) * max(0.0, -sin(step));
        p.xz += normalize(p.xz + 1e-4) * (left + right) * bell(h - 0.30, 0.24) * 0.075 * min(1.0, speed * 0.6);
        p.xz += uLag * loose * (1.0 + 0.25 * sin(a * 3.0 + uGait.z * 2.0));
        float up = max(uPose.y, 0.0), down = max(-uPose.y, 0.0);
        p.xz *= 1.0 + loose * (0.55 * up - 0.20 * down + 0.28 * uPose.z) * (1.0 + 0.18 * sin(a * 5.0 + uGait.z * 9.0));
        p.y += loose * up * (0.26 + 0.06 * sin(a * 4.0 + uGait.z * 11.0));
        p.xz += vec2(sin(uGait.z * 1.7 + h * 3.0), cos(uGait.z * 1.3 + h * 4.0)) * loose * (0.004 + 0.05 * uWind);
        p.y += loose * loose * 0.020 * min(speed, 4.0) * (0.5 - 0.5 * cos(a));
        return p;
      }
      vec3 moved(vec3 p) { return carried(abs(aArm.x) > 0.5 ? swung(p) : uKind == 1 ? p : hung(p)); }
      void main() {
        vec3 p = moved(position);
        /* Two steps along the cloth tell where it faces now. */
        vec3 t = normalize(abs(normal.y) < 0.9 ? cross(vec3(0.0, 1.0, 0.0), normal) : cross(vec3(1.0, 0.0, 0.0), normal)), b = cross(normal, t);
        vec3 n = cross(moved(position + t * 0.01) - p, moved(position + b * 0.01) - p);
        vWorld = (modelMatrix * vec4(p, 1.0)).xyz;
        vN = mat3(modelMatrix) * normalize(n + normal * 1e-7);
        vB = mat3(modelMatrix) * normalize(vec3(position.x - aArm.x * 0.13, 0.0, position.z + 0.04) + 1e-4);
        vRest = position; vWay = normal; vCloth = aCloth; vSide = aArm.x;
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL}
      ${OPEN_AIR}
      uniform float uAmbient, uShow; uniform vec4 uGait; uniform int uKind; uniform vec3 uCloth, uLine, uTone;
      in vec3 vWorld; in vec3 vN; in vec3 vRest; in vec3 vWay; in vec3 vCloth; in vec3 vB; flat in float vSide; out vec4 outColor;
      const float TURN = 6.2831853;
      float edge(float d) { float w = fwidth(d) * 0.8 + 1e-5; return smoothstep(w, -w, d); }
      const vec3 W = ${v3(ARM[2])}, E = ${v3(ARM[1])};
      void main() {
        if (uShow < 0.999 && hash12(floor(gl_FragCoord.xy)) > uShow) discard;
        vec3 N = normalize(vN), V = normalize(cameraPosition - vWorld), P = vRest;
        vec3 way = abs(vWay);
        bool sleeve = abs(vSide) > 0.5;
        vec2 q = way.y > max(way.x, way.z) ? P.xz : way.x > way.z ? P.zy : P.xy;
        vec4 wide = texture(uNoise, q * 0.9), fine = texture(uNoise, q * 9.0);
        float px = max(length(dFdx(P)), length(dFdy(P)));
        int stuff = int(vCloth.z + 0.5);
        float inside = step(0.5, vCloth.y), print = 0.0, silk = 0.0;
        float a = atan(P.x, P.z + 0.03), fore = dot(vec3(abs(P.x), P.yz) - E, W - E) / dot(W - E, W - E);
        vec3 ground = uCloth;
        if (stuff == 4) ground = mix(vec3(0.92), vec3(1.08), wide.b) * uCloth;
        else if (uKind == 2) {
          /* A band of waves round hem and cuffs, two lines beside the edge in front. */
          float h = P.y - 0.055, w = 0.5 + 0.5 * cos(a * 28.0);
          if (!sleeve && stuff == 0) {
            print = max(edge(abs(h - 0.105 - 0.020 * w) - 0.0045), edge(abs(h - 0.075 - 0.020 * w) - 0.0045));
            print = max(print, edge(abs(h - 0.018) - 0.013));
            float f = step(0.0, P.z) * step(P.y, 1.33);
            print = max(print, f * edge(abs(P.x - 0.052) - 0.0045));
            /* Knotted buttons as far as the waist. */
            vec2 c = vec2(P.x - 0.030, fract((P.y - 1.30) / 0.075 + 0.5) * 0.075 - 0.0375);
            print = max(print, f * step(0.96, P.y) * edge(length(c) - 0.0085));
            print = max(print, edge(abs(P.y - 1.406 + 0.25 * max(0.0, P.z)) - 0.0045) * step(1.37, P.y));
          } else if (stuff == 0) print = max(edge(abs(fore - 0.89) - 0.035), edge(abs(fore - 0.76) - 0.012));
        } else if (uKind == 3) {
          if (stuff == 1) { ground = uCloth * 0.42 + uLine * 0.05; print = 0.16 * smoothstep(0.3, 0.7, 0.5 + 0.5 * sin(P.x * 260.0)) * smoothstep(0.004, 0.001, px); }
          else if (stuff == 5) ground = uCloth * 0.30 + uLine * 0.10;
          else if (stuff == 2) { ground = P.y < 1.10 && P.z < 0.088 || P.z > 0.083 ? mix(uLine, vec3(0.46, 0.42, 0.35), 0.35) : vec3(0.40, 0.375, 0.325); silk = 0.5; }
          else {
            /* Grass and dew along the lower edge, and on the back the ring of seven stones. */
            float h = sleeve ? P.y - 0.565 : P.y - 0.455;
            float each = sleeve ? 0.055 : 0.052, u = (sleeve ? P.z : a * 0.27) / each, soft = px / each;
            float blades = 0.0;
            for (int i = 0; i < 3; i++) {
              float k = float(i), x = u * (1.0 + 0.37 * k) + k * 1.7, id = floor(x);
              float tall = 0.07 + 0.11 * hash12(vec2(id, k + 3.0)), bend = (hash12(vec2(id, k + 9.0)) - 0.5) * 0.9;
              float t = clamp(h / tall, 0.0, 1.0);
              blades = max(blades, smoothstep(soft, -soft, abs(fract(x) - 0.5 - bend * t * t * 0.8) - 0.050 * (1.0 - t)) * step(h, tall));
              vec2 dew = vec2((fract(x) - 0.5 - bend * 0.8) * each / (1.0 + 0.37 * k), h - tall - 0.008);
              blades = max(blades, smoothstep(px, -px, length(dew) - 0.0050));
            }
            print = blades * 0.85;
            if (!sleeve && P.z < -0.08) {
              vec2 c = vec2(P.x, P.y - 1.215);
              float r = length(c), g = atan(c.x, c.y), slab = abs(mod(g + TURN / 14.0, TURN / 7.0) - TURN / 14.0);
              print = max(print, edge(max(abs(r - 0.038) - 0.008, slab * r - 0.0125)));
              print = max(print, edge(r - 0.008));
            }
          }
        } else if (uKind == 4) {
          silk = 1.0;
          if (stuff == 2) ground = mix(uLine, vec3(0.46, 0.42, 0.35), 0.35);
          else {
            /* The cloth grows darker towards the ground, and there the last stars are. */
            float low = sleeve ? smoothstep(0.55, 1.5, fore) : smoothstep(0.75, 0.05, P.y);
            ground = mix(uCloth * mix(1.25, 0.72, smoothstep(0.2, 0.6, uCloth.g)) + 0.02, uCloth * 0.62, low);
            vec2 s = (sleeve ? vec2(atan(abs(P.x) - W.x, P.z) * 0.05, P.y) : vec2(a * 0.24, P.y)) * 34.0;
            vec2 id = floor(s), c = fract(s) - 0.5;
            vec2 r = hash22(id);
            float size = 0.05 + 0.13 * r.x * r.x;
            c -= (r - 0.5) * 0.6;
            float star = edge(length(c) - size) + 0.6 * edge(min(abs(c.x), abs(c.y)) * 9.0 + length(c) - size * 2.1);
            print = min(1.0, star) * step(hash12(id + 7.0), low * low * 0.62) * smoothstep(0.022, 0.008, px * 1.0);
          }
        }
        print *= 1.0 - inside;
        vec3 albedo = mix(ground * (1.0 + 0.5 * (wide.b - 0.5)), uKind == 4 && stuff == 0 ? vec3(0.62, 0.56, 0.44) : uLine, print);
        if (stuff != 3) {
          albedo = mix(albedo, uLine * 0.6 + ground * 0.15, inside * (uKind == 2 ? 0.8 : 0.6));
          /* The weave. */
          float close = smoothstep(0.0022, 0.0005, px);
          vec2 thread = q * 900.0;
          albedo *= mix(1.0, 0.86 + 0.26 * (0.5 + 0.5 * sin(thread.x) * sin(thread.y)), close * (1.0 - 0.7 * silk)) * (1.0 + 0.24 * (fine.b - 0.5));
          float damp = uGait.w * (1.0 - smoothstep(0.02, 0.36, P.y)) * (sleeve ? 0.0 : 1.0);
          albedo *= 1.0 - 0.6 * damp;
        } else albedo = uTone * vec3(0.40, 0.250, 0.190) * (0.94 + 0.12 * wide.b) * mix(vec3(1.0, 0.86, 0.82), vec3(1.0), smoothstep(0.70, 0.79, P.y));
        vec3 T = normalize(cross(vec3(0.0, 1.0, 0.02), N)), B = cross(N, T);
        vec2 slope = stuff == 3 ? vec2(0.0) : (wide.rg - 0.5) * 0.35 * (1.0 - 0.4 * silk) + (fine.rg - 0.5) * 0.16;
        vec3 n = normalize(N - T * slope.x - B * slope.y);
        float free = vCloth.x;
        float aloft = mix(0.45, 1.0, smoothstep(0.0, 0.7, P.y));
        float day = smoothstep(0.35, 1.0, uDawn) * (1.0 - uEclipse.x);
        /* The body stands in its own shade. */
        float turned = smoothstep(-0.25, 0.30, dot(normalize(vB), uSunDir) + 0.6 * max(0.0, n.y));
        vec3 E1 = openSky(n) * free * aloft + openSun(n) * 0.72 * (1.0 - uEclipse.x) * turned * smoothstep(0.1, 0.55, free);
        if (stuff == 3) E1 += vec3(0.10, 0.035, 0.02) * day * free;
        E1 = E1 * uAmbient + lampLight(vWorld, n) * 0.9;
        E1 *= 1.0 - 0.55 * inside;
        vec3 c = albedo * E1;
        vec3 R = reflect(-V, n);
        float F = pow(1.0 - sat(dot(V, n)), 4.0);
        vec3 mirror = atmosphere(vec3(R.x, abs(R.y), R.z)) * uAmbient * free * aloft;
        c += mirror * (0.010 + 0.14 * F + silk * (0.030 + 0.25 * F)) * (1.0 - 0.7 * inside);
        c += silk * vec3(2.2, 1.3, 0.8) * day * uAmbient * pow(sat(dot(R, uSunDir)), 14.0) * 0.09 * turned * free;
        outColor = vec4(develop(applyFog(c, vWorld, cameraPosition), vWorld), 1.0);
      }`,
  });
}
