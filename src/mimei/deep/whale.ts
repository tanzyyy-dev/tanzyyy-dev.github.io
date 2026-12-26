import { BufferAttribute, CanvasTexture, GLSL3, Group, Mesh, ShaderMaterial, Vector3, type BufferGeometry } from 'three';
import { mix } from '../core/director';
import { SAFE } from '../core/safe';
import { GLSL, uniforms } from '../core/shared';
import type { Stage } from '../stage';
import { carve, egg, geometry, open, smin, type P } from '../world/carve';
import { course } from './place';
import { WATER, glows } from './water';

const { max, min, hypot, sin, abs, PI } = Math;
/** Nose at +z, 13 m to either end. */
export const LONG = 26;

/** Height of its middle, and how thick it is, along the body. */
const spine = (z: number) => (z < -2 ? 0.02 * (z + 2) ** 2 * 0.35 : -0.012 * (z + 2) ** 2 * 0.3);
function thick(z: number) {
  const t = (z + 13) / 26;
  if (t < 0 || t > 1) return 0;
  const tail = min(1, t / 0.62);
  return 2.65 * (0.115 + 0.885 * tail ** 1.75) * Math.sqrt(max(0, 1 - max(0, (t - 0.60) / 0.40) ** 2.6));
}
export function whale(x: number, y: number, z: number): number {
  const p: P = [abs(x), y, z];
  const r = max(0.001, thick(z));
  const cy = y - spine(z);
  // Flat on top of the head, full at the throat.
  let d = (hypot(x / (r * 1.0), cy / (r * (cy < 0 ? 1.06 : 0.88))) - 1) * r * 0.82;
  d = max(d, abs(z) - 13);
  // Flukes lie flat; the arms are long, knobbed and hang a little.
  const sweep = -12.4 - 0.34 * p[0] - 0.02 * p[0] ** 2;
  d = smin(d, egg([p[0], y - spine(-12.6) + 0.05 * p[0], z - sweep], [1.5, 0, 0], [2.35, 0.17, 0.82]), 0.7);
  const u = max(0, p[0] - 1.9);
  d = smin(d, egg([p[0], y + 0.9 + 0.36 * u, z - 5.6 + 0.62 * u + 0.05 * sin(p[0] * 4)], [3.9, 0, 0], [2.9, 0.19, 0.72]), 0.7);
  return smin(d, egg([x, cy, z], [0, 1.45, -4.6], [0.12, 0.62, 0.75]), 0.45);
}

/** A whale that wears the night: its stars are the way the visitor has walked. */
export class Whale {
  group = new Group();
  shown = 0;
  /** Seconds along its course. */
  t = 0;
  /** Metres above its course: over the gates, when it is seen for the first time. */
  lift = 0;
  p = new Vector3();
  heading = 0;
  pitch = 0;
  private own = uniforms({ ...glows, uWay: { value: null as unknown }, uShown: { value: 0 }, uBeat: { value: 0 }, uAwake: { value: 0 } });
  private beat = 0;

  constructor(private s: Stage) {}

  async build(coarse: boolean, wait: () => Promise<unknown>) {
    const { pos, idx } = carve(whale, [-7.2, -3.4, -15.2], [7.2, 3.2, 13.4], coarse ? 0.34 : 0.24);
    await wait();
    const g: BufferGeometry = geometry(pos, idx, { aShade: { size: 2, of: (x, y, z, n) => [0.3 + 0.7 * open(whale, x, y, z, n, [0.4, 1, 2]), 0] } }, whale, 0.06);
    await wait();
    this.own.uWay.value = this.constellation();
    const mesh = new Mesh(g, new ShaderMaterial({
      glslVersion: GLSL3, uniforms: this.own,
      vertexShader: /* glsl */ `${SAFE}
        uniform float uBeat;
        in vec2 aShade; out vec3 vWorld; out vec3 vN; out vec3 vP; out float vOpen;
        /* The stroke runs from the head to the flukes and grows on the way. */
        float lift(float z) { float k = 1.0 - smoothstep(-14.0, 7.0, z); return sin(uBeat + z * 0.17) * k * k * 1.75; }
        void main() {
          vec3 p = position;
          float s = (lift(p.z + 0.2) - lift(p.z - 0.2)) / 0.4;
          float c = 1.0 / sqrt(1.0 + s * s);
          vec3 n = vec3(normal.x, normal.y * c - normal.z * s * c, normal.z * c + normal.y * s * c);
          p.y += lift(p.z);
          /* The arms row slowly. */
          float u = max(0.0, abs(p.x) - 1.9) * smoothstep(1.4, 3.0, p.z);
          p.y += sin(uBeat * 0.5 + 1.0) * u * u * 0.055; p.z -= cos(uBeat * 0.5) * u * 0.12;
          vP = position; vOpen = aShade.x;
          vec4 w = modelMatrix * vec4(p, 1.0);
          vWorld = w.xyz; vN = mat3(modelMatrix) * n;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        ${WATER}
        uniform sampler2D uWay; uniform float uShown; uniform float uAwake;
        in vec3 vWorld; in vec3 vN; in vec3 vP; in float vOpen; out vec4 outColor;
        float stars(vec2 q, float k, float rare) {
          vec2 id = floor(q * k), f = fract(q * k) - 0.5; vec2 h = hash22(id + k);
          float on = step(rare, hash12(id * 1.7 + 5.0));
          float tw = 0.7 + 0.3 * sin(uTime * (0.8 + h.x * 2.0) + h.y * 40.0);
          return on * (1.0 - smoothstep(0.0, 0.16, length(f - (h - 0.5) * 0.6))) * tw;
        }
        void main() {
          vec3 N = unit(vN), V = unit(cameraPosition - vWorld);
          vec4 wide = texture(uNoise, vP.zy * 0.05), near = texture(uNoise, vP.zy * 0.23);
          float belly = 1.0 - smoothstep(-1.1, -0.35, vP.y - 0.25 * wide.b + (vP.z < 0.0 ? 0.03 * vP.z : 0.0));
          vec3 albedo = mix(vec3(0.030, 0.040, 0.058), vec3(0.23, 0.25, 0.27), belly) * (0.75 + 0.5 * near.b);
          /* Pleats of the throat. */
          float pleat = belly * smoothstep(-1.0, 3.0, vP.z) * (1.0 - smoothstep(11.0, 12.6, vP.z));
          albedo *= 1.0 - 0.55 * pleat * (1.0 - smoothstep(0.0, 0.35, abs(fract(angle(vP.x, -vP.y) * 6.5) - 0.5)));
          vec3 c = albedo * waterLight(vWorld, N) * vOpen * 1.5;
          float rim = pow(1.0 - sat(dot(N, V)), 3.0);
          c += vec3(0.05, 0.17, 0.22) * rim * (0.4 + 0.6 * sat(N.y * 0.5 + 0.5));
          /* The visitor's way over the flank, and stars wherever nobody has walked. */
          vec2 uv = vec2((vP.z + 9.5) / 21.0, (vP.y + 2.0) / 3.9);
          vec4 way = texture(uWay, uv) * (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0 ? 1.0 : 0.0);
          float side = smoothstep(0.15, 0.55, abs(vN.x));
          float back = 1.0 - belly;
          vec3 night = vec3(0.62, 0.86, 1.0) * way.r * (0.55 + 0.75 * (1.0 - smoothstep(0.0, 0.35, abs(fract(uv.x * 0.8 - uTime * 0.045) - 0.5)))) * side;
          night += vec3(1.0, 0.90, 0.72) * way.g * 2.6 * side;
          /* On top one looks at them from above. */
          float flat1 = step(0.75, abs(vN.y));
          vec2 sky = mix(vP.zy + sign(vP.x) * 7.3, vP.zx + 31.0, flat1);
          night += vec3(0.75, 0.88, 1.0) * (stars(sky, 1.5, 0.78) * 1.5 + stars(sky, 3.7, 0.72) * 0.55) * back;
          c += night * (0.25 + 0.75 * uAwake) * uShown;
          /* A small calm eye. */
          float eye = length((vec3(abs(vP.x), vP.y, vP.z) - vec3(1.95, -0.62, 7.9)) * vec3(0.4, 1.0, 1.0));
          c = mix(c, vec3(0.004), 1.0 - smoothstep(0.13, 0.17, eye)); c += vec3(0.55, 0.75, 0.80) * (1.0 - smoothstep(0.02, 0.05, length(vec2(eye) - 0.055))) * 0.25 * step(eye, 0.12);
          float d = distance(vWorld, cameraPosition);
          vec3 far = applyFog(c, vWorld, cameraPosition) + night * uShown * exp(-d * 0.016) * (1.0 - exp(-d * 0.034)) * 0.8;
          /* It comes out of the dark, and goes back into it. */
          outColor = vec4(develop(mix(abyss(unit(vWorld - cameraPosition)), far, uShown), vWorld), 1.0);
        }`,
    }));
    mesh.frustumCulled = false;
    this.group.add(mesh);
    this.group.visible = false;
  }

  /** The walked way as light, the seven places as stars: the plan laid along the flank. */
  private constellation() {
    const [w, h] = [1024, 256];
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const g = c.getContext('2d')!;
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    const at = (x: number, z: number): [number, number] => [w * (0.5 + (z - 10) / 196), h * (0.5 + x / 176)];
    const { path } = this.s.save;
    g.lineJoin = g.lineCap = 'round';
    g.globalCompositeOperation = 'lighter';
    for (const [wide, ink] of [[9, 0.12], [2.4, 0.75]]) {
      g.strokeStyle = `rgba(255,0,0,${ink})`;
      g.lineWidth = wide;
      g.beginPath();
      for (let i = 0; i < path.length; i += 3) {
        const jump = !i || hypot(path[i] - path[i - 3], path[i + 1] - path[i - 2]) > 6;
        g[jump ? 'moveTo' : 'lineTo'](...at(path[i], path[i + 1]));
      }
      g.stroke();
    }
    for (let k = 0; k < 7; k++) {
      const a = (k * PI * 2) / 7;
      const [x, y] = at(Math.sin(a) * 66, Math.cos(a) * 66);
      const shine = g.createRadialGradient(x, y, 0, x, y, 13);
      shine.addColorStop(0, 'rgba(0,255,0,1)');
      shine.addColorStop(0.25, 'rgba(0,255,0,0.45)');
      shine.addColorStop(1, 'rgba(0,255,0,0)');
      g.fillStyle = shine;
      g.fillRect(x - 13, y - 13, 26, 26);
    }
    const t = new CanvasTexture(c);
    t.generateMipmaps = true;
    t.anisotropy = 4;
    return t;
  }

  update(dt: number) {
    this.t += dt;
    const q = course(this.t);
    this.p.set(q.x, q.y + this.lift, q.z);
    [this.heading, this.pitch] = [q.heading, q.pitch];
    const { group, own } = this;
    group.visible = this.shown > 0.003;
    group.position.copy(this.p);
    group.rotation.set(-q.pitch, q.heading, 0.10, 'YXZ');
    this.beat += dt * 0.95;
    own.uBeat.value = this.beat;
    own.uShown.value = this.shown;
    own.uAwake.value += (this.shown - own.uAwake.value) * (1 - Math.exp(-dt * 0.4));
    const g = glows.uGlowAt.value[3];
    g.set(this.p.x, this.p.y - 3, this.p.z, 0.8 * this.shown);
    glows.uGlowHue.value[3].setRGB(0.35, 0.55, 0.75);
  }

  /** The place on its back where one sits, `along` metres towards the head. */
  seat(along: number, out: Vector3) {
    this.group.updateMatrixWorld();
    let y = 3;
    while (y > 0 && whale(0, y, along) > 0) y -= 0.02;
    const k = Math.min(1, max(0, (7 - along) / 21));
    const e = k * k * (3 - 2 * k);
    return out.set(0, y + sin(this.beat + along * 0.17) * e * e * 1.75, along).applyMatrix4(this.group.matrixWorld);
  }
  /** Distance of a point from its body, roughly. */
  distance(x: number, y: number, z: number) {
    const q = local.set(x, y, z);
    this.group.updateMatrixWorld();
    this.group.worldToLocal(q);
    return hypot(q.x, q.y, max(0, abs(q.z) - 9)) - mix(2.4, 1.2, min(1, abs(q.z) / 9));
  }
}
const local = new Vector3();
