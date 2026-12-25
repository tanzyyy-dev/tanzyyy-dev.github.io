import { Mesh, Vector3, Vector4, type BufferGeometry, type IUniform, type Object3D, type ShaderMaterial, type Texture } from 'three';
import type { Player } from '../core/player';
import { SKIRTS, sew } from '../wear/cut';
import type { Looks } from '../wear/me';
import { gown } from '../wear/gown';
import { Sheet, ring, type Ground, type P } from './drape';
import { Hands } from './hands';
import { Limbs } from './limbs';

type Wear = Looks['wear'];
const TOP: Record<'cloak' | 'robe' | 'haori' | 'dress', number> = { cloak: 1.13, robe: 0.98, haori: 0.96, dress: 0.95 };
/** By how much a skirt is gathered on her knees. */
const GATHER = { cloak: 0.36, robe: 0.36, haori: 0.36, dress: 0.33 };
/** The cloak without its folds; see `cloak` in world/figure.ts. */
const step = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const CLOAK = (y: number): P => {
  const h = (y - 0.03) / 1.36;
  const r = (0.345 - 0.13 * step(0, 0.78, h) + 0.018 * Math.exp(-(((h - 0.8) / 0.1) ** 2))) * (1 - 0.52 * step(0.86, 1, h));
  return [r * 1.08, r * 0.84, 0.035 * h * h];
};

/**
 * Everything of the visitor that is only needed where she uses her hands: the
 * bones, the hands themselves, and cloth that lies on her knees.
 */
export class Whole {
  readonly limbs = new Limbs();
  readonly parts: Object3D[] = [];
  private sheets = new Map<string, Sheet>();
  private under: Mesh<BufferGeometry, ShaderMaterial>;
  private underSheet = { uSheet: { value: null as Texture | null }, uSheetSize: { value: new Vector4() } };
  private inner = new Vector3();
  private trim = new Vector3();
  private wait = 0;
  /** 1: a robe under a cloak; 2: with the arms drawn in. */
  private sleeves = { value: 1 };

  /** `moves` are the uniforms of the figure. */
  static async load(moves: Record<string, IUniform>, coarse: boolean, wait: () => Promise<unknown>) {
    const hands = Hands.load(moves);
    const robe = await sew('robe', coarse ? 0.0155 : 0.0115, wait);
    return new Whole(moves, await hands, robe, coarse);
  }
  private constructor(private moves: Record<string, IUniform>, private hands: Hands, robe: BufferGeometry, private coarse: boolean) {
    // Under a cloak there is a plain robe of the same wool.
    this.under = new Mesh(robe, gown({ ...moves, ...this.underSheet, uKind: { value: 2 }, uUnder: this.sleeves, uCloth: { value: this.inner }, uLine: { value: this.trim } }));
    this.under.frustumCulled = false;
    this.parts.push(this.under, ...hands.meshes);
    this.show(false);
  }
  private show(on: boolean, cloaked = false) {
    for (const h of this.hands.meshes) h.visible = on;
    this.under.visible = on && cloaked;
  }
  private sheet(name: keyof typeof TOP) {
    let s = this.sheets.get(name);
    if (!s) {
      const cloak = name === 'cloak';
      s = new Sheet(ring(cloak ? CLOAK : SKIRTS[name]), TOP[name], 0.03, cloak, this.coarse ? 56 : 72, this.coarse ? 24 : 30);
      this.sheets.set(name, s);
    }
    return s;
  }

  get up() {
    return this.limbs.k > 0;
  }
  /** Down on her knees, on ground that rises like this. */
  kneel(on: boolean, ground?: Ground) {
    const { limbs } = this;
    if (on && !limbs.k) for (const s of this.sheets.values()) s.reset();
    if (ground) limbs.ground = ground;
    limbs.down = on;
    this.wait = 0;
  }

  /** On her feet at once. */
  reset() {
    this.limbs.k = 0;
    this.limbs.down = false;
    this.limbs.lean = this.limbs.twist = 0;
    this.moves.uKneel.value = 0;
    this.show(false);
  }

  update(dt: number, _p: Player, wear: Wear, outer: { uSheet: IUniform; uSheetSize: IUniform }) {
    const { limbs, moves } = this;
    if (!limbs.down && !limbs.k) {
      moves.uKneel.value = 0;
      this.show(false);
      return;
    }
    this.wait += dt;
    const cloaked = (limbs.cloaked = wear === 'cloak' || wear === 'down');
    limbs.update(dt);
    moves.uKneel.value = limbs.k;
    moves.uHips.value.copy(limbs.hips);
    moves.uChest.value.copy(limbs.chest);
    limbs.arms.forEach((a, i) => moves.uArm.value[i].copy(a));
    this.hands.update(limbs.hands);
    this.show(limbs.k > 0.02, cloaked);
    // On the way up and down the arms are inside the cloak.
    const hidden = cloaked && limbs.k < 0.75;
    this.sleeves.value = hidden ? 2 : 1;
    if (hidden) for (const h of this.hands.meshes) h.visible = false;
    const loose = limbs.down ? 1 : 1 - 0.35 * (1 - limbs.k) ** 3;
    const hold = (p: P): P => {
      const w = step(0.95, 1.22, p[1]);
      const [a, b] = [at.set(...p).applyMatrix4(limbs.hips), to.set(...p).applyMatrix4(limbs.chest)];
      return [a.x + (b.x - a.x) * w, a.y + (b.y - a.y) * w, a.z + (b.z - a.z) * w];
    };
    const lay = (name: keyof typeof TOP, u: { uSheet: IUniform; uSheetSize: IUniform }) => {
      const s = this.sheet(name);
      const over = name === 'cloak' ? limbs.legs.concat(limbs.trunk).map((l) => ({ ...l, r: l.r + 0.022, q: l.q + 0.022 })) : limbs.legs;
      s.update(dt, hold, over, limbs.ground, loose, GATHER[name] * step(0, 0.9, limbs.k), limbs.moving || this.wait < 2.2);
      u.uSheet.value = s.texture;
      (u.uSheetSize.value as Vector4).copy(s.size);
    };
    if (cloaked) {
      lay('cloak', moves as never);
      lay('robe', this.underSheet);
      this.inner.copy(moves.uWool.value).multiply(WOOL).multiplyScalar(0.9);
      this.trim.copy(moves.uLining.value).multiply(LINING).multiplyScalar(0.5);
    } else lay(wear as 'robe', outer);
  }
}
const [at, to] = [new Vector3(), new Vector3()];
const WOOL = new Vector3(0.102, 0.105, 0.131);
const LINING = new Vector3(0.42, 0.085, 0.045);
