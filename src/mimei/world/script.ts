import {
  BufferAttribute, BufferGeometry, CanvasTexture, CustomBlending, DoubleSide, GLSL3, LinearFilter, LinearMipmapLinearFilter, Mesh, NoColorSpace, OneFactor,
  OneMinusSrcAlphaFactor, ShaderMaterial,
} from 'three';
import { SAFE } from '../core/safe';
import { GLSL, uniforms } from '../core/shared';
import type { Lang, Text } from '../ui/text';
import { START, axisAngle, onAxis } from './plan';
import { mulberry } from './kit';

export const FONT = "'Mimei Mincho', 'Hiragino Mincho ProN', 'Yu Mincho', serif";

/**
 * The writing of this place. Every character of the real text always maps to
 * the same sign, so it is a cipher, not decoration: a few strokes on a lattice,
 * drawn with one even line.
 */
function sign(c: CanvasRenderingContext2D, code: number, x: number, y: number, size: number) {
  // ワ would come out as a plain cross, which already means something: it takes the sign of ガ, which is never written here.
  const r = mulberry((code === 0x30ef ? 0x30ac : code) * 2654435761);
  const u = size / 6;
  c.save();
  c.translate(x, y);
  c.lineWidth = size * 0.085;
  c.lineCap = 'butt';
  c.beginPath();
  const spine = r();
  if (spine < 0.72) {
    const sx = [-1, 0, 1][Math.floor(r() * 3)] * u;
    c.moveTo(sx, -2.4 * u);
    c.lineTo(sx, 2.4 * u);
  } else {
    c.moveTo(1.6 * u, 0);
    c.arc(0, 0, 1.6 * u, 0, Math.PI * 2);
  }
  const strokes = 2 + Math.floor(r() * 2);
  for (let i = 0; i < strokes; i++) {
    const kind = Math.floor(r() * 5);
    const yy = [-2, -1, 0, 1, 2][Math.floor(r() * 5)] * u;
    if (kind === 0) {
      c.moveTo(-2 * u, yy);
      c.lineTo(2 * u, yy);
    } else if (kind === 1) {
      const side = r() < 0.5 ? -1 : 1;
      c.moveTo(0, yy);
      c.lineTo(side * 2 * u, yy);
    } else if (kind === 2) {
      const from = r() < 0.5 ? 0 : Math.PI;
      const o = Math.abs(yy) > u * 1.5 ? yy * 0.5 : yy;
      c.moveTo(Math.cos(from) * 1.5 * u, o + Math.sin(from) * 1.5 * u);
      c.arc(0, o, 1.5 * u, from, from + Math.PI);
    } else if (kind === 3) {
      const d = r() < 0.5 ? -1 : 1;
      c.moveTo(-1.8 * u * d, yy - 0.9 * u);
      c.lineTo(1.8 * u * d, yy + 0.9 * u);
    } else {
      const px = (r() < 0.5 ? -1 : 1) * 1.7 * u;
      c.moveTo(px + 0.32 * u, yy);
      c.arc(px, yy, 0.32 * u, 0, Math.PI * 2);
    }
  }
  c.stroke();
  c.restore();
}

export interface Panel {
  /** Lines of text; Japanese is set in columns from right to left. */
  lines: string[];
  vertical: boolean;
  /** Letter size as a share of the panel's shorter side. */
  size: number;
  align?: 'center' | 'start';
  /** Extra start offset per line, in letters. */
  indent?: number[];
}

/** Paint a panel twice: once legible (red) and once in signs (green). */
export function paint(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, p: Panel, alpha: number[] = []) {
  const px = Math.min(w, h) * p.size;
  c.font = `${px}px ${FONT}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const gap = px * (p.vertical ? 1.62 : 1.5);
  const step = px * 1.12;
  p.lines.forEach((line, i) => {
    if (!line) return;
    const chars = [...line];
    const a = Math.round((alpha[i] ?? 1) * 255);
    const red = `rgb(${a},0,0)`;
    const green = `rgb(0,${a},0)`;
    const mid = (i - (p.lines.length - 1) / 2) * gap;
    if (p.vertical) {
      const cx = x + w / 2 - mid;
      const most = Math.max(...p.lines.map((l, n) => [...l].length + (p.indent?.[n] ?? 0)));
      const top = p.align === 'start' ? y + h / 2 - (most * step) / 2 + (p.indent?.[i] ?? 0) * step : y + h / 2 - (chars.length * step) / 2;
      chars.forEach((ch, n) => {
        const cy = top + (n + 0.5) * step;
        c.fillStyle = red;
        c.fillText(ch, cx, cy);
        c.strokeStyle = green;
        sign(c, ch.codePointAt(0)!, cx, cy, px * 1.02);
      });
    } else {
      const cy = y + h / 2 + mid;
      c.fillStyle = red;
      c.fillText(line, x + w / 2, cy);
      c.strokeStyle = green;
      const words = [...line].filter((ch) => /\S/.test(ch) && !/[.,;]/.test(ch));
      const n = Math.max(1, Math.ceil(words.length * 0.62));
      for (let q = 0; q < n; q++) sign(c, words[Math.min(words.length - 1, Math.floor((q / n) * words.length))].codePointAt(0)!, x + w / 2 + (q - (n - 1) / 2) * step, cy, px * 1.02);
    }
  });
}

export function sheet(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext('2d')!;
  c.globalCompositeOperation = 'lighter';
  const t = new CanvasTexture(canvas);
  t.colorSpace = NoColorSpace;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  return { canvas, c, t };
}

/** Carved lines: they darken the stone and can fill with light. */
export function carved(map: CanvasTexture, slots: number) {
  return new ShaderMaterial({
    glslVersion: GLSL3, transparent: true, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, premultipliedAlpha: true,
    uniforms: uniforms({
      uMap: { value: map },
      /** Per slot: light in the letters, and how legible they are by themselves. */
      uGlow: { value: new Float32Array(slots) },
      uRead: { value: new Float32Array(slots) },
      uCarve: { value: 0.86 },
    }),
    vertexShader: /* glsl */ `${SAFE}
      in float aSlot;
      uniform float uGlow[${slots}]; uniform float uRead[${slots}]; uniform float uWord;
      out vec2 vUv; out vec3 vWorld; out float vGlow; out float vRead;
      void main() {
        vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz;
        int i = clamp(int(aSlot + 0.5), 0, ${slots - 1});
        vGlow = uGlow[i];
        vRead = max(uRead[i], uWord);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL}
      uniform sampler2D uMap; uniform float uCarve;
      in vec2 vUv; in vec3 vWorld; in float vGlow; in float vRead; out vec4 outColor;
      void main() {
        vec2 m = texture(uMap, vUv).rg;
        /* The change creeps through the stone instead of fading evenly. */
        float n = texture(uNoise, vWorld.xz * 0.35 + vWorld.y * 0.35).b;
        float k = smoothstep(n - 0.12, n + 0.12, vRead * 1.24 - 0.12);
        float a = mix(m.g, m.r, k);
        float clear = 1.0 - fogAmount(vWorld, cameraPosition);
        float worn = 0.75 + 0.5 * texture(uNoise, vWorld.xz * 1.7 + vWorld.y).b;
        vec3 light = vec3(1.0, 0.84, 0.60) * a * vGlow * (0.9 + 0.1 * sin(uTime * 1.9 + vWorld.x));
        light += vec3(1.0, 0.95, 0.88) * a * lampLight(vWorld, vec3(0.0, 1.0, 0.0)) * 0.10;
        outColor = vec4(develop(light, vWorld) * clear, a * uCarve * worn * clear);
      }`,
  });
}

/** Four corners with one uv rectangle; slot chooses the glow. */
export class Quads {
  pos: number[] = [];
  uv: number[] = [];
  slot: number[] = [];
  idx: number[] = [];
  /** o = centre, r = half vector to the right, u = half vector upwards. */
  add(o: number[], r: number[], u: number[], rect: [number, number, number, number], slot: number) {
    const n = this.pos.length / 3;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      this.pos.push(o[0] + r[0] * a + u[0] * b, o[1] + r[1] * a + u[1] * b, o[2] + r[2] * a + u[2] * b);
      this.uv.push(a < 0 ? rect[0] : rect[2], 1 - (b < 0 ? rect[3] : rect[1]));
      this.slot.push(slot);
    }
    this.idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  geometry() {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('aSlot', new BufferAttribute(new Float32Array(this.slot), 1));
    g.setIndex(this.idx);
    return g;
  }
}

/** Names over the portals and the words on the arrival stone. */
export function createInscriptions(text: Text, lang: Lang) {
  const { c, t } = sheet(1024, 1024);
  const q = new Quads();
  const row = 1024 / 8;
  for (let k = 1; k < 7; k++) {
    paint(c, 0, (k - 1) * row, 1024, row, { lines: [text.works[k].title], vertical: false, size: lang === 'ja' ? 0.62 : 0.5 });
    // On the lintel, towards the plaza.
    const a = axisAngle(k);
    const [x, z] = onAxis(k, 0, 32.4 - 0.69);
    const w = 2.45;
    q.add([x, 6.27, z], [-Math.cos(a) * w, 0, Math.sin(a) * w], [0, w / 8, 0], [0, ((k - 1) * row) / 1024, 1, (k * row) / 1024], k);
  }
  // The great portal greets whoever comes along the causeway.
  paint(c, 0, 6 * row, 512, row * 2, { lines: [text.title], vertical: false, size: lang === 'ja' ? 0.62 : 0.5 });
  q.add([0, 9.72, 33.6 + 1.29], [1.7, 0, 0], [0, 0.85, 0], [0, 0.75, 0.5, 1], 0);
  paint(c, 512, 6 * row, 512, row * 2, { lines: text.stele, vertical: lang === 'ja', size: lang === 'ja' ? 0.145 : 0.2, align: 'start' });
  q.add([0, 3.55, START[1] + 4 - 0.47], [-1.0, 0, 0], [0, 1.0, 0.02], [0.5, 0.75, 1, 1], 7);
  t.needsUpdate = true;
  const mesh = new Mesh(q.geometry(), carved(t, 8));
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return mesh;
}
