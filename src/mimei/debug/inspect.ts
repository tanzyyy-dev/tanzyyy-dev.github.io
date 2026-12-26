import type { BufferAttribute, BufferGeometry, InstancedBufferAttribute, InstancedBufferGeometry, InterleavedBufferAttribute, Material, Mesh, Object3D, Texture, WebGLRenderTarget } from 'three';

type Any = BufferAttribute | InstancedBufferAttribute | InterleavedBufferAttribute;
type Uniforms = Record<string, { value: unknown }>;
/** Whatever has a geometry and one material: meshes, points, lines. */
export type Drawn = Mesh<BufferGeometry, Material & { uniforms?: Uniforms; vertexShader?: string; fragmentShader?: string }>;
export const drawn = (o: Object3D): Drawn[] => {
  const all: Drawn[] = [];
  o.traverse((m) => (m as Drawn).geometry && (m as Drawn).material && all.push(m as Drawn));
  return all;
};

/** A short name for a text: the same shader has the same everywhere. */
export function hash(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}
export function nameOf(o: Object3D): string {
  if (o.name) return o.name;
  for (let p = o.parent; p; p = p.parent) if (p.name) return `${p.name}/${o.type}${o.id}`;
  return `${o.type}${o.id}`;
}
/** Bytes from one vertex to the next, and where it begins. */
function layout(a: Any) {
  const size = a.array.BYTES_PER_ELEMENT;
  const [stride, offset] = 'data' in a ? [a.data.stride * size, a.offset * size] : [a.itemSize * size, 0];
  return { stride, offset, kind: a.array.constructor.name.replace('Array', ''), items: a.itemSize, normalized: a.normalized };
}
/** The attributes a vertex shader asks for. */
export function asked(shader: string) {
  const text = shader.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  return [...text.matchAll(/(?:^|[;{}\n])\s*in\s+(?:(?:highp|mediump|lowp)\s+)?(?:float|int|uint|[iu]?vec[234]|mat[234])\s+([\w\s,]+)(?=;)/g)].flatMap((m) => m[1].split(',').map((n) => n.trim()));
}
/** Numbers inside a uniform, however it is wrapped. Large data is not opened. */
function finite(v: unknown, deep = 0): boolean {
  if (typeof v === 'number') return Number.isFinite(v);
  if (!v || typeof v !== 'object' || deep > 3 || (v as Texture).isTexture) return true;
  if (ArrayBuffer.isView(v) || Array.isArray(v)) return Array.from(v as ArrayLike<unknown>).slice(0, 4096).every((x) => finite(x, deep + 1));
  return Object.values(v).every((x) => typeof x !== 'number' || Number.isFinite(x)) && (!('elements' in v) || finite((v as { elements: number[] }).elements, deep + 1));
}

/** What can be known of something before it is drawn, without asking the graphics card. */
export function inspect(o: Drawn, values = true) {
  const g = o.geometry;
  const faults: string[] = [];
  const seen: string[] = [];
  let vertices = Infinity;
  let instances = Infinity;
  for (const [name, a] of Object.entries(g.attributes) as [string, Any][]) {
    const { stride, offset, kind, items, normalized } = layout(a);
    const inst = 'isInstancedBufferAttribute' in a || ('data' in a && 'isInstancedInterleavedBuffer' in a.data);
    const each = inst ? ((a as InstancedBufferAttribute).meshPerAttribute ?? (a as unknown as { data: { meshPerAttribute: number } }).data?.meshPerAttribute ?? 1) : 0;
    seen.push(`${name} ${kind}x${items}${normalized ? 'n' : ''} stride ${stride}${offset ? ` offset ${offset}` : ''}${inst ? ` per ${each}` : ''} n ${a.count}`);
    if (stride % 4 || offset % 4) faults.push(`${name}: stride ${stride}, offset ${offset} is no multiple of 4`);
    if (inst) instances = Math.min(instances, a.count * each);
    else vertices = Math.min(vertices, a.count);
    if (values && a.array instanceof Float32Array) {
      const bad = a.array.findIndex((v) => !Number.isFinite(v));
      if (bad >= 0) faults.push(`${name}: not finite at ${bad}`);
    }
  }
  let most = -1;
  if (g.index && values) for (const i of g.index.array) if (i > most) most = i;
  if (most >= vertices) faults.push(`index: ${most} of ${vertices} vertices`);
  const { start, count } = g.drawRange;
  const length = g.index?.count ?? vertices;
  if (count !== Infinity && start + count > length) faults.push(`range: ${start}+${count} of ${length}`);
  const many = (g as InstancedBufferGeometry).isInstancedBufferGeometry ? (g as InstancedBufferGeometry).instanceCount : 1;
  if (many !== Infinity && many > instances) faults.push(`instances: ${many} of ${instances}`);
  const m = o.material;
  if (m.vertexShader) for (const n of asked(m.vertexShader)) if (!g.attributes[n]) faults.push(`${n}: named by the shader, not given`);
  if (m.uniforms) for (const [n, u] of Object.entries(m.uniforms)) if (!finite(u?.value)) faults.push(`uniform ${n}: not finite`);
  return {
    attributes: seen, faults, vertices: vertices === Infinity ? 0 : vertices, index: g.index ? `${g.index.array.constructor.name.replace('Array', '')} ${g.index.count}${most >= 0 ? ` max ${most}` : ''}` : 'none',
    instances: many === Infinity ? 'all' : many, shader: m.vertexShader ? `${hash(m.vertexShader)}/${hash(m.fragmentShader ?? '')}` : m.type,
    traits: [m.transparent && 'transparent', m.alphaToCoverage && 'alphaToCoverage', m.side === 2 && 'both sides', !m.depthWrite && 'no depth written', m.blending !== 1 && `blending ${m.blending}`, /\bflat\s+(in|out)\b/.test((m.vertexShader ?? '') + (m.fragmentShader ?? '')) && 'flat', /gl_InstanceID/.test(m.vertexShader ?? '') && 'gl_InstanceID'].filter(Boolean),
  };
}

const PER: Record<number, number> = { 1009: 1, 1010: 1, 1011: 2, 1012: 2, 1013: 4, 1014: 4, 1015: 4, 1016: 2 };
const PARTS: Record<number, number> = { 1023: 4, 1028: 1, 1030: 2, 1026: 1 };
const bytes = (t: Texture) => (PER[t.type] ?? 1) * (PARTS[t.format] ?? 4);
/** Reckoned from sizes and formats. What the driver really takes is known to nobody here. */
export function estimate(roots: Object3D[], targets: WebGLRenderTarget[]) {
  const buffers = new Set<unknown>();
  const pictures = new Set<Texture>();
  let [geometry, texture, target] = [0, 0, 0];
  for (const o of roots.flatMap(drawn)) {
    for (const a of [...Object.values(o.geometry.attributes), o.geometry.index]) {
      const array = a && ('data' in a ? a.data.array : a.array);
      if (!array || buffers.has(array)) continue;
      buffers.add(array);
      geometry += array.byteLength;
    }
    for (const u of Object.values(o.material.uniforms ?? {})) {
      const t = u?.value as Texture | null;
      if (!t?.isTexture || pictures.has(t) || t.isRenderTargetTexture) continue;
      pictures.add(t);
      const { width = 0, height = 0 } = (t.image ?? {}) as { width?: number; height?: number };
      texture += width * height * bytes(t) * (t.generateMipmaps ? 4 / 3 : 1);
    }
  }
  for (const t of targets) {
    const px = t.width * t.height;
    const mips = t.texture.generateMipmaps ? 4 / 3 : 1;
    target += px * bytes(t.texture) * (mips + (t.samples || 0)) + (t.depthBuffer ? px * 4 * Math.max(1, t.samples) : 0);
  }
  const mb = (n: number) => Math.round(n / 1e5) / 10;
  return { geometryMB: mb(geometry), textureMB: mb(texture), targetMB: mb(target), sumMB: mb(geometry + texture + target) };
}
