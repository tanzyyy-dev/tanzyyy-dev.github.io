/**
 * Put into a page before anything else: follows the life of every object that
 * WebGL is given, from its creation to its deletion, and looks at every single
 * draw. `faults` must never happen. `notes` are allowed, but only as good as
 * the browser's own keeping of resources.
 *
 * It keeps its own books and changes nothing: no call is added between the
 * page's own ones except questions.
 */
type GL = WebGL2RenderingContext;
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
interface Life { id: string; name: string; born: number; died: number; used: number; serial: number }
interface Buf extends Life { size: number; index: Uint8Array | null; version: number; most: Map<string, number> }
interface Img extends Life { state: 'empty' | 'written' | 'dropped'; w: number; h: number }
interface Prog extends Life { linked: number; ready: boolean; attribs: { name: string; type: number; at: number }[] | null; samplers: { name: string; at: WebGLUniformLocation; type: number }[] }
interface Slot { on: boolean; buf: Buf | null; n: number; type: number; stride: number; offset: number; divisor: number; whole: boolean }
interface Vao extends Life { slots: Slot[]; index: Buf | null }
interface Fbo extends Life { at: Map<number, Img>; status: number }

const G = WebGL2RenderingContext;
const P = G.prototype as Any;
const real: Record<string, Any> = {};
for (const k of Object.getOwnPropertyNames(P)) {
  const d = Object.getOwnPropertyDescriptor(P, k)!;
  if (typeof d.value === 'function' && k !== 'constructor') real[k] = d.value;
}
const wrap = (names: string, fn: (gl: GL, a: Any[], go: () => Any) => Any) => {
  for (const name of names.split(' ')) {
    const old = P[name];
    P[name] = function (...a: Any[]) { return fn(this, a, () => old.apply(this, a)); };
  }
};

let frame = 0, serial = 0, stamp = -1, draws = 0;
const faults = new Map<string, { n: number; first: number; at: string }>();
const notes = new Map<string, { n: number; first: number; at: string }>();
const events: { frame: number; ms: number; what: string }[] = [];
const totals: Record<string, { made: number; gone: number }> = {};
let moment = '';
const put = (m: typeof faults, s: string) => {
  const e = m.get(s);
  if (e) e.n++;
  else m.set(s, { n: 1, first: frame, at: moment });
};
const fault = (s: string) => put(faults, s);
const note = (s: string) => put(notes, s);

const lives = new WeakMap<object, Life>();
const born = <T extends Life>(o: object, kind: string, more: Omit<T, keyof Life>): T => {
  const t = (totals[kind] ??= { made: 0, gone: 0 });
  const l = { id: `${kind}${++t.made}`, name: '', born: frame, died: -1, used: -1, serial: -1, ...more } as T;
  lives.set(o, l);
  return l;
};
const of = <T extends Life>(o: object | null | undefined) => (o ? (lives.get(o) as T | undefined) ?? null : null);
const use = (l: Life, where: string) => {
  if (l.died >= 0) fault(`${where}: uses ${l.id.replace(/\d+/, '')} after its deletion`);
  l.used = frame;
  l.serial = serial;
};

const newVao = () => ({ slots: [] as Slot[], index: null });
const plain: Vao = { id: 'VertexArray0', name: 'default', born: 0, died: -1, used: -1, serial: -1, ...newVao() };
let vao = plain;
let program: Prog | null = null;
let drawInto: Fbo | null = null, readFrom: Fbo | null = null;
let unit = 0;
const units: Map<number, Img>[] = [];
const bound = new Map<number, Buf | null>();
let renderbuffer: Img | null = null;
const slot = (i: number) => (vao.slots[i] ??= { on: false, buf: null, n: 4, type: G.FLOAT, stride: 0, offset: 0, divisor: 0, whole: false });

wrap('createBuffer', (_, __, go) => { const o = go(); born<Buf>(o, 'Buffer', { size: 0, index: null, version: 0, most: new Map() }); return o; });
wrap('createTexture', (_, __, go) => { const o = go(); born<Img>(o, 'Texture', { state: 'empty', w: 0, h: 0 }); return o; });
wrap('createRenderbuffer', (_, __, go) => { const o = go(); born<Img>(o, 'Renderbuffer', { state: 'empty', w: 0, h: 0 }); return o; });
wrap('createFramebuffer', (_, __, go) => { const o = go(); born<Fbo>(o, 'Framebuffer', { at: new Map(), status: 0 }); return o; });
wrap('createVertexArray', (_, __, go) => { const o = go(); born<Vao>(o, 'VertexArray', newVao()); return o; });
wrap('createProgram', (_, __, go) => { const o = go(); born<Prog>(o, 'Program', { linked: -1, ready: false, attribs: null, samplers: [] }); return o; });

for (const kind of ['Buffer', 'Texture', 'Renderbuffer', 'Framebuffer', 'VertexArray', 'Program']) wrap(`delete${kind}`, (_, a, go) => {
  const l = of(a[0]);
  if (l && l.died < 0) {
    totals[kind].gone++;
    // Deleting what a picture still on its way needs is allowed: the browser has to keep it until then.
    if (l.used >= 0 && frame - l.used < 3) note(`${kind} deleted ${frame - l.used} pictures after its last use`);
    if (kind === 'Program' && !(l as Prog).ready && (l as Prog).linked >= 0) note('Program deleted before it was linked');
    l.died = frame;
    // WebGL takes it out of what is bound now, and only out of that.
    if (kind === 'Buffer') {
      for (const [t, b] of bound) if (b === l) bound.set(t, null);
      if (vao.index === l) vao.index = null;
      for (const s of vao.slots) if (s?.buf === l) s.buf = null;
    }
    if (kind === 'Texture') for (const u of units) if (u) for (const [t, x] of u) if (x === l) u.delete(t);
    for (const f of [drawInto, readFrom]) if (f && (kind === 'Texture' || kind === 'Renderbuffer')) for (const [k, x] of f.at) if (x === l) { f.at.delete(k); f.status = 0; }
    if (vao === l) vao = plain;
    if (drawInto === l) drawInto = null;
    if (readFrom === l) readFrom = null;
  }
  return go();
});

wrap('bindVertexArray', (_, a, go) => { vao = of<Vao>(a[0]) ?? plain; if (vao.died >= 0) fault('a deleted VertexArray is bound'); return go(); });
wrap('bindBuffer', (_, a, go) => {
  const b = of<Buf>(a[1]);
  if (b && b.died >= 0) fault('a deleted Buffer is bound');
  if (a[0] === G.ELEMENT_ARRAY_BUFFER) vao.index = b;
  else bound.set(a[0], b);
  return go();
});
wrap('bufferData', (_, a, go) => {
  const b = a[0] === G.ELEMENT_ARRAY_BUFFER ? vao.index : bound.get(a[0]);
  if (b) {
    if (b.serial >= 0 && b.used === frame) note('Buffer given new data after it was drawn with in the same picture');
    const d = a[1];
    b.size = typeof d === 'number' ? d : ArrayBuffer.isView(d) && a[4] ? a[4] * (d as Any).BYTES_PER_ELEMENT : d?.byteLength ?? 0;
    b.index = a[0] === G.ELEMENT_ARRAY_BUFFER ? (typeof d === 'number' ? new Uint8Array(d) : ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength).slice() : new Uint8Array(d).slice()) : null;
    b.version++;
    b.most.clear();
  }
  return go();
});
wrap('bufferSubData', (_, a, go) => {
  const b = a[0] === G.ELEMENT_ARRAY_BUFFER ? vao.index : bound.get(a[0]);
  if (b) {
    if (b.serial >= 0 && b.used === frame) note('Buffer changed after it was drawn with in the same picture');
    else if (b.used >= 0 && frame - b.used < 3) note('Buffer changed that the picture before was drawn with');
    const d = a[2], each = (d as Any).BYTES_PER_ELEMENT ?? 1, from = (a[3] ?? 0) * each, n = a[4] ? a[4] * each : d.byteLength - from;
    if (a[1] + n > b.size) fault('Buffer changed beyond its end');
    b.index?.set(new Uint8Array(d.buffer ?? d, (d.byteOffset ?? 0) + from, n), a[1]);
    b.version++;
    b.most.clear();
  }
  return go();
});
wrap('enableVertexAttribArray', (_, a, go) => { slot(a[0]).on = true; return go(); });
wrap('disableVertexAttribArray', (_, a, go) => { slot(a[0]).on = false; return go(); });
wrap('vertexAttribDivisor', (_, a, go) => { slot(a[0]).divisor = a[1]; return go(); });
wrap('vertexAttribPointer', (_, a, go) => { Object.assign(slot(a[0]), { buf: bound.get(G.ARRAY_BUFFER) ?? null, n: a[1], type: a[2], stride: a[4], offset: a[5], whole: false }); return go(); });
wrap('vertexAttribIPointer', (_, a, go) => { Object.assign(slot(a[0]), { buf: bound.get(G.ARRAY_BUFFER) ?? null, n: a[1], type: a[2], stride: a[3], offset: a[4], whole: true }); return go(); });

wrap('activeTexture', (_, a, go) => { unit = a[0] - G.TEXTURE0; return go(); });
wrap('bindTexture', (_, a, go) => {
  const t = of<Img>(a[1]);
  if (t && t.died >= 0) fault('a deleted Texture is bound');
  units[unit] ??= new Map();
  if (t) units[unit].set(a[0], t);
  else units[unit].delete(a[0]);
  return go();
});
const image = (target: number) => units[unit]?.get(target >= 0x8515 && target <= 0x851a ? G.TEXTURE_CUBE_MAP : target) ?? null;
wrap('texStorage2D texStorage3D', (_, a, go) => { const t = image(a[0]); if (t) Object.assign(t, { w: a[3], h: a[4] }); return go(); });
wrap('texImage2D texImage3D', (_, a, go) => {
  const t = image(a[0]);
  const data = a.at(-1);
  if (t) {
    if (t.used === frame) note('Texture given new contents after it was drawn with in the same picture');
    if (a[1] === 0) Object.assign(t, a.length > 6 ? { w: a[3], h: a[4] } : { w: data?.width ?? 0, h: data?.height ?? 0 });
    if (data !== null && typeof data === 'object') t.state = 'written';
  }
  return go();
});
wrap('texSubImage2D texSubImage3D copyTexSubImage2D copyTexImage2D', (_, a, go) => {
  const t = image(a[0]);
  if (t) {
    if (t.used === frame) note('Texture changed after it was drawn with in the same picture');
    t.state = 'written';
  }
  return go();
});
wrap('bindRenderbuffer', (_, a, go) => { renderbuffer = of<Img>(a[1]); if (renderbuffer && renderbuffer.died >= 0) fault('a deleted Renderbuffer is bound'); return go(); });
wrap('renderbufferStorage', (_, a, go) => { if (renderbuffer) Object.assign(renderbuffer, { state: 'empty', w: a[2], h: a[3] }); return go(); });
wrap('renderbufferStorageMultisample', (_, a, go) => { if (renderbuffer) Object.assign(renderbuffer, { state: 'empty', w: a[3], h: a[4] }); return go(); });

wrap('bindFramebuffer', (_, a, go) => {
  const f = of<Fbo>(a[1]);
  if (f && f.died >= 0) fault('a deleted Framebuffer is bound');
  if (a[0] !== G.READ_FRAMEBUFFER) drawInto = f;
  if (a[0] !== G.DRAW_FRAMEBUFFER) readFrom = f;
  return go();
});
const attach = (target: number, place: number, l: Img | null) => {
  const f = target === G.READ_FRAMEBUFFER ? readFrom : drawInto;
  if (!f) return;
  for (const k of place === G.DEPTH_STENCIL_ATTACHMENT ? [G.DEPTH_ATTACHMENT, G.STENCIL_ATTACHMENT] : [place]) {
    if (l) f.at.set(k, l);
    else f.at.delete(k);
  }
  f.status = 0;
};
wrap('framebufferTexture2D', (_, a, go) => { attach(a[0], a[1], of<Img>(a[3])); return go(); });
wrap('framebufferTextureLayer', (_, a, go) => { attach(a[0], a[1], of<Img>(a[2])); return go(); });
wrap('framebufferRenderbuffer', (_, a, go) => { attach(a[0], a[1], of<Img>(a[3])); return go(); });

const whole = (gl: GL, f: Fbo | null, where: string) => {
  if (!f) return;
  use(f, where);
  for (const x of f.at.values()) use(x, `${where}: the target`);
  if (!f.status) f.status = real.checkFramebufferStatus.call(gl, f === drawInto ? G.DRAW_FRAMEBUFFER : G.READ_FRAMEBUFFER);
  if (f.status !== G.FRAMEBUFFER_COMPLETE) fault(`${where}: the framebuffer is not complete (${f.status})`);
  const sizes = new Set([...f.at.values()].map((x) => `${x.w}x${x.h}`));
  if (sizes.size > 1) fault(`${where}: the parts of the framebuffer differ in size`);
};
const picked = (f: Fbo, places: Iterable<number>) => [...places].flatMap((k) => (k === G.DEPTH_STENCIL_ATTACHMENT ? [G.DEPTH_ATTACHMENT, G.STENCIL_ATTACHMENT] : [k])).flatMap((k) => f.at.get(k) ?? []);
wrap('clear', (gl, a, go) => {
  serial++;
  if (drawInto) {
    whole(gl, drawInto, 'clear');
    const places = [...drawInto.at.keys()].filter((k) => a[0] & (k === G.DEPTH_ATTACHMENT ? G.DEPTH_BUFFER_BIT : k === G.STENCIL_ATTACHMENT ? G.STENCIL_BUFFER_BIT : G.COLOR_BUFFER_BIT));
    for (const x of picked(drawInto, places)) x.state = 'written';
  }
  return go();
});
wrap('invalidateFramebuffer', (_, a, go) => {
  const f = a[0] === G.READ_FRAMEBUFFER ? readFrom : drawInto;
  if (f) for (const x of picked(f, a[1])) x.state = 'dropped';
  return go();
});
wrap('blitFramebuffer', (gl, a, go) => {
  serial++;
  whole(gl, readFrom, 'blit from');
  whole(gl, drawInto, 'blit into');
  const places = [...(readFrom?.at.keys() ?? [])].filter((k) => a[8] & (k === G.DEPTH_ATTACHMENT ? G.DEPTH_BUFFER_BIT : k === G.STENCIL_ATTACHMENT ? G.STENCIL_BUFFER_BIT : G.COLOR_BUFFER_BIT));
  if (readFrom) for (const x of picked(readFrom, places)) if (x.state === 'dropped') fault('blit: what is copied had been thrown away');
  if (drawInto) for (const x of picked(drawInto, places)) x.state = 'written';
  return go();
});

wrap('linkProgram', (_, a, go) => { const p = of<Prog>(a[0]); if (p) Object.assign(p, { linked: frame, ready: false, attribs: null, samplers: [] }); return go(); });
wrap('shaderSource', (_, a, go) => { names.set(a[0], /#define SHADER_NAME ([^\n]*)/.exec(a[1])?.[1] ?? ''); return go(); });
const names = new WeakMap<object, string>();
wrap('attachShader', (_, a, go) => { const p = of<Prog>(a[0]); if (p) p.name ||= names.get(a[1]) ?? ''; return go(); });
wrap('useProgram', (_, a, go) => { program = of<Prog>(a[0]); if (program && program.died >= 0) fault('a deleted Program is used'); return go(); });

const SIZE: Record<number, number> = { 0x1400: 1, 0x1401: 1, 0x1402: 2, 0x1403: 2, 0x1404: 4, 0x1405: 4, 0x1406: 4, 0x140b: 2 };
const INTS = new Set([0x1404, 0x8b53, 0x8b54, 0x8b55, 0x1405, 0x8dc6, 0x8dc7, 0x8dc8]);
const SAMPLER: Record<number, number> = { 0x8b5e: 0x0de1, 0x8b60: 0x8513, 0x8b5f: 0x806f, 0x8dc1: 0x8c1a, 0x8b62: 0x0de1, 0x8dc4: 0x8c1a, 0x8dc5: 0x8513, 0x8dca: 0x0de1, 0x8dd2: 0x0de1 };
let handle: WebGLProgram | null = null;
wrap('useProgram', (_, a, go) => { handle = a[0]; return go(); });

function look(gl: GL, count: number, type: number, from: number, instances: number) {
  serial++;
  draws++;
  const p = program;
  if (!p || !handle) return fault('a draw without a program');
  const here = p.name || p.id;
  use(p, here);
  if (!p.ready) {
    const ext = real.getExtension.call(gl, 'KHR_parallel_shader_compile');
    if (ext && !real.getProgramParameter.call(gl, handle, ext.COMPLETION_STATUS_KHR)) note(`${here}: drawn before the browser had finished linking it`);
    if (!real.getProgramParameter.call(gl, handle, G.LINK_STATUS)) return fault(`${here}: is not linked`);
    p.ready = true;
    p.attribs = [];
    for (let i = 0; i < real.getProgramParameter.call(gl, handle, G.ACTIVE_ATTRIBUTES); i++) {
      const a = real.getActiveAttrib.call(gl, handle, i);
      if (!a.name.startsWith('gl_')) p.attribs.push({ name: a.name, type: a.type, at: real.getAttribLocation.call(gl, handle, a.name) });
    }
    for (let i = 0; i < real.getProgramParameter.call(gl, handle, G.ACTIVE_UNIFORMS); i++) {
      const u = real.getActiveUniform.call(gl, handle, i);
      if (SAMPLER[u.type]) for (let k = 0; k < u.size; k++) {
        const name = u.size > 1 ? u.name.replace('[0]', `[${k}]`) : u.name;
        p.samplers.push({ name, type: u.type, at: real.getUniformLocation.call(gl, handle, name) });
      }
    }
  }
  // The books against the browser's own.
  if ((of(real.getParameter.call(gl, G.VERTEX_ARRAY_BINDING)) ?? plain) !== vao) fault('books: another VertexArray is bound than noted');
  use(vao, here);
  let last = from + count - 1;
  if (type) {
    const b = vao.index;
    if (!b) return fault(`${here}: no index buffer`);
    use(b, `${here}: the indices`);
    if (from + count * SIZE[type] > b.size) return fault(`${here}: reads indices beyond their end`);
    const key = `${type} ${from} ${count}`;
    if (!b.most.has(key)) {
      const list = new ({ 1: Uint8Array, 2: Uint16Array, 4: Uint32Array }[SIZE[type]]!)(b.index!.buffer as ArrayBuffer, from, count);
      let most = 0;
      for (const x of list) if (x > most) most = x;
      b.most.set(key, most);
    }
    last = b.most.get(key)!;
  }
  for (const a of p.attribs!) {
    const s = vao.slots[a.at];
    if (!s?.on) {
      fault(`${here}: attribute ${a.name} has no array`);
      continue;
    }
    if (!s.buf) {
      fault(`${here}: attribute ${a.name} has no buffer`);
      continue;
    }
    use(s.buf, `${here}: attribute ${a.name}`);
    if (INTS.has(a.type) !== s.whole) fault(`${here}: attribute ${a.name} is of the wrong kind`);
    const each = s.n * SIZE[s.type], step = s.stride || each;
    const used = s.divisor ? Math.ceil(instances / s.divisor) : last + 1;
    if (used > 0 && s.offset + (used - 1) * step + each > s.buf.size) fault(`${here}: attribute ${a.name} is read beyond its end`);
  }
  vao.slots.forEach((s, i) => {
    if (!s?.on || p.attribs!.some((a) => a.at === i)) return;
    if (!s.buf || s.buf.died >= 0) note(`${here}: an array that it does not use is on and has ${s.buf ? 'a deleted' : 'no'} buffer`);
  });
  whole(gl, drawInto, here);
  for (const s of p.samplers) {
    const t = units[real.getUniform.call(gl, handle, s.at)]?.get(SAMPLER[s.type]);
    if (!t) {
      fault(`${here}: ${s.name} has no texture`);
      continue;
    }
    use(t, `${here}: ${s.name}`);
    if (drawInto && [...drawInto.at.values()].includes(t)) fault(`${here}: ${s.name} is read while it is drawn into`);
    if (t.state === 'dropped') fault(`${here}: ${s.name} had been thrown away`);
    if (t.state === 'empty') note(`${here}: ${s.name} was never written (zero)`);
  }
  if (drawInto) for (const [k, x] of drawInto.at) {
    if (x.state === 'dropped') note(`${here}: draws on ${k === G.DEPTH_ATTACHMENT ? 'depth' : k === G.STENCIL_ATTACHMENT ? 'stencil' : 'colour'} that had been thrown away and not cleared`);
    x.state = 'written';
  }
}
wrap('drawArrays', (gl, a, go) => { look(gl, a[2], 0, a[1], 1); return go(); });
wrap('drawArraysInstanced', (gl, a, go) => { look(gl, a[2], 0, a[1], a[3]); return go(); });
wrap('drawElements', (gl, a, go) => { look(gl, a[1], a[2], a[3], 1); return go(); });
wrap('drawElementsInstanced', (gl, a, go) => { look(gl, a[1], a[2], a[3], a[4]); return go(); });

const contexts: GL[] = [];
const get = HTMLCanvasElement.prototype.getContext as Any;
HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, k: string, ...a: Any[]) {
  const c = get.call(this, k, ...a);
  if (k === 'webgl2' && c && !contexts.includes(c)) contexts.push(c);
  return c;
} as Any;
const check = () => {
  for (const gl of contexts) for (let e = real.getError.call(gl); e; e = real.getError.call(gl)) {
    fault(`error ${e}`);
    if (e === G.CONTEXT_LOST_WEBGL) break;
  }
};
const raf = requestAnimationFrame.bind(window);
window.requestAnimationFrame = (f) => raf((t) => {
  if (t !== stamp) {
    check();
    stamp = t;
    frame++;
  }
  const was = { ...Object.fromEntries(Object.entries(totals).map(([k, v]) => [k, v.made - v.gone])) };
  const d = draws;
  f(t);
  const now = Object.entries(totals).map(([k, v]) => [k, v.made - v.gone - (was[k] ?? 0)] as const).filter((x) => x[1]);
  if (now.length && d !== draws) events.push({ frame, ms: Math.round(performance.now()), what: now.map(([k, n]) => `${k} ${n > 0 ? '+' : ''}${n}`).join(', ') });
});
Object.assign(window, {
  lives: {
    at: (s: string) => { moment = s; events.push({ frame, ms: Math.round(performance.now()), what: `== ${s}` }); },
    tick: () => { check(); frame++; },
    told: () => { check(); return { frame, draws, totals, faults: [...faults], notes: [...notes], events }; },
  },
});
export {};
