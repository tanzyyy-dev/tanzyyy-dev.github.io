import { BufferAttribute, BufferGeometry, Vector3 } from 'three';

export interface Meta {
  lo: number[];
  welded: number;
  count: number;
  ballL: number[];
  ballR: number[];
  /** the line where the closed lids meet */ lidline?: number[][];
}
export interface HeadData {
  meta: Meta;
  geometry: BufferGeometry;
  field: (n: string) => ArrayLike<number>;
  shapes: Record<'open' | 'closed' | 'smile', Float32Array>;
  normals: Record<'open' | 'closed' | 'smile', Float32Array>;
  tri: Uint32Array;
}

/** Normals of a shape; vertices that share a place share their normal, so no seam of the texture is seen. */
function normalsOf(p: Float32Array, tri: Uint32Array, weld: Uint32Array, welded: number) {
  const s = new Float32Array(welded * 3),
    out = new Float32Array(p.length);
  for (let i = 0; i < tri.length; i += 3) {
    const a = tri[i] * 3,
      b = tri[i + 1] * 3,
      c = tri[i + 2] * 3;
    const ux = p[b] - p[a],
      uy = p[b + 1] - p[a + 1],
      uz = p[b + 2] - p[a + 2],
      vx = p[c] - p[a],
      vy = p[c + 1] - p[a + 1],
      vz = p[c + 2] - p[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    for (const k of [tri[i], tri[i + 1], tri[i + 2]]) {
      const w = weld[k] * 3;
      s[w] += x;
      s[w + 1] += y;
      s[w + 2] += z;
    }
  }
  for (let i = 0; i < weld.length; i++) {
    const w = weld[i] * 3,
      l = Math.hypot(s[w], s[w + 1], s[w + 2]) || 1;
    out[i * 3] = s[w] / l;
    out[i * 3 + 1] = s[w + 1] / l;
    out[i * 3 + 2] = s[w + 2] / l;
  }
  return out;
}
/** From places in metres, shifts of the two other faces, and the other numbers of every point. */
export function buildHead(
  meta: Meta,
  open: Float32Array,
  closed: Float32Array,
  smile: Float32Array,
  field: (n: string) => ArrayLike<number>,
): HeadData {
  const n = meta.count,
    add = (d: Float32Array) => {
      const p = new Float32Array(n * 3);
      for (let i = 0; i < n * 3; i++) p[i] = open[i] + d[i];
      return p;
    };
  const shapes = { open, closed: add(closed), smile: add(smile) };
  const tri = field('tri') as Uint32Array,
    weld = field('weld') as Uint32Array;
  const normals = {
    open: normalsOf(open, tri, weld, meta.welded),
    closed: normalsOf(shapes.closed, tri, weld, meta.welded),
    smile: normalsOf(shapes.smile, tri, weld, meta.welded),
  };
  const g = new BufferGeometry();
  g.setIndex(new BufferAttribute(tri, 1));
  const f32 = (name: string, a: Float32Array) => g.setAttribute(name, new BufferAttribute(a, 3));
  // Four to a corner, though only three are read: graphics chips fetch whole words of four bytes.
  const n16 = (a: Float32Array) => {
    const o = new Int16Array((a.length / 3) * 4);
    for (let i = 0; i < a.length; i++) o[Math.floor(i / 3) * 4 + (i % 3)] = Math.round(a[i] * 32767);
    return new BufferAttribute(o, 4, true);
  };
  f32('position', open);
  f32('aClosed', shapes.closed);
  f32('aSmile', shapes.smile);
  g.setAttribute('normal', n16(normals.open));
  g.setAttribute('aClosedN', n16(normals.closed));
  g.setAttribute('aSmileN', n16(normals.smile));
  g.setAttribute('aUv', new BufferAttribute(field('uv') as Uint16Array, 2, true));
  const sky = ['open', 'closed', 'smile'].map((s) => field('sky_' + s)),
    gap = field('gap'); // 27 numbers in seven vec4
  for (let k = 0; k < 7; k++) {
    const a = new Int8Array(n * 4);
    for (let i = 0; i < n; i++)
      for (let c = 0; c < 4; c++) {
        const j = k * 4 + c;
        if (j < 27) a[i * 4 + c] = sky[Math.floor(j / 9)][i * 9 + (j % 9)];
        else a[i * 4 + c] = Math.round((gap[i] / 255) * 127);
      }
    g.setAttribute('aSky' + k, new BufferAttribute(a, 4, true));
  }
  g.setAttribute('aPart', new BufferAttribute(field('part') as Uint8Array, 4, true));
  return { meta, geometry: g, field, shapes, normals, tri };
}
export const mood = {
  uBlink: { value: 0 },
  uSmile: { value: 0 },
  uGaze: { value: [new Vector3(0, 0, 1), new Vector3(0, 0, 1)] },
  uBallL: { value: new Vector3() },
  uBallR: { value: new Vector3() },
};
/** GLSL: the living surface. blink 0 open, 1 closed: the lids slide over the eyeball and over the bulge of the cornea. */
export const FACE = /* glsl */ `
  in vec3 aClosed; in vec3 aSmile; in vec3 aClosedN; in vec3 aSmileN; in vec2 aUv; in vec4 aPart; uniform float uBlink; uniform float uSmile;
  uniform vec3 uGaze[2]; uniform vec3 uBallL; uniform vec3 uBallR;
  /* radius of the eyeball where it is seen under the angle whose cosine is c, in metres */
  float eyeRadius(float c) { float a = acos(clamp(c, -1.0, 1.0)); return 0.01449 + 0.00163 * smoothstep(0.0, 0.52, 0.52 - a); }
  vec3 lids(vec3 a, vec3 b, float t, out float near) {
    bool left = a.x > 0.0; vec3 C = left ? uBallL : uBallR, g = left ? uGaze[0] : uGaze[1]; vec3 p = a - C, q = b - C;
    float ra = length(p), rb = length(q); p /= max(ra, 1e-6); q /= max(rb, 1e-6); float w = acos(clamp(dot(p, q), -1.0, 1.0));
    vec3 d = w < 1e-3 ? unit(mix(p, q, t)) : (sin((1.0 - t) * w) * p + sin(t * w) * q) / max(sin(w), 1e-4); float r = mix(ra, rb, t);
    near = 1.0 - smoothstep(0.0165, 0.0185, r); float least = eyeRadius(dot(d, g)) + 0.00028;
    /* the lining of the socket stays behind the eyeball */
    r = mix(r, max(r, least), smoothstep(0.0, 0.05, w) * step(0.0, d.z) * smoothstep(0.01425, 0.01455, min(ra, rb))); return C + d * r;
  }
  void face(out vec3 p, out vec3 n) {
    float near; vec3 d = aClosed - position; p = position; n = normal;
    if (dot(d, d) > 1e-11) { p = lids(position, aClosed, uBlink, near); n = mix(normal, aClosedN, uBlink); }
    float k = uSmile * (1.0 - 0.65 * uBlink * (1.0 - smoothstep(0.004, 0.024, abs(position.y - 0.302)))); p += (aSmile - position) * k;
    n = unit(n + (aSmileN - normal) * k);
  }
`;
