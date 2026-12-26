import { ImageBitmapLoader, LinearFilter, NoColorSpace, Texture } from 'three';

/** Connections drop now and then on the move: ask a few times before giving up. */
async function patiently<T>(ask: () => Promise<T>, times = 4): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await ask();
    } catch (e) {
      if (i >= times) throw e;
      await new Promise((r) => setTimeout(r, 800 * i));
    }
  }
}

/** The baked light of the museum. */
export async function lightmap(name: string, small: boolean) {
  const loader = new ImageBitmapLoader();
  loader.setOptions({ colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const t = new Texture(await patiently(() => loader.loadAsync(`/mimei/light/${name}${small ? '-small' : ''}.webp`)));
  t.name = `light-${name}`;
  t.colorSpace = NoColorSpace;
  t.flipY = false;
  t.generateMipmaps = false;
  t.minFilter = t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}
