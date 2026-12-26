import type { IUniform, Material, Object3D } from 'three';
import { drawn } from './inspect';

/** Pictures that are kept, and every how many of them. */
const KEPT = 24;
const EVERY = 2;

const numbers = (v: unknown): number[] | null => {
  if (typeof v === 'number') return [v];
  if (Array.isArray(v)) return v.length <= 2 ? v.flatMap((x) => numbers(x) ?? []) : null;
  if (v && typeof v === 'object' && 'toArray' in v && !('elements' in v)) return (v as { toArray(): number[] }).toArray();
  return null;
};
const short = (n: number) => (Number.isFinite(n) ? Math.round(n * 1000) / 1000 : String(n));

/**
 * The last moments before a picture is lost: how long each picture took, and
 * the small uniforms that moved meanwhile. Only numbers that lie in memory
 * anyway are read; nothing is asked of the graphics card.
 */
export class Tail {
  private rows: { at: number; took: number; values: number[][] }[] = [];
  private names: string[] = [];
  private sources: IUniform[] = [];
  private n = 0;
  private slowest = 0;
  private sum = 0;

  /** What is watched from now on. */
  watch(roots: Object3D[]) {
    const all = new Map<string, IUniform>();
    for (const o of roots.flatMap(drawn)) for (const [name, u] of Object.entries((o.material as Material & { uniforms?: Record<string, IUniform> }).uniforms ?? {})) if (numbers(u?.value)?.length) all.set(name, u);
    this.names = [...all.keys()];
    this.sources = [...all.values()];
    this.begin();
  }
  /** Another part of the test begins. */
  begin() {
    this.rows = [];
    this.n = this.slowest = this.sum = 0;
  }
  add(at: number, took: number) {
    this.n++;
    this.sum += took;
    this.slowest = Math.max(this.slowest, took);
    if (this.n % EVERY) return;
    this.rows.push({ at: Math.round(at), took: Math.round(took), values: this.sources.map((u) => numbers(u.value) ?? []) });
    if (this.rows.length > KEPT) this.rows.shift();
  }
  /** Pictures since the last beginning, with the time from one to the next. */
  pace() {
    return { pictures: this.n, meanMs: this.n ? Math.round((this.sum / this.n) * 10) / 10 : 0, slowestMs: Math.round(this.slowest) };
  }
  /** Oldest first. What did not move is given once. */
  tell() {
    const moved: Record<string, unknown> = {};
    const still: Record<string, unknown> = {};
    this.names.forEach((name, i) => {
      const seen = this.rows.map((r) => r.values[i].map(short));
      if (!seen.length) return;
      if (new Set(seen.map(String)).size > 1) moved[name] = seen;
      else still[name] = seen[0];
    });
    return { ...this.pace(), at: this.rows.map((r) => r.at), tookMs: this.rows.map((r) => r.took), moved, still };
  }
}
