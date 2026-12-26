import {
  BufferAttribute, DataTexture, DynamicDrawUsage, GLSL3, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh, RGFormat, ShaderMaterial,
  UnsignedByteType,
} from 'three';
import { gpu } from '../core/gpu';
import { SAFE } from '../core/safe';
import { GLSL, uniforms } from '../core/shared';
import { paint } from '../world/script';

const { sqrt, min, max } = Math;
/** Pixels to a letter, letters to a row of the sheet, and how far the distance field reaches. */
const CELL = 96;
const COLS = 8;
const FAR = 14;

/** Squared distances to the nearest marked cell, one line at a time (Felzenszwalb and Huttenlocher). */
function reach(grid: Float64Array, n: number) {
  const f = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  const pass = (from: number, step: number) => {
    for (let i = 0; i < n; i++) f[i] = grid[from + i * step];
    let k = 0;
    v[0] = 0;
    z[0] = -1e20;
    z[1] = 1e20;
    for (let q = 1; q < n; q++) {
      let s = 0;
      do s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]);
      while (s <= z[k] && --k > -1);
      v[++k] = q;
      z[k] = s;
      z[k + 1] = 1e20;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
      while (z[k + 1] < q) k++;
      grid[from + q * step] = (q - v[k]) ** 2 + f[v[k]];
    }
  };
  for (let x = 0; x < n; x++) pass(x, n);
  for (let y = 0; y < n; y++) pass(y * n, 1);
  return grid;
}

/**
 * Letters as black, wet ink that stands upright on the water. Every one of them
 * is there twice, as the sign nobody can read and as what it means; between the
 * two its shape melts. All of them are drawn at once.
 */
export class Letters {
  mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private data = new Uint8Array(CELL * COLS * CELL * COLS * 2);
  private map: DataTexture;
  private at: InstancedBufferAttribute;
  private pose: InstancedBufferAttribute;
  private look: InstancedBufferAttribute;
  private n = 0;

  constructor(private most: number, layers: number) {
    const side = CELL * COLS;
    this.map = new DataTexture(this.data, side, side, RGFormat, UnsignedByteType);
    this.map.magFilter = LinearFilter;
    this.map.minFilter = LinearMipmapLinearFilter;
    this.map.generateMipmaps = true;
    this.map.anisotropy = 4;
    const g = new InstancedBufferGeometry();
    const pos: number[] = [];
    const idx: number[] = [];
    // Thin sheets one behind the other make a body of it.
    for (let i = 0; i < layers; i++) {
      const z = layers > 1 ? 1 - (2 * i) / (layers - 1) : 0;
      pos.push(-1, -1, z, 1, -1, z, 1, 1, z, -1, 1, z);
      idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    }
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setIndex(idx);
    const own = () => new InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(DynamicDrawUsage);
    g.setAttribute('aAt', (this.at = own()));
    g.setAttribute('aPose', (this.pose = own()));
    g.setAttribute('aLook', (this.look = own()));
    g.instanceCount = 0;
    this.mesh = new Mesh(g, new ShaderMaterial({
      glslVersion: GLSL3, side: 2, alphaToCoverage: gpu.samples, uniforms: uniforms({ uMap: { value: this.map } }),
      vertexShader: /* glsl */ `${SAFE}
        in vec4 aAt; /* where it stands, and its height */
        in vec4 aPose; /* turned away from the eye, leaning forward, rolled, squashed */
        in vec4 aLook; /* which letter, heat, light, how thick */
        out vec3 vWorld; out vec3 vRight; out vec3 vUp; out vec3 vFront; out vec2 vQ; out vec4 vLook; out float vLayer;
        void main() {
          float tall = aAt.w;
          vec3 p = vec3(position.xy * 0.6, position.z * 0.07 * aLook.w);
          float r = aPose.z, cr = cos(r), sr = sin(r);
          p.xy = vec2(p.x * cr - p.y * sr, p.x * sr + p.y * cr);
          p.x *= 1.0 + 0.55 * aPose.w; p.y = (p.y + 0.44) * (1.0 - aPose.w);
          float cl = cos(aPose.y), sl = sin(aPose.y);
          p.yz = vec2(p.y * cl - p.z * sl, p.y * sl + p.z * cl);
          vec2 to = cameraPosition.xz - aAt.xz;
          float a = angle(to.x, to.y) + aPose.x, c = cos(a), s = sin(a);
          mat3 m = mat3(vec3(c, 0.0, -s), vec3(0.0, 1.0, 0.0), vec3(s, 0.0, c));
          vRight = m * vec3(cr, sr, 0.0); vUp = m * vec3(-sr, cr * cl, sl); vFront = m * vec3(0.0, -sl, cl);
          vWorld = aAt.xyz + m * p * tall;
          vQ = position.xy; vLook = aLook; vLayer = position.z;
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        uniform sampler2D uMap;
        in vec3 vWorld; in vec3 vRight; in vec3 vUp; in vec3 vFront; in vec2 vQ; in vec4 vLook; in float vLayer; out vec4 outColor;
        const vec3 FIRE = vec3(1.0, 0.40, 0.11);
        float field(vec2 q) {
          float n = floor(vLook.x + 0.5);
          vec2 cell = vec2(mod(n, ${COLS}.0), floor(n / ${COLS}.0));
          vec2 uv = (cell + clamp(vec2(q.x, -q.y) * 0.5 + 0.5, 0.012, 0.988)) / ${COLS}.0;
          vec2 d = texture(uMap, uv).rg;
          /* A sign is only a few thin strokes: ink makes them swell. */
          return mix(d.g + 0.085, d.r + 0.05, smoothstep(0.0, 0.6, vLook.z));
        }
        void main() {
          /* The brush ran dry here and there. */
          float dry = (texture(uNoise, vQ * vec2(0.55, 0.16) + vLook.x * 0.31).b - 0.5) * 0.16 * (1.0 - vLook.z);
          float d = field(vQ) + dry - 0.5 - 0.13 * vLayer * vLayer;
          float soft = max(fwidth(d), 0.004);
          float a = smoothstep(-soft, soft, d);
          bool gone = vWorld.y < 0.0 || a < ${gpu.samples ? '0.04' : '0.42'};
          float e = 0.035;
          vec2 slope = vec2(field(vQ + vec2(e, 0.0)) - field(vQ - vec2(e, 0.0)), field(vQ + vec2(0.0, e)) - field(vQ - vec2(0.0, e)));
          vec3 V = unit(cameraPosition - vWorld);
          vec3 F = dot(vFront, V) < 0.0 ? -vFront : vFront;
          float rim = 1.0 - smoothstep(0.0, 0.20, d);
          /* The side of a stroke bends away like a drop does. */
          float steep = length(slope);
          vec3 O = -(vRight * slope.x + vUp * slope.y) / max(steep, 1e-4);
          float side = vLayer * (dot(vFront, V) < 0.0 ? -1.0 : 1.0);
          vec3 N = unit(mix(F, unit(O + F * (0.25 + 0.75 * side)), rim * sat(steep * 9.0)));
          N = unit(N + (texture(uNoise, vQ * 0.23 + vLook.x * 0.17 + vWorld.y * 0.05).rgb - 0.5) * 0.18);
          vec3 R = reflect(-V, N); R.y = abs(R.y);
          float fresnel = 0.05 + 0.95 * pow(1.0 - sat(dot(N, V)), 4.0);
          vec3 c = vec3(0.012, 0.014, 0.020) * skyTint() + atmosphere(R) * (fresnel * 0.9 + 0.035) + lampLight(vWorld, N) * vec3(0.03);
          vec3 h = unit(unit(uLamp - vWorld) + V);
          c += uLampColor * pow(sat(dot(N, h)), 60.0) * 1.2 * uLampPower / (1.0 + dot(uLamp - vWorld, uLamp - vWorld) * 0.25);
          c = develop(c, vWorld);
          /* An ember lies in every one that has not been undone; it flares up before a leap. */
          float beat = 0.85 + 0.15 * sin(uTime * 23.0 + vLook.x);
          c += FIRE * (0.020 * (1.0 - smoothstep(0.0, 0.75, vWorld.y)) + rim * 2.6 * vLook.y * beat + vLook.y * vLook.y * 0.7 * beat) * (1.0 - vLook.z);
          vec3 light = develop(uLampColor * vec3(1.0, 0.97, 0.90), vWorld) * (1.15 + 1.1 * smoothstep(0.0, 0.25, d));
          c = mix(c, light, smoothstep(0.0, 0.5, vLook.z));
          outColor = vec4(applyFog(c, vWorld, cameraPosition), a);
          if (gone) discard;
        }`,
    }));
    this.mesh.frustumCulled = false;
  }

  /** Write the letters that are going to be needed; returns the place of each on the sheet. */
  write(letters: string[]) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = CELL;
    const c = canvas.getContext('2d', { willReadFrequently: true })!;
    const cells = CELL * CELL;
    letters.slice(0, COLS * COLS).forEach((ch, n) => {
      c.globalCompositeOperation = 'copy';
      c.fillStyle = '#000';
      c.fillRect(0, 0, CELL, CELL);
      c.globalCompositeOperation = 'lighter';
      paint(c, 0, 0, CELL, CELL, { lines: [ch], vertical: true, size: 0.72 });
      const px = c.getImageData(0, 0, CELL, CELL).data;
      for (const q of [0, 1]) {
        const [out, inn] = [new Float64Array(cells), new Float64Array(cells)];
        for (let i = 0; i < cells; i++) {
          const on = px[i * 4 + q] / 255;
          // The grey of an edge says where within its pixel it runs.
          out[i] = on > 0.5 ? max(0, 0.5 - on) ** 2 : on > 0 ? (0.5 - on) ** 2 : 1e12;
          inn[i] = on < 0.5 ? 0 : on < 1 ? (on - 0.5) ** 2 : 1e12;
        }
        reach(out, CELL);
        reach(inn, CELL);
        const [ox, oy] = [(n % COLS) * CELL, Math.floor(n / COLS) * CELL];
        for (let i = 0; i < cells; i++) {
          const d = sqrt(inn[i]) - sqrt(out[i]);
          this.data[((oy + Math.floor(i / CELL)) * CELL * COLS + ox + (i % CELL)) * 2 + q] = max(0, min(255, 127.5 + (d / FAR) * 127.5));
        }
      }
    });
    this.map.needsUpdate = true;
  }

  begin() {
    this.n = 0;
  }
  /** `turn` away from the eye, `lean` forward, `roll`, `squash`; `heat` before a leap, `light` once it is free. */
  add(ch: number, x: number, y: number, z: number, tall: number, turn = 0, lean = 0, roll = 0, squash = 0, heat = 0, light = 0, thick = 1) {
    if (this.n >= this.most || tall < 0.01) return;
    this.at.setXYZW(this.n, x, y, z, tall);
    this.pose.setXYZW(this.n, turn, lean, roll, squash);
    this.look.setXYZW(this.n++, ch, heat, light, thick);
  }
  end() {
    this.mesh.geometry.instanceCount = this.n;
    this.at.needsUpdate = this.pose.needsUpdate = this.look.needsUpdate = true;
  }
}
