/**
 * Mistakes made on purpose, each with a small picture of its own, to find out
 * whether `lives.ts` sees them. What it does not see here, it cannot rule out
 * for the museum either.
 */
type GL = WebGL2RenderingContext;
interface Lives { tick(): void; told(): { faults: [string, { n: number }][]; notes: [string, { n: number }][] } }
const G = WebGL2RenderingContext;

const VS = '#version 300 es\n#define SHADER_NAME seed\nin vec2 position; in vec2 aMore; out vec2 vUv; void main() { vUv = position + aMore; gl_Position = vec4(position, 0.0, 1.0); }';
const FS = '#version 300 es\n#define SHADER_NAME seed\nprecision highp float; uniform sampler2D uMap; in vec2 vUv; out vec4 c; void main() { c = texture(uMap, vUv); }';

function set(gl: GL) {
  const p = gl.createProgram()!;
  for (const [t, s] of [[G.VERTEX_SHADER, VS], [G.FRAGMENT_SHADER, FS]] as const) {
    const sh = gl.createShader(t)!;
    gl.shaderSource(sh, s);
    gl.compileShader(sh);
    gl.attachShader(p, sh);
  }
  gl.bindAttribLocation(p, 0, 'position');
  gl.bindAttribLocation(p, 1, 'aMore');
  gl.linkProgram(p);
  gl.getProgramParameter(p, G.LINK_STATUS);
  const vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);
  const [a, b, i] = [gl.createBuffer()!, gl.createBuffer()!, gl.createBuffer()!];
  for (const [at, buffer] of [[0, a], [1, b]] as const) {
    gl.bindBuffer(G.ARRAY_BUFFER, buffer);
    gl.bufferData(G.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), G.STATIC_DRAW);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, G.FLOAT, false, 0, 0);
  }
  gl.bindBuffer(G.ELEMENT_ARRAY_BUFFER, i);
  gl.bufferData(G.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3]), G.STATIC_DRAW);
  const picture = (w = 8) => {
    const t = gl.createTexture()!;
    gl.bindTexture(G.TEXTURE_2D, t);
    gl.texStorage2D(G.TEXTURE_2D, 1, G.RGBA8, w, w);
    gl.texParameteri(G.TEXTURE_2D, G.TEXTURE_MIN_FILTER, G.NEAREST);
    return t;
  };
  const map = picture();
  gl.texSubImage2D(G.TEXTURE_2D, 0, 0, 0, 8, 8, G.RGBA, G.UNSIGNED_BYTE, new Uint8Array(256));
  const into = picture();
  const fb = gl.createFramebuffer()!;
  gl.bindFramebuffer(G.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(G.FRAMEBUFFER, G.COLOR_ATTACHMENT0, G.TEXTURE_2D, into, 0);
  gl.bindTexture(G.TEXTURE_2D, map);
  gl.viewport(0, 0, 8, 8);
  gl.useProgram(p);
  gl.clear(G.COLOR_BUFFER_BIT);
  const draw = () => gl.drawElements(G.TRIANGLES, 6, G.UNSIGNED_SHORT, 0);
  return { gl, p, vao, a, b, i, map, into, fb, picture, draw };
}
type Made = ReturnType<typeof set>;
/** What is done, and by which words it has to be found; nothing for what is right. */
const SEEDS: Record<string, [((s: Made, tick: () => void) => void), RegExp | null]> = {
  'nothing wrong': [(s, tick) => { s.draw(); tick(); s.draw(); for (let i = 0; i < 5; i++) tick(); s.gl.deleteBuffer(s.b); }, null],
  'buffer deleted, still held by a vertex array': [(s) => { s.draw(); s.gl.bindVertexArray(null); s.gl.deleteBuffer(s.b); s.gl.bindVertexArray(s.vao); s.draw(); }, /fault .*aMore: uses Buffer after its deletion/],
  'indices deleted, still held by a vertex array': [(s) => { s.gl.bindVertexArray(null); s.gl.deleteBuffer(s.i); s.gl.bindVertexArray(s.vao); s.draw(); }, /fault .*indices: uses Buffer after its deletion/],
  'attribute lost with its buffer': [(s) => { s.gl.deleteBuffer(s.b); s.draw(); }, /fault .*aMore has no buffer/],
  'vertex array of another program': [(s) => { s.gl.disableVertexAttribArray(1); s.draw(); }, /fault .*aMore has no array/],
  'attribute too short after a change of model': [(s) => { s.gl.bindBuffer(G.ARRAY_BUFFER, s.b); s.gl.bufferData(G.ARRAY_BUFFER, new Float32Array(4), G.STATIC_DRAW); s.draw(); }, /fault .*aMore is read beyond its end/],
  'indices of a larger model': [(s) => { s.gl.bufferData(G.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 9, 0, 2, 3]), G.STATIC_DRAW); s.draw(); }, /fault .*is read beyond its end/],
  'too few indices': [(s) => s.gl.drawElements(G.TRIANGLES, 9, G.UNSIGNED_SHORT, 0), /fault .*indices beyond their end/],
  'deleted texture': [(s) => { s.gl.deleteTexture(s.map); s.draw(); }, /fault .*uMap has no texture/],
  'target deleted, still held by a framebuffer': [(s) => { s.gl.bindFramebuffer(G.FRAMEBUFFER, null); s.gl.deleteTexture(s.into); s.gl.bindFramebuffer(G.FRAMEBUFFER, s.fb); s.draw(); }, /fault .*target: uses Texture after its deletion/],
  'target deleted while bound': [(s) => { s.gl.deleteTexture(s.into); s.draw(); }, /fault .*framebuffer is not complete/],
  'read while drawn into': [(s) => { s.gl.bindTexture(G.TEXTURE_2D, s.into); s.draw(); }, /fault .*read while it is drawn into/],
  'read after being thrown away': [(s) => {
    s.gl.invalidateFramebuffer(G.FRAMEBUFFER, [G.COLOR_ATTACHMENT0]);
    const other = s.picture();
    s.gl.framebufferTexture2D(G.FRAMEBUFFER, G.COLOR_ATTACHMENT0, G.TEXTURE_2D, other, 0);
    s.gl.bindTexture(G.TEXTURE_2D, s.into);
    s.draw();
  }, /fault .*uMap had been thrown away/],
  'parts of different size': [(s) => {
    const r = s.gl.createRenderbuffer();
    s.gl.bindRenderbuffer(G.RENDERBUFFER, r);
    s.gl.renderbufferStorage(G.RENDERBUFFER, G.DEPTH_COMPONENT16, 4, 4);
    s.gl.framebufferRenderbuffer(G.FRAMEBUFFER, G.DEPTH_ATTACHMENT, G.RENDERBUFFER, r);
    s.draw();
  }, /fault .*differ in size/],
  'never written': [(s) => { s.picture(); s.draw(); }, /note .*uMap was never written/],
  'drawn on what was thrown away': [(s) => { s.gl.invalidateFramebuffer(G.FRAMEBUFFER, [G.COLOR_ATTACHMENT0]); s.draw(); }, /note .*thrown away and not cleared/],
  'buffer changed between two draws': [(s) => { s.draw(); s.gl.bindBuffer(G.ARRAY_BUFFER, s.b); s.gl.bufferSubData(G.ARRAY_BUFFER, 0, new Float32Array(2)); s.draw(); }, /note .*changed after it was drawn with in the same picture/],
  'texture changed between two draws': [(s) => { s.draw(); s.gl.texSubImage2D(G.TEXTURE_2D, 0, 0, 0, 1, 1, G.RGBA, G.UNSIGNED_BYTE, new Uint8Array(4)); s.draw(); }, /note .*Texture changed after it was drawn with/],
  'deleted right after the draw': [(s) => { s.draw(); s.gl.deleteTexture(s.map); }, /note Texture deleted 0 pictures after its last use/],
  'program that cannot be linked': [(s) => {
    const p = s.gl.createProgram()!;
    s.gl.linkProgram(p);
    s.gl.useProgram(p);
    s.draw();
  }, /fault .*is not linked|fault error 1282/],
  'an error of WebGL': [(s) => { s.gl.enable(1); }, /fault error 1280/],
};
Object.assign(window, {
  seeds: Object.keys(SEEDS),
  seed(name: string) {
    const l = (window as unknown as { lives: Lives }).lives;
    const gl = document.createElement('canvas').getContext('webgl2')!;
    const [run, want] = SEEDS[name];
    run(set(gl), l.tick);
    const { faults, notes } = l.told();
    const found = [...faults.map(([s]) => `fault ${s}`), ...notes.map(([s]) => `note ${s}`)];
    return { ok: want ? found.some((s) => want.test(s)) : !found.length, found };
  },
});
export {};
