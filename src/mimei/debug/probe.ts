import type { Object3D, WebGLRenderer, WebGLRenderTarget } from 'three';
import { hash, inspect, nameOf, type Drawn } from './inspect';
import type { Journal } from './journal';

/** Pictures between two looks at the counters. */
const BEAT = 30;

/**
 * Stands beside the renderer and writes down what is asked of it: every shader
 * before it is compiled, and everything that is drawn before it is drawn for
 * the first time. It never waits for the card. Only whether a picture is
 * finished is asked, and one at a time; `?fence=0` leaves that out as well, for
 * finding out whether being watched changes anything.
 */
export class Probe {
  frames = 0;
  /** Of these only some are drawn, or none. The passes that make the picture are always drawn. */
  alone: { of: Set<Object3D>; now: Set<Object3D> } | null = null;
  /** What is being drawn right now, for whoever listens to WebGL from outside. */
  drawing = '';
  private known = new Set<string>();
  private subject = '';
  private texts = new WeakMap<WebGLShader, string>();
  private parts = new WeakMap<WebGLProgram, string[]>();
  private fence: { sync: WebGLSync; frame: number } | null = null;
  private done = 0;
  private c: WebGL2RenderingContext;

  constructor(private gl: WebGLRenderer, private book: Journal, private fenced = true) {
    const c = (this.c = gl.getContext() as WebGL2RenderingContext);
    const { texts, parts } = this;
    const source = c.shaderSource.bind(c);
    c.shaderSource = (s, text) => {
      texts.set(s, hash(text));
      source(s, text);
    };
    const attach = c.attachShader.bind(c);
    c.attachShader = (p, s) => {
      parts.set(p, [...(parts.get(p) ?? []), texts.get(s) ?? '?']);
      attach(p, s);
    };
    const compile = c.compileShader.bind(c);
    c.compileShader = (s) => {
      const what = `shader ${texts.get(s)}`;
      book.begin(what, this.subject || undefined);
      compile(s);
      book.end(what);
    };
    const link = c.linkProgram.bind(c);
    c.linkProgram = (p) => {
      const what = `link ${(parts.get(p) ?? []).join('/')}`;
      book.begin(what, this.subject || undefined);
      link(p);
      book.end(what);
    };
    const draw = gl.renderBufferDirect;
    gl.renderBufferDirect = (camera, scene, geometry, material, object, group) => {
      if (this.alone?.of.has(object) && !this.alone.now.has(object)) return;
      this.drawing = nameOf(object);
      const target = gl.getRenderTarget() as WebGLRenderTarget | null;
      const key = `${geometry.id}:${material.id}:${target?.texture.id ?? 0}`;
      if (this.known.has(key)) {
        draw(camera, scene, geometry, material, object, group);
        return;
      }
      this.known.add(key);
      const what = `draw ${nameOf(object)} into ${target ? `${target.texture.name || 'target'} ${target.width}x${target.height}x${target.samples || 1}` : 'screen'}`;
      this.subject = what;
      const { attributes, faults, ...rest } = inspect({ ...object, geometry, material } as unknown as Drawn);
      book.begin(what, { ...rest, attributes, ...(faults.length ? { faults } : {}) });
      draw(camera, scene, geometry, material, object, group);
      book.end(what);
      this.subject = '';
    };
  }

  /** Whatever is compiled now belongs to this. */
  about(what: string) {
    this.subject = what;
  }

  /** A picture has been handed over. */
  frame() {
    this.frames++;
    const { c } = this;
    if (c.isContextLost()) return;
    if (this.fenced) {
      if (this.fence && c.getSyncParameter(this.fence.sync, c.SYNC_STATUS) === c.SIGNALED) {
        this.done = this.fence.frame;
        c.deleteSync(this.fence.sync);
        this.fence = null;
      }
      const sync = this.fence ? null : c.fenceSync(c.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (sync) this.fence = { sync, frame: this.frames };
    }
    if (this.frames % BEAT !== 1) return;
    const { render, memory, programs } = this.gl.info;
    const now: Record<string, number> = { frames: this.frames, calls: render.calls, triangles: render.triangles, points: render.points, geometries: memory.geometries, textures: memory.textures, programs: programs?.length ?? 0 };
    if (this.done) now.finishedByCard = this.done;
    this.book.count(now);
  }

  /** The last picture that was handed over, and the last one known to be finished: what stopped the card lies between them. */
  last() {
    return { handedOver: this.frames, finished: this.done };
  }

  /** Settles when the card has finished everything it was given. Asks now and then and never blocks. */
  async finished(ms = 10e3) {
    const { c } = this;
    const sync = c.fenceSync(c.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) return false;
    c.flush();
    const end = performance.now() + ms;
    let done = false;
    while (!done && !c.isContextLost() && performance.now() < end) {
      await new Promise((r) => setTimeout(r, 30));
      done = c.getSyncParameter(sync, c.SYNC_STATUS) === c.SIGNALED;
    }
    c.deleteSync(sync);
    return done && !c.isContextLost();
  }

  /** Asks the card whether something was wrong. That makes it wait, so only between two parts of a test. */
  errors(where: string) {
    const { c } = this;
    const names: string[] = [];
    for (let i = 0; i < 8; i++) {
      const e = c.getError();
      if (e === c.NO_ERROR) break;
      names.push(['INVALID_ENUM', 'INVALID_VALUE', 'INVALID_OPERATION', 'INVALID_FRAMEBUFFER_OPERATION', 'OUT_OF_MEMORY', 'CONTEXT_LOST_WEBGL'].find((n) => c[n as 'INVALID_ENUM'] === e) ?? `0x${e.toString(16)}`);
      if (e === c.CONTEXT_LOST_WEBGL) break;
    }
    this.book.note(`errors after ${where}`, names.length ? names : 'none');
    return names;
  }

  /** What the browser tells about the card. */
  static facts(c: WebGL2RenderingContext) {
    const more = c.getExtension('WEBGL_debug_renderer_info');
    const n = (k: keyof WebGL2RenderingContext) => c.getParameter(c[k] as number) as unknown;
    return {
      webgl: `${n('VERSION')} / ${n('SHADING_LANGUAGE_VERSION')}`,
      card: more ? `${c.getParameter(more.UNMASKED_VENDOR_WEBGL)} / ${c.getParameter(more.UNMASKED_RENDERER_WEBGL)}` : `${n('VENDOR')} / ${n('RENDERER')}`,
      limits: { texture: n('MAX_TEXTURE_SIZE'), samples: n('MAX_SAMPLES'), attributes: n('MAX_VERTEX_ATTRIBS'), varyings: n('MAX_VARYING_VECTORS'), vertexUniforms: n('MAX_VERTEX_UNIFORM_VECTORS'), fragmentUniforms: n('MAX_FRAGMENT_UNIFORM_VECTORS') },
      context: c.getContextAttributes(),
      extensions: (c.getSupportedExtensions() ?? []).join(' '),
    };
  }
}
