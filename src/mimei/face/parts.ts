import { Texture } from 'three';
import { buildHead, type Meta } from './head';
import type { HairData } from './hair';
import { picture, type Parts } from './her';
import { bytes, decode } from './packed';

/** Everything the finale draws her with, about four megabytes. */
const FILES = [
  'head.bin',
  'skin.webp',
  'relief.webp',
  'lid.webp',
  'lidmask.webp',
  'smile.webp',
  'her.json',
  'lash.bin',
  'hood.bin',
  'hoodhair.bin',
  'hoodfine.bin',
] as const;
export type Files = (name: (typeof FILES)[number]) => ArrayBuffer;
export async function fetchAll(): Promise<Files> {
  const got = await Promise.all(FILES.map((n) => bytes(`/mimei/face/${n}`)));
  return (name) => got[FILES.indexOf(name)];
}

const image = async (raw: ArrayBuffer, srgb: boolean) =>
  picture(
    new Texture(await createImageBitmap(new Blob([raw], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })),
    srgb,
  );

function head(raw: ArrayBuffer) {
  const { meta, f } = decode<Meta>(raw),
    open = f.open as Float32Array;
  for (let i = 0; i < open.length; i++) open[i] += meta.lo[i % 3];
  return buildHead(meta, open, f.closed as Float32Array, f.smile as Float32Array, (n) => f[n]);
}

export async function person(file: Files): Promise<Parts> {
  const small = JSON.parse(new TextDecoder().decode(file('her.json'))) as Pick<Parts, 'eyes' | 'lidWindow' | 'foldWindow'>;
  const [skin, relief, lid, lidMask, fold] = await Promise.all([
    image(file('skin.webp'), true),
    image(file('relief.webp'), false),
    image(file('lid.webp'), true),
    image(file('lidmask.webp'), false),
    image(file('smile.webp'), false),
  ]);
  const l = decode<{ n: number; k: number }>(file('lash.bin'));
  return {
    d: head(file('head.bin')),
    skin,
    relief,
    lid,
    lidMask,
    fold,
    ...small,
    lash: { ...l.meta, info: l.f.info as Float32Array, pts: l.f.at as Float32Array },
  };
}

export function hair(raw: ArrayBuffer): HairData {
  const { meta, f } = decode<{ count: number; points: number; lights: number; lo: number[]; span: number }>(raw);
  const { count, points, lights, lo, span } = meta,
    q = f.at,
    l = f.lit;
  const at = new Float32Array(q.length);
  for (let i = 0; i < at.length; i++) at[i] = lo[i % 3] + q[i] * span;
  // the light was kept for every second point
  const lit = new Uint8Array(count * points * 4);
  for (let p = 0; p < points; p++) {
    const x = (p * (lights - 1)) / (points - 1),
      a = Math.min(Math.floor(x), lights - 2),
      t = x - a;
    for (let i = 0; i < count; i++)
      for (let c = 0; c < 4; c++) {
        const j = (i * lights + a) * 4 + c;
        lit[(i * points + p) * 4 + c] = l[j] + (l[j + 4] - l[j]) * t + 0.5;
      }
  }
  return { count, points, info: f.info as Uint8Array, at, lit };
}
