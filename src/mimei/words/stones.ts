import { BufferGeometry, Group, Mesh, type CanvasTexture, type ShaderMaterial } from 'three';
import type { Lang } from '../ui/text';
import { block, carve, geometry, hew, open, type Field, type P } from '../world/carve';
import { weathered } from '../world/masonry';
import { Quads, carved, paint, sheet } from '../world/script';
import { LINES } from './swarm';

const { sin, cos, ceil } = Math;
/** Most pieces of writing on all stones together. */
const SLOTS = 35;
const CELL = 128;

/** What stands on a stone, from top to bottom: single letters, or in English a few short rows. */
export function pieces(line: string, lang: Lang) {
  if (lang === 'ja') return [...line];
  const out: string[] = [];
  let now = '';
  for (const w of line.split(' ')) {
    if (now && `${now} ${w}`.length > 11) {
      out.push(now);
      now = w;
    } else now = now ? `${now} ${w}` : w;
  }
  return [...out, now];
}

/** Five stones in the sea, one for each line. Japanese is read from the right. */
export const stoneAt = (i: number, lang: Lang) => {
  const a = (i - (LINES - 1) / 2) * 0.185 * (lang === 'ja' ? -1 : 1);
  return { x: sin(a) * 28, z: -cos(a) * 28, a };
};
const TALL = 9.4;

export async function build(lang: Lang, coarse: boolean, wait: () => Promise<unknown>) {
  const group = new Group();
  const { material, fires } = weathered();
  const ja = lang === 'ja';
  const half = ja ? 1.35 : 2.15;
  const from: P = [-half - 0.2, -1.2, -0.75];
  const to: P = [half + 0.2, TALL + 0.3, 0.75];
  for (let i = 0; i < LINES; i++) {
    await wait();
    const tall = TALL - [0.5, 0, 0.9, 0.2, 0.7][i];
    const body: Field = (x, y, z) => block([x, y, z], [0, tall / 2 - 0.5, 0], [half, tall / 2 + 0.5, 0.52], 0.08);
    const rough = hew(body, from, to, 15, 0.3, 90 + i);
    // The side that is written on stays even.
    const f: Field = (x, y, z) => (z > 0.3 ? Math.min(rough(x, y, z), block([x, y, z], [0, tall / 2 - 0.2, 0.2], [half * 0.9, tall / 2 - 0.35, 0.32], 0.04)) : rough(x, y, z));
    const { pos, idx } = carve(f, from, to, coarse ? 0.23 : 0.17);
    const stone = new Mesh(geometry(pos, idx, { aShade: { size: 2, of: (x, y, z, n) => [0.3 + 0.7 * open(f, x, y, z, n, [0.15, 0.4, 0.9]), 0] } }, f, 0.03), material);
    const p = stoneAt(i, lang);
    stone.position.set(p.x, 0, p.z);
    stone.rotation.y = -p.a;
    stone.frustumCulled = false;
    group.add(stone);
  }

  const cols = ja ? 8 : 4;
  const wide = ja ? CELL : CELL * 4;
  const { c, t } = sheet(cols * wide, LINES * CELL);
  const writing = new Mesh(new BufferGeometry(), carved(t, SLOTS)) as Mesh<BufferGeometry, ShaderMaterial>;
  writing.material.uniforms.uCarve.value = 0.7;
  // Here nothing can be read before it has been written.
  writing.material.uniforms.uWord = { value: 0 };
  writing.frustumCulled = false;
  writing.renderOrder = 5;
  group.add(writing);
  return { group, fires, writing: new Writing(lang, writing, c, t, cols, wide) };
}

/** The poem on the five stones, letter by letter. */
export class Writing {
  /** For every line, where its pieces are in the world. */
  spots: { x: number; y: number; z: number }[][] = [];
  private slots: number[] = [];

  constructor(private lang: Lang, private mesh: Mesh<BufferGeometry, ShaderMaterial>, private c: CanvasRenderingContext2D, private t: CanvasTexture, private cols: number, private wide: number) {}

  /** Carve another poem. Nothing of it can be read yet. */
  carve(poem: string[]) {
    const { c, t, cols, wide, lang } = this;
    const ja = lang === 'ja';
    const { width, height } = c.canvas;
    c.save();
    c.globalCompositeOperation = 'copy';
    c.fillStyle = '#000';
    c.fillRect(0, 0, width, height);
    c.restore();
    const q = new Quads();
    this.spots = [];
    this.slots = [];
    let slot = 0;
    for (const [i, line] of poem.entries()) {
      const p = stoneAt(i, lang);
      const all = pieces(line, lang);
      const size = ja ? Math.min(1.25, 7 / all.length) : 1.02;
      this.slots.push(slot);
      this.spots.push(all.map((piece, n) => {
        const [x, y] = [(n % cols) * wide, i * CELL];
        paint(c, x + 2, y + 2, wide - 4, CELL - 4, { lines: [piece], vertical: ja, size: ja ? 0.84 : 0.62 });
        const high = 8.2 - size * (n + 0.5) - (ja ? (i % 2) * 0.5 : 0.9);
        const at = { x: p.x + sin(-p.a) * 0.545, y: high, z: p.z + cos(-p.a) * 0.545 };
        const [hw, hh] = ja ? [size * 0.5, size * 0.5] : [size * 1.92, size * 0.48];
        q.add([at.x, at.y, at.z], [cos(p.a) * hw, 0, sin(p.a) * hw], [0, hh, 0], [x / width, y / height, (x + wide) / width, (y + CELL) / height], slot++);
        return at;
      }));
    }
    this.mesh.geometry.dispose();
    this.mesh.geometry = q.geometry();
    t.needsUpdate = true;
    (this.mesh.material.uniforms.uGlow.value as Float32Array).fill(0);
    (this.mesh.material.uniforms.uRead.value as Float32Array).fill(0);
  }

  /** How much of a line has been written, 0 to 1. Calls back for every piece that lights up. */
  update(dt: number, line: number, written: number, lit: (at: { x: number; y: number; z: number }, i: number) => void) {
    const glow = this.mesh.material.uniforms.uGlow.value as Float32Array;
    const read = this.mesh.material.uniforms.uRead.value as Float32Array;
    this.spots.forEach((all, i) => {
      const n = i < line ? all.length : i > line ? 0 : Math.min(all.length, ceil(written * all.length - 0.02));
      all.forEach((at, j) => {
        const s = this.slots[i] + j;
        const on = j < n;
        if (on && read[s] === 0) {
          glow[s] = 5;
          lit(at, i);
        }
        read[s] = on ? Math.min(1, read[s] + dt * 1.3 + 1e-4) : 0;
        glow[s] += ((on ? 1.7 : 0.05) - glow[s]) * (1 - Math.exp(-dt * 1.4));
      });
    });
  }
}
