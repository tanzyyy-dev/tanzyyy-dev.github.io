/** What pack_page.py wrote: whole numbers as differences to their neighbours, bytes sorted by weight, gzip. */
export type Numbers = Float32Array | Uint8Array | Int8Array | Uint16Array | Int16Array | Uint32Array;
export interface Packed<M> {
  meta: M;
  f: Record<string, Numbers>;
}
const MAKE = { u1: Uint8Array, i1: Int8Array, u2: Uint16Array, i2: Int16Array, u4: Uint32Array, f4: Float32Array } as const;
type Row = [name: string, type: keyof typeof MAKE, rows: number, columns: number, order: number, run: number, factor: number, bytes: number];
/** The bytes of a file, unpacked if they are packed; `came` hears how many have arrived. */
export async function bytes(url: string, came: (n: number) => void = () => {}): Promise<ArrayBuffer> {
  const r = await fetch(url);
  if (!r.ok || !r.body) throw new Error(`${url}: ${r.status}`);
  const parts: Uint8Array<ArrayBuffer>[] = [],
    from = r.body.getReader();
  for (;;) {
    const { done, value } = await from.read();
    if (done) break;
    came(value.byteLength);
    parts.push(value as Uint8Array<ArrayBuffer>);
  }
  const all = new Blob(parts),
    top = new Uint8Array(await all.slice(0, 2).arrayBuffer());
  return top[0] === 0x1f && top[1] === 0x8b
    ? new Response(all.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    : all.arrayBuffer();
}
export function decode<M>(raw: ArrayBuffer): Packed<M> {
  const b = new Uint8Array(raw),
    size = new DataView(raw).getUint32(0, true),
    head = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + size))) as { meta: M; arrays: Row[] };
  let at = 4 + size;
  const f: Record<string, Numbers> = {};
  for (const [name, type, n, k, order, run, factor, w] of head.arrays) {
    const len = n * k,
      out = new MAKE[type](len);
    for (let c = 0; c < k; c++) {
      let v = 0,
        d = 0;
      for (let i = 0; i < n; i++) {
        const j = at + c * n + i;
        let z = b[j];
        if (w > 1) z += b[j + len] * 256;
        if (w > 2) z += b[j + len * 2] * 65536;
        if (w > 3) z += b[j + len * 3] * 16777216;
        const e = z % 2 ? -(z + 1) / 2 : z / 2,
          s = i % run;
        if (s === 0) {
          v = e;
          d = 0;
        } else if (order === 2 && s > 1) {
          d += e;
          v += d;
        } else {
          d = e;
          v += e;
        }
        out[i * k + c] = factor === 1 ? v : v * factor;
      }
    }
    at += len * w;
    f[name] = out;
  }
  return { meta: head.meta, f };
}

/** What pack.py wrote: a header, then every array as differences to the row before, its bytes sorted by weight. */
export interface Pack<M> {
  meta: M;
  get(name: string): Float32Array<ArrayBuffer>;
  index(name: string): Uint32Array<ArrayBuffer>;
}
export function unpack<M>(raw: ArrayBuffer): Pack<M> {
  const b = new Uint8Array(raw),
    size = new DataView(raw).getUint32(0, true),
    head = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + size))) as { meta: M; arrays: [string, number, number, number, number][] };
  let at = 4 + size;
  const where = new Map<string, { n: number; k: number; step: number; w: number; at: number }>();
  for (const [name, n, k, step, w] of head.arrays) {
    where.set(name, { n, k, step, w, at });
    at += n * k * w;
  }
  const read = <A extends Float32Array | Uint32Array>(name: string, make: (n: number) => A): A => {
    const q = where.get(name);
    if (!q) throw new Error(`no array ${name}`);
    const { n, k, step, w } = q,
      len = n * k,
      out = make(len);
    for (let c = 0; c < k; c++) {
      let v = 0;
      for (let i = 0; i < n; i++) {
        const j = q.at + c * n + i;
        let z = b[j];
        if (w > 1) z += b[j + len] * 256;
        if (w > 2) z += b[j + len * 2] * 65536;
        v += z & 1 ? -(z + 1) / 2 : z / 2;
        out[i * k + c] = step ? v * step : v;
      }
    }
    return out;
  };
  return { meta: head.meta, get: (n) => read(n, (l) => new Float32Array(l)), index: (n) => read(n, (l) => new Uint32Array(l)) };
}
