import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType } from 'three';
import { mulberry } from '../world/kit';

/**
 * One tileable texture feeds all surface detail.
 * rg: slope of the height field, b: height, a: cracks and pits.
 *
 * Gradient noise bent by itself, so that no lattice shows through.
 */
export function noiseTexture(size = 512) {
  const rnd = mulberry(20261222);
  const lattice = (cells: number) => {
    const g = new Float32Array(cells * cells * 2);
    for (let i = 0; i < cells * cells; i++) {
      const a = rnd() * Math.PI * 2;
      g[i * 2] = Math.cos(a);
      g[i * 2 + 1] = Math.sin(a);
    }
    return g;
  };
  const noise = (g: Float32Array, cells: number, u: number, v: number) => {
    let x = u * cells;
    let y = v * cells;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    x -= x0;
    y -= y0;
    const mask = cells - 1; // cells is a power of two
    const i0 = x0 & mask;
    const i1 = (x0 + 1) & mask;
    const j0 = (y0 & mask) * cells;
    const j1 = ((y0 + 1) & mask) * cells;
    const sx = x * x * x * (x * (x * 6 - 15) + 10);
    const sy = y * y * y * (y * (y * 6 - 15) + 10);
    const a = (j0 + i0) * 2;
    const b = (j0 + i1) * 2;
    const c = (j1 + i0) * 2;
    const d = (j1 + i1) * 2;
    const n00 = g[a] * x + g[a + 1] * y;
    const n10 = g[b] * (x - 1) + g[b + 1] * y;
    const n01 = g[c] * x + g[c + 1] * (y - 1);
    const n11 = g[d] * (x - 1) + g[d + 1] * (y - 1);
    return (n00 + (n10 - n00) * sx) * (1 - sy) + (n01 + (n11 - n01) * sx) * sy;
  };

  const warpA = lattice(4);
  const warpB = lattice(4);
  const warpC = lattice(16);
  const octaves: { g: Float32Array; cells: number; gain: number }[] = [];
  let gain = 1;
  for (let cells = 4; cells <= size / 2; cells *= 2) {
    octaves.push({ g: lattice(cells), cells, gain });
    gain *= 0.56;
  }
  const veins = [lattice(4), lattice(8), lattice(16)];

  const height = new Float32Array(size * size);
  const crack = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u0 = x / size;
      const v0 = y / size;
      const w = noise(warpC, 16, u0, v0) * 0.022;
      const u = u0 + noise(warpA, 4, u0, v0) * 0.13 + w;
      const v = v0 + noise(warpB, 4, u0, v0) * 0.13 - w;
      let h = 0;
      for (const o of octaves) h += noise(o.g, o.cells, u, v) * o.gain;
      const i = y * size + x;
      height[i] = h;
      // Veins: the zero crossings of a coarser field, broken up by a finer one.
      const r0 = Math.abs(noise(veins[0], 4, u, v) + h * 0.02);
      const r1 = Math.abs(noise(veins[1], 8, u, v) + h * 0.03);
      const keep = noise(veins[2], 16, u, v) - 0.02;
      const thin = (r: number, width: number) => Math.max(0, 1 - r / width);
      crack[i] = Math.min(1, Math.max(thin(r0, 0.014), thin(r1, 0.017) * 0.6) * Math.max(0, Math.min(1, keep * 5)) + Math.max(0, h * -1.5 - 0.78));
    }
  }
  // Spread the heights evenly around one half.
  let mean = 0;
  let power = 0;
  for (const h of height) mean += h;
  mean /= height.length;
  for (const h of height) power += (h - mean) ** 2;
  const spread = 0.19 / Math.sqrt(power / height.length);
  for (let i = 0; i < height.length; i++) height[i] = Math.min(1, Math.max(0, 0.5 + (height[i] - mean) * spread));

  const data = new Uint8Array(size * size * 4);
  const mask = size - 1;
  const relief = (x: number, y: number) => {
    const j = (y & mask) * size + (x & mask);
    return height[j] - crack[j] * 0.1;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      data[i * 4] = Math.max(0, Math.min(255, 127.5 + (relief(x + 1, y) - relief(x - 1, y)) * 1150));
      data[i * 4 + 1] = Math.max(0, Math.min(255, 127.5 + (relief(x, y + 1) - relief(x, y - 1)) * 1150));
      data[i * 4 + 2] = height[i] * 255;
      data[i * 4 + 3] = crack[i] * 255;
    }
  }
  const t = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
