/**
 * Put into a page before anything else: writes down every shader that WebGL is
 * given, and looks at what is drawn with it. Whatever WebGL 2 or GLSL ES 3.00
 * do not allow, or leave undefined, becomes a fault.
 */
import { checked, POSITION, type Checked } from './checked';

type GL = WebGL2RenderingContext;
interface Range { min: number[]; max: number[] }
interface Uniform { name: string; type: number; size: number; range: Range | null }
interface Prog {
  id: number; v: string; f: string; name: string; draws: number; looked: number; epoch: number; left: number;
  attribs: { name: string; type: number; at: number; range: Range }[]; uniforms: Map<string, Uniform>;
  twin: { program: WebGLProgram; v: Checked; f: Checked; at: [WebGLUniformLocation, WebGLUniformLocation, number][] } | null | undefined;
}
interface Data { bytes: Uint8Array; version: number; most: Map<string, number>; ranges: Map<string, Range & { bad: boolean }> }
interface Tex { target: number; levels: Map<number, { w: number; h: number; d: number; format: number }>; stored: number }

const P = WebGL2RenderingContext.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
const real: Record<string, (this: unknown, ...a: unknown[]) => unknown> = {};
for (const k of Object.getOwnPropertyNames(P)) {
  const d = Object.getOwnPropertyDescriptor(P, k)!;
  if (typeof d.value === 'function' && k !== 'constructor') real[k] = d.value;
}
const wrap = (name: string, fn: (this: GL, old: (...a: unknown[]) => unknown, ...a: never[]) => unknown) => {
  const old = real[name];
  P[name] = function (this: unknown, ...a: unknown[]) {
    return fn.call(this as GL, (...b) => old.apply(this, b), ...(a as never[]));
  };
};
const hash = (s: string) => {
  let a = 0x811c9dc5, b = 5381;
  for (let i = 0; i < s.length; i++) {
    a = Math.imul(a ^ s.charCodeAt(i), 0x01000193);
    b = (Math.imul(b, 33) + s.charCodeAt(i)) | 0;
  }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
};

const shaders = new Map<string, { type: 'vertex' | 'fragment'; source: string }>();
const programs: Prog[] = [];
const byProgram = new WeakMap<WebGLProgram, Prog>();
const sourceOf = new WeakMap<WebGLShader, string>();
const placed = new WeakMap<WebGLUniformLocation, Uniform>();
const buffers = new WeakMap<WebGLBuffer, Data>();
const textures = new WeakMap<WebGLTexture, Tex>();
const faults = new Map<string, number>();
const hits = new Map<string, { program: string; stage: string; site: number; what: string; at: number; text: string; pixels: number; shader: string }>();
const counts: Record<string, number> = {};
const formats = new Set<string>();
/** sparse: without a graphics card only the moments that are looked at are drawn, and whatever has hardly been seen yet. */
const state = { epoch: 0, scene: '', twins: true, each: 2, sparse: false, fresh: true };
const fault = (s: string) => faults.set(`${s}`, (faults.get(s) ?? 0) + 1);
const widen = (r: Range, v: ArrayLike<number>, n: number, from = 0, to = v.length) => {
  let bad = false;
  for (let i = from; i < to; i++) {
    const c = (i - from) % n;
    const x = v[i];
    if (!Number.isFinite(x)) bad = true;
    else {
      if (!(x >= r.min[c])) r.min[c] = x;
      if (!(x <= r.max[c])) r.max[c] = x;
    }
  }
  return bad;
};

for (const what of ['Buffer', 'Texture', 'Framebuffer', 'Renderbuffer', 'Program', 'Shader', 'VertexArray', 'Query']) {
  wrap(`create${what}`, (old, ...a) => {
    counts[what] = (counts[what] ?? 0) + 1;
    return old(...a);
  });
  wrap(`delete${what}`, (old, ...a) => {
    if (a[0]) counts[what] = (counts[what] ?? 0) - 1;
    return old(...a);
  });
}
wrap('shaderSource', function (old, sh: WebGLShader, source: string) {
  const id = hash(source);
  sourceOf.set(sh, id);
  if (!shaders.has(id)) shaders.set(id, { type: real.getShaderParameter.call(this, sh, 0x8b4f) === 0x8b31 ? 'vertex' : 'fragment', source });
  old(sh, source);
});
wrap('linkProgram', function (old, p: WebGLProgram) {
  const sh = real.getAttachedShaders.call(this, p) as WebGLShader[];
  const of = (t: number) => sourceOf.get(sh.find((s) => real.getShaderParameter.call(this, s, 0x8b4f) === t)!)!;
  const [v, f] = [of(0x8b31), of(0x8b30)];
  old(p);
  const name = /#define SHADER_NAME ([^\n]*)/.exec(shaders.get(f)!.source)?.[1] ?? '';
  const rec: Prog = { id: programs.length, v, f, name, draws: 0, looked: 0, epoch: -1, left: 0, attribs: [], uniforms: new Map(), twin: undefined };
  programs.push(rec);
  byProgram.set(p, rec);
});
const known = (gl: GL, p: WebGLProgram, rec: Prog) => {
  if (rec.looked++) return;
  if (!real.getProgramParameter.call(gl, p, gl.LINK_STATUS)) fault(`${rec.name}: is not linked: ${real.getProgramInfoLog.call(gl, p)}`);
  for (let i = 0; i < (real.getProgramParameter.call(gl, p, gl.ACTIVE_ATTRIBUTES) as number); i++) {
    const a = real.getActiveAttrib.call(gl, p, i) as WebGLActiveInfo;
    if (!a.name.startsWith('gl_')) rec.attribs.push({ name: a.name, type: a.type, at: real.getAttribLocation.call(gl, p, a.name) as number, range: { min: [], max: [] } });
  }
  for (let i = 0; i < (real.getProgramParameter.call(gl, p, gl.ACTIVE_UNIFORMS) as number); i++) {
    const a = real.getActiveUniform.call(gl, p, i) as WebGLActiveInfo;
    const u = rec.uniforms.get(a.name);
    rec.uniforms.set(a.name, { name: a.name, type: a.type, size: a.size, range: u?.range ?? null });
  }
};
wrap('getUniformLocation', function (old, p: WebGLProgram, name: string) {
  const at = old(p, name) as WebGLUniformLocation | null;
  const rec = byProgram.get(p);
  if (at && rec) {
    let u = rec.uniforms.get(name);
    if (!u) rec.uniforms.set(name, (u = { name, type: 0, size: 1, range: null }));
    placed.set(at, u);
  }
  return at;
});
for (const [n, k] of [['1', 1], ['2', 2], ['3', 3], ['4', 4], ['Matrix2', 4], ['Matrix3', 9], ['Matrix4', 16]] as const) {
  for (const s of n.length > 1 ? ['fv'] : ['f', 'fv', 'i', 'iv', 'ui', 'uiv']) {
    wrap(`uniform${n}${s}`, function (old, at: WebGLUniformLocation | null, ...a: unknown[]) {
      const u = at && placed.get(at);
      if (u) {
        const v = (n.length > 1 ? a[1] : s.endsWith('v') ? a[0] : a) as ArrayLike<number>;
        u.range ??= { min: [], max: [] };
        if (widen(u.range, v, k)) fault(`uniform ${u.name}: a value that is not a number, or infinite (${state.scene})`);
      }
      old(at, ...a);
    });
  }
}
const bound = (gl: GL, target: number) => real.getParameter.call(gl, target === gl.ELEMENT_ARRAY_BUFFER ? gl.ELEMENT_ARRAY_BUFFER_BINDING : target === gl.ARRAY_BUFFER ? gl.ARRAY_BUFFER_BINDING : target === gl.UNIFORM_BUFFER ? gl.UNIFORM_BUFFER_BINDING : target === gl.PIXEL_PACK_BUFFER ? gl.PIXEL_PACK_BUFFER_BINDING : gl.COPY_WRITE_BUFFER_BINDING) as WebGLBuffer;
wrap('bufferData', function (old, target: number, data: ArrayBufferView | ArrayBuffer | number, usage: number, ...rest: unknown[]) {
  old(target, data, usage, ...rest);
  const b = bound(this, target);
  if (!b) return;
  const bytes = typeof data === 'number' ? new Uint8Array(data) : ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice() : new Uint8Array(data).slice();
  buffers.set(b, { bytes, version: (buffers.get(b)?.version ?? 0) + 1, most: new Map(), ranges: new Map() });
});
wrap('bufferSubData', function (old, target: number, at: number, data: ArrayBufferView | ArrayBuffer, from = 0, length = 0) {
  old(target, at, data, ...(ArrayBuffer.isView(data) ? [from, length] : []));
  const d = buffers.get(bound(this, target));
  if (!d) return;
  const size = ArrayBuffer.isView(data) ? ((data as Uint8Array).BYTES_PER_ELEMENT ?? 1) : 1;
  const src = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset + from * size, length ? length * size : data.byteLength - from * size) : new Uint8Array(data);
  d.bytes.set(src, at);
  d.version++;
  d.most.clear();
  d.ranges.clear();
});

const holder = (gl: GL, target: number): Tex | null => {
  const kind = target >= 0x8515 && target <= 0x851a ? 0x8513 : target;
  const t = real.getParameter.call(gl, { 0x0de1: 0x8069, 0x8513: 0x8514, 0x806f: 0x806a, 0x8c1a: 0x8c1d }[kind]!) as WebGLTexture | null;
  if (!t) return null;
  if (!textures.has(t)) textures.set(t, { target: kind, levels: new Map(), stored: 0 });
  return textures.get(t)!;
};
wrap('texStorage2D', function (old, target: number, levels: number, format: number, w: number, h: number) {
  old(target, levels, format, w, h);
  const t = holder(this, target);
  if (!t) return;
  t.stored = levels;
  for (let l = 0; l < levels; l++) t.levels.set(l, { w: Math.max(1, w >> l), h: Math.max(1, h >> l), d: 1, format });
});
wrap('texStorage3D', function (old, target: number, levels: number, format: number, w: number, h: number, d: number) {
  old(target, levels, format, w, h, d);
  const t = holder(this, target);
  if (!t) return;
  t.stored = levels;
  for (let l = 0; l < levels; l++) t.levels.set(l, { w: Math.max(1, w >> l), h: Math.max(1, h >> l), d: target === 0x806f ? Math.max(1, d >> l) : d, format });
});
wrap('texImage2D', function (old, target: number, level: number, format: number, ...a: unknown[]) {
  old(target, level, format, ...a);
  const from = a[a.length - 1] as { width?: number; height?: number; videoWidth?: number } | null;
  holder(this, target)?.levels.set(level, a.length > 3 ? { w: a[0] as number, h: a[1] as number, d: 1, format } : { w: from?.width ?? 0, h: from?.height ?? 0, d: 1, format });
});
wrap('texImage3D', function (old, target: number, level: number, format: number, w: number, h: number, d: number, ...a: unknown[]) {
  old(target, level, format, w, h, d, ...a);
  holder(this, target)?.levels.set(level, { w, h, d, format });
});
wrap('generateMipmap', function (old, target: number) {
  old(target);
  const t = holder(this, target);
  const z = t?.levels.get(0);
  if (!t || !z || t.stored) return;
  for (let l = 1; Math.max(z.w, z.h) >> l; l++) t.levels.set(l, { w: Math.max(1, z.w >> l), h: Math.max(1, z.h >> l), d: 1, format: z.format });
});

const BYTES: Record<number, [number, new (b: ArrayBuffer, o: number, n: number) => ArrayLike<number>, number]> = {
  0x1400: [1, Int8Array, 127], 0x1401: [1, Uint8Array, 255], 0x1402: [2, Int16Array, 32767], 0x1403: [2, Uint16Array, 65535], 0x1404: [4, Int32Array, 1], 0x1405: [4, Uint32Array, 1], 0x1406: [4, Float32Array, 1],
};
const half = (h: number) => {
  const e = (h >> 10) & 31, m = h & 1023, s = h & 32768 ? -1 : 1;
  return e === 31 ? (m ? NaN : s * Infinity) : e ? s * 2 ** (e - 15) * (1 + m / 1024) : s * 2 ** -14 * (m / 1024);
};
const WHOLE = new Set([0x1404, 0x8b53, 0x8b54, 0x8b55, 0x1405, 0x8dc6, 0x8dc7, 0x8dc8]);
const SAMPLERS: Record<number, [binding: number, target: number, kind: string]> = {
  0x8b5e: [0x8069, 0x0de1, 'float'], 0x8b60: [0x8514, 0x8513, 'float'], 0x8b5f: [0x806a, 0x806f, 'float'], 0x8dc1: [0x8c1d, 0x8c1a, 'float'], 0x8b62: [0x8069, 0x0de1, 'shadow'], 0x8dc4: [0x8c1d, 0x8c1a, 'shadow'], 0x8dc5: [0x8514, 0x8513, 'shadow'],
  0x8dca: [0x8069, 0x0de1, 'int'], 0x8dd2: [0x8069, 0x0de1, 'uint'],
};
const FLOAT32 = new Set([0x8814, 0x8815, 0x822e, 0x8230]);
const INTS = new Set([0x8231, 0x8232, 0x8233, 0x8234, 0x8235, 0x8236, 0x8237, 0x8238, 0x8239, 0x823a, 0x823b, 0x823c, 0x8d70, 0x8d76, 0x8d7c, 0x8d82, 0x8d88, 0x8d8e]);
const DEPTH = new Set([0x81a5, 0x81a6, 0x8cac, 0x88f0, 0x8cad]);

function look(gl: GL, rec: Prog, count: number, from: number, type: number, instances: number, draw: () => void) {
  const g = (k: number) => real.getParameter.call(gl, k);
  const here = `${rec.name || '#' + rec.id} [${rec.v}/${rec.f}]`;
  const status = real.checkFramebufferStatus.call(gl, gl.DRAW_FRAMEBUFFER);
  if (status !== gl.FRAMEBUFFER_COMPLETE) fault(`${here}: the framebuffer is not complete (${status})`);
  // Vertices.
  let last = from + count - 1;
  if (type) {
    const [size] = BYTES[type];
    const data = buffers.get(g(gl.ELEMENT_ARRAY_BUFFER_BINDING) as WebGLBuffer);
    if (!data) return fault(`${here}: no index buffer`);
    if (from % size) fault(`${here}: the offset ${from} into the indices is not a multiple of ${size}`);
    if (from + count * size > data.bytes.length) return fault(`${here}: ${count} indices from ${from} are asked for, ${data.bytes.length} bytes are there`);
    const key = `${type} ${from} ${count}`;
    if (!data.most.has(key)) {
      const list = new BYTES[type][1](data.bytes.buffer as ArrayBuffer, from, count);
      let most = 0;
      for (let i = 0; i < count; i++) if (list[i] > most) most = list[i];
      data.most.set(key, most);
    }
    last = data.most.get(key)!;
  }
  for (const a of rec.attribs) {
    const at = (k: number) => real.getVertexAttrib.call(gl, a.at, k);
    if (!at(gl.VERTEX_ATTRIB_ARRAY_ENABLED)) {
      fault(`${here}: attribute ${a.name} has no array`);
      continue;
    }
    const data = buffers.get(at(gl.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING) as WebGLBuffer);
    if (!data) {
      fault(`${here}: attribute ${a.name} has no buffer`);
      continue;
    }
    const n = at(gl.VERTEX_ATTRIB_ARRAY_SIZE) as number;
    const kind = at(gl.VERTEX_ATTRIB_ARRAY_TYPE) as number;
    const [size, List, full] = kind === 0x140b ? [2, Uint16Array, 1] as const : BYTES[kind];
    const offset = real.getVertexAttribOffset.call(gl, a.at, gl.VERTEX_ATTRIB_ARRAY_POINTER) as number;
    const stride = (at(gl.VERTEX_ATTRIB_ARRAY_STRIDE) as number) || n * size;
    const divisor = at(gl.VERTEX_ATTRIB_ARRAY_DIVISOR) as number;
    const whole = at(gl.VERTEX_ATTRIB_ARRAY_INTEGER) as boolean;
    const normal = at(gl.VERTEX_ATTRIB_ARRAY_NORMALIZED) as boolean;
    if (whole !== WHOLE.has(a.type)) fault(`${here}: attribute ${a.name} is ${whole ? '' : 'not '}given as whole numbers`);
    if (offset % size || stride % size) fault(`${here}: attribute ${a.name}: offset ${offset} or stride ${stride} is not a multiple of ${size}`);
    if (stride > 255) fault(`${here}: attribute ${a.name}: stride ${stride}`);
    if (offset % 4 || stride % 4) formats.add(`attribute ${a.name} ${n}x${kind.toString(16)} stride ${stride} offset ${offset}`);
    const used = divisor ? Math.ceil(instances / divisor) : last + 1;
    const ends = offset + (used - 1) * stride + n * size;
    if (ends > data.bytes.length) {
      fault(`${here}: attribute ${a.name}: ${used} are read up to byte ${ends}, ${data.bytes.length} are there`);
      continue;
    }
    const key = `${kind} ${n} ${offset} ${stride} ${used} ${normal}`;
    let r = data.ranges.get(key);
    if (!r) {
      r = { min: [], max: [], bad: false };
      const all = new List(data.bytes.buffer as ArrayBuffer, 0, Math.floor(data.bytes.length / size));
      const one = new Array<number>(n);
      for (let i = 0; i < used; i++) {
        for (let c = 0; c < n; c++) {
          const x = all[(offset + i * stride) / size + c];
          one[c] = kind === 0x140b ? half(x) : normal ? Math.max(-1, x / full) : x;
        }
        if (widen(r, one, n)) r.bad = true;
      }
      data.ranges.set(key, r);
    }
    if (r.bad) fault(`${here}: attribute ${a.name} holds a value that is not a number, or infinite`);
    if (used > 0) {
      widen(a.range, r.min, n);
      widen(a.range, r.max, n);
    }
  }
  // Textures.
  const target = g(gl.DRAW_FRAMEBUFFER_BINDING);
  const into: unknown[] = [];
  if (target) {
    for (const k of [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT, gl.STENCIL_ATTACHMENT]) {
      if (real.getFramebufferAttachmentParameter.call(gl, gl.DRAW_FRAMEBUFFER, k, gl.FRAMEBUFFER_ATTACHMENT_OBJECT_TYPE) === gl.TEXTURE) into.push(real.getFramebufferAttachmentParameter.call(gl, gl.DRAW_FRAMEBUFFER, k, gl.FRAMEBUFFER_ATTACHMENT_OBJECT_NAME));
    }
  }
  const p = g(gl.CURRENT_PROGRAM) as WebGLProgram;
  const active = g(gl.ACTIVE_TEXTURE) as number;
  for (const u of rec.uniforms.values()) {
    const s = SAMPLERS[u.type];
    if (!u.type) continue;
    if (!s) {
      if (!u.range && !u.name.startsWith('gl_')) formats.add(`uniform ${u.name} of ${rec.name} is never set (zero)`);
      continue;
    }
    for (let i = 0; i < u.size; i++) {
      const at = real.getUniformLocation.call(gl, p, u.size > 1 ? u.name.replace('[0]', `[${i}]`) : u.name) as WebGLUniformLocation | null;
      if (!at) continue;
      real.activeTexture.call(gl, gl.TEXTURE0 + (real.getUniform.call(gl, p, at) as number));
      const t = g(s[0]) as WebGLTexture | null;
      const info = t && textures.get(t);
      if (!info || !info.levels.has(0)) {
        fault(`${here}: ${u.name} has no texture`);
        continue;
      }
      if (into.includes(t)) fault(`${here}: ${u.name} is read while it is drawn into`);
      const par = (k: number) => real.getTexParameter.call(gl, s[1], k) as number;
      const [min, mag] = [par(gl.TEXTURE_MIN_FILTER), par(gl.TEXTURE_MAG_FILTER)];
      const { format, w, h, d } = info.levels.get(0)!;
      const smooth = mag === gl.LINEAR || min !== gl.NEAREST;
      if (FLOAT32.has(format) && smooth && !real.getExtension.call(gl, 'OES_texture_float_linear')) fault(`${here}: ${u.name}: 32 bit floats cannot be smoothed here`);
      if (INTS.has(format) !== (s[2] === 'int' || s[2] === 'uint')) fault(`${here}: ${u.name}: format ${format.toString(16)} read by the wrong kind of sampler`);
      if (INTS.has(format) && smooth) fault(`${here}: ${u.name}: whole numbers cannot be smoothed`);
      if (DEPTH.has(format)) {
        const compare = par(gl.TEXTURE_COMPARE_MODE) !== gl.NONE;
        if (compare !== (s[2] === 'shadow')) fault(`${here}: ${u.name}: depth compared by the wrong kind of sampler`);
        if (!compare && smooth) fault(`${here}: ${u.name}: depth cannot be smoothed without comparing`);
      } else if (s[2] === 'shadow') fault(`${here}: ${u.name}: is not a depth texture`);
      if (min !== gl.NEAREST && min !== gl.LINEAR) {
        const want = Math.min(par(gl.TEXTURE_MAX_LEVEL), Math.floor(Math.log2(Math.max(w, h, s[1] === gl.TEXTURE_3D ? d : 1))));
        const most = info.stored ? Math.min(want, info.stored - 1) : want;
        for (let l = 0; l <= most; l++) if (!info.levels.has(l)) fault(`${here}: ${u.name}: level ${l} is missing`);
      }
    }
  }
  real.activeTexture.call(gl, active);
  if (state.twins) twin(gl, rec, p, draw);
}

const TYPES: Record<number, string> = {
  0x1406: '1fv', 0x8b50: '2fv', 0x8b51: '3fv', 0x8b52: '4fv', 0x1404: '1iv', 0x8b53: '2iv', 0x8b54: '3iv', 0x8b55: '4iv', 0x8b56: '1iv', 0x8b57: '2iv', 0x8b58: '3iv', 0x8b59: '4iv', 0x1405: '1uiv', 0x8dc6: '2uiv', 0x8dc7: '3uiv', 0x8dc8: '4uiv', 0x8b5a: 'Matrix2fv', 0x8b5b: 'Matrix3fv', 0x8b5c: 'Matrix4fv',
};
let board: { fb: WebGLFramebuffer; rb: WebGLRenderbuffer; w: number; h: number } | null = null;
const twinOf = (gl: GL, rec: Prog, p: WebGLProgram): Prog['twin'] => {
  let v: Checked, f: Checked;
  try {
    v = checked(shaders.get(rec.v)!.source, 'vertex');
    f = checked(shaders.get(rec.f)!.source, 'fragment');
  } catch (e) {
    fault(`${rec.name} [${rec.v}/${rec.f}]: cannot be watched: ${(e as Error).message}`);
    return null;
  }
  const q = real.createProgram.call(gl) as WebGLProgram;
  for (const [type, c] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]] as const) {
    const s = real.createShader.call(gl, type) as WebGLShader;
    real.shaderSource.call(gl, s, c.source);
    real.compileShader.call(gl, s);
    if (!real.getShaderParameter.call(gl, s, gl.COMPILE_STATUS)) {
      const log = real.getShaderInfoLog.call(gl, s) as string;
      const n = +(/0:(\d+)/.exec(log)?.[1] ?? 0);
      fault(`${rec.name} [${rec.v}/${rec.f}]: cannot be watched: ${log.slice(0, 200)} :: ${c.source.split('\n')[n - 1]}`);
      return null;
    }
    real.attachShader.call(gl, q, s);
  }
  for (const a of rec.attribs) real.bindAttribLocation.call(gl, q, a.at, a.name);
  real.linkProgram.call(gl, q);
  if (!real.getProgramParameter.call(gl, q, gl.LINK_STATUS)) {
    fault(`${rec.name} [${rec.v}/${rec.f}]: cannot be watched: ${real.getProgramInfoLog.call(gl, q)}`);
    return null;
  }
  const at: [WebGLUniformLocation, WebGLUniformLocation, number][] = [];
  for (let i = 0; i < (real.getProgramParameter.call(gl, q, gl.ACTIVE_UNIFORMS) as number); i++) {
    const a = real.getActiveUniform.call(gl, q, i) as WebGLActiveInfo;
    for (let j = 0; j < a.size; j++) {
      const name = a.size > 1 || a.name.endsWith('[0]') ? a.name.replace(/\[0\]$/, `[${j}]`) : a.name;
      const [x, y] = [p, q].map((z) => real.getUniformLocation.call(gl, z, name) as WebGLUniformLocation | null);
      if (x && y) at.push([x, y, a.type]);
    }
  }
  return { program: q, v, f, at };
};
function twin(gl: GL, rec: Prog, p: WebGLProgram, draw: () => void) {
  if (rec.twin === undefined) rec.twin = twinOf(gl, rec, p);
  const t = rec.twin;
  if (!t) return;
  const c = (k: string, ...a: unknown[]) => real[k].apply(gl, a);
  const g = (k: number) => c('getParameter', k);
  const box = g(gl.VIEWPORT) as Int32Array;
  const [w, h] = [box[0] + box[2], box[1] + box[3]];
  const old = { draw: g(gl.DRAW_FRAMEBUFFER_BINDING), read: g(gl.READ_FRAMEBUFFER_BINDING), rb: g(gl.RENDERBUFFER_BINDING), clear: g(gl.COLOR_CLEAR_VALUE) as Float32Array, mask: g(gl.COLOR_WRITEMASK) as boolean[], pack: g(gl.PIXEL_PACK_BUFFER_BINDING) };
  const on = [gl.BLEND, gl.DEPTH_TEST, gl.STENCIL_TEST, gl.SCISSOR_TEST, gl.SAMPLE_ALPHA_TO_COVERAGE].filter((k) => c('isEnabled', k));
  board ??= { fb: c('createFramebuffer') as WebGLFramebuffer, rb: c('createRenderbuffer') as WebGLRenderbuffer, w: 0, h: 0 };
  c('bindFramebuffer', gl.FRAMEBUFFER, board.fb);
  if (board.w !== w || board.h !== h) {
    c('bindRenderbuffer', gl.RENDERBUFFER, board.rb);
    c('renderbufferStorage', gl.RENDERBUFFER, gl.RGBA8, w, h);
    c('framebufferRenderbuffer', gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, board.rb);
    Object.assign(board, { w, h });
  }
  for (const k of on) c('disable', k);
  c('colorMask', true, true, true, true);
  c('clearColor', 0, 0, 0, 0);
  c('clear', gl.COLOR_BUFFER_BIT);
  c('useProgram', t.program);
  for (const [x, y, type] of t.at) {
    const v = c('getUniform', p, x) as number | ArrayLike<number>;
    const how = TYPES[type] ?? '1iv';
    const list = typeof v === 'number' || typeof v === 'boolean' ? [+v] : how.endsWith('iv') ? Array.from(v, Number) : v;
    if (how.startsWith('M')) c(`uniform${how}`, y, false, list);
    else c(`uniform${how}`, y, list);
  }
  draw();
  const px = new Uint8Array(w * h * 4);
  if (old.pack) c('bindBuffer', gl.PIXEL_PACK_BUFFER, null);
  c('readPixels', 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  if (old.pack) c('bindBuffer', gl.PIXEL_PACK_BUFFER, old.pack);
  const seen = new Map<number, number>();
  for (let i = 0; i < px.length; i += 4) if (px[i + 3]) {
    const n = px[i] + px[i + 1] * 256 + (px[i + 2] ? 65536 : 0);
    seen.set(n, (seen.get(n) ?? 0) + 1);
  }
  for (const [n, pixels] of seen) {
    const inF = n >= 65536;
    const site = n % 65536;
    const s = site === POSITION ? { what: 'result', at: 0, text: 'gl_Position' } : (inF ? t.f : t.v).sites[site - 1];
    const shader = inF ? rec.f : rec.v;
    const key = `${shader}:${site}`;
    const hit = hits.get(key);
    if (hit) hit.pixels += pixels;
    else hits.set(key, { program: rec.name, stage: inF ? 'fragment' : 'vertex', site, ...(s ?? { what: '?', at: 0, text: String(n) }), pixels, shader });
  }
  c('useProgram', p);
  c('bindRenderbuffer', gl.RENDERBUFFER, old.rb);
  c('bindFramebuffer', gl.DRAW_FRAMEBUFFER, old.draw);
  c('bindFramebuffer', gl.READ_FRAMEBUFFER, old.read);
  for (const k of on) c('enable', k);
  c('colorMask', ...old.mask);
  c('clearColor', ...old.clear);
  const e = c('getError');
  if (e) fault(`${rec.name}: watching it made error ${e}`);
}

const before = (gl: GL, count: number, from: number, type: number, instances: number, draw: () => void) => {
  const p = real.getParameter.call(gl, gl.CURRENT_PROGRAM) as WebGLProgram;
  const rec = p && byProgram.get(p);
  if (!rec) return;
  rec.draws++;
  if (rec.epoch !== state.epoch) {
    rec.epoch = state.epoch;
    rec.left = state.each;
  }
  if (rec.left <= 0 || !count || !instances) return;
  rec.left--;
  known(gl, p, rec);
  const e = real.getError.call(gl);
  if (e) fault(`error ${e} before ${rec.name} (${state.scene})`);
  look(gl, rec, count, from, type, instances, draw);
};
/** Not even drawn. */
function idle(gl: GL) {
  if (!state.sparse) return false;
  const rec = byProgram.get(real.getParameter.call(gl, gl.CURRENT_PROGRAM) as WebGLProgram);
  return !!rec && (rec.looked >= 8 || (!state.fresh && rec.looked >= 3));
}
wrap('drawArrays', function (old, mode: number, first: number, count: number) {
  if (idle(this)) return;
  before(this, count, first, 0, 1, () => old(mode, first, count));
  old(mode, first, count);
});
wrap('drawArraysInstanced', function (old, mode: number, first: number, count: number, n: number) {
  if (idle(this)) return;
  before(this, count, first, 0, n, () => old(mode, first, count, n));
  old(mode, first, count, n);
});
wrap('drawElements', function (old, mode: number, count: number, type: number, at: number) {
  if (idle(this)) return;
  before(this, count, at, type, 1, () => old(mode, count, type, at));
  old(mode, count, type, at);
});
wrap('drawElementsInstanced', function (old, mode: number, count: number, type: number, at: number, n: number) {
  if (idle(this)) return;
  before(this, count, at, type, n, () => old(mode, count, type, at, n));
  old(mode, count, type, at, n);
});

Object.assign(window, {
  guard: {
    state,
    scene(name: string) {
      state.scene = name;
      state.epoch++;
      state.fresh = true;
    },
    /** The moment is over. */
    rest: () => void (state.fresh = false),
    counts: () => ({ ...counts }),
    told: () => ({
      shaders: Object.fromEntries(shaders),
      programs: programs.map((p) => ({ ...p, twin: undefined, watched: !!p.twin, uniforms: [...p.uniforms.values()] })),
      faults: [...faults], hits: [...hits.values()], notes: [...formats], counts,
    }),
  },
});
