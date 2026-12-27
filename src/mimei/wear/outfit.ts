import { BufferGeometry, Group, Mesh, Vector3, Vector4, type Matrix4, type ShaderMaterial, type Texture } from 'three';
import type { Player } from '../core/player';
import { Small } from '../face/small';
import { EYES } from '../face/worn';
import type { Figure } from '../world/figure';
import { SOLID, sew } from './cut';
import { gown } from './gown';
import { FIRST, clothOf, tintOf, type Form, type Fringe, type Looks, type Mien } from './me';
import { comb, skull, type Skull, type Tresses } from './tresses';

const KIND: Record<Looks['wear'], number> = { cloak: 0, down: 1, robe: 2, haori: 3, dress: 4 };

/** Whatever the visitor wears instead of the hood: a whole head, hair, and clothes with sleeves. */
export class Outfit {
  group = new Group();
  private gown: Mesh<BufferGeometry, ShaderMaterial>;
  private kind = { value: 0 };
  /** The sheet its skirt hangs on, once she kneels. */
  readonly sheet = { uSheet: { value: null as Texture | null }, uSheetSize: { value: new Vector4() } };
  private cloth = new Vector3();
  private line = new Vector3();
  private closet = new Map<string, Promise<BufferGeometry>>();
  private styles = new Map<string, Tresses>();
  private far: Skull;
  private turn = 0;
  now: Looks = { ...FIRST };

  static async load(figure: Figure, coarse: boolean) {
    return new Outfit(figure, await Small.load(true), coarse);
  }
  private constructor(private figure: Figure, private head: Small, private coarse: boolean) {
    const moves = figure.moves;
    head.wear(moves);
    const { far, cap } = skull(head.data.at, head.data.tri, head.locks);
    this.far = far;
    head.scalp = far;
    head.crown(cap);
    this.gown = new Mesh(new BufferGeometry(), gown({ ...moves, ...this.sheet, uUnder: { value: 0 }, uKind: this.kind, uCloth: { value: this.cloth }, uLine: { value: this.line } }));
    this.gown.frustumCulled = false;
    this.group.add(this.gown, head.group);
    this.group.visible = false;
  }

  /** False if something else was wished for in the meantime. */
  async dress(to: Looks, wait: () => Promise<unknown> = () => new Promise((r) => setTimeout(r, 0))) {
    const turn = ++this.turn;
    let g: BufferGeometry | null = null;
    if (to.wear !== 'cloak') {
      const { wear } = to;
      let made = this.closet.get(wear);
      if (!made) this.closet.set(wear, (made = sew(wear, this.coarse ? 0.0155 : 0.0115, wait)));
      g = await made;
      if (turn !== this.turn) return false;
    }
    if (to.wear !== 'cloak') this.style(to);
    this.now = { ...to };
    if (g) this.gown.geometry = g;
    this.kind.value = KIND[to.wear];
    const [cloth, line] = clothOf(to);
    this.cloth.set(...cloth);
    this.line.set(...line);
    this.group.visible = to.wear !== 'cloak';
    this.figure.don(to.wear === 'cloak' ? 'hood' : to.wear === 'down' ? 'cloak' : 'none', cloth, line);
    return true;
  }
  private combed = '';
  private style(to: Looks) {
    const { hair, wear } = to;
    this.head.tint.set(...tintOf(to));
    const key = `${hair} ${wear}`;
    if (key === this.combed) return;
    this.combed = key;
    let t = this.styles.get(key);
    // From the head into the figure and its clothes, and back again.
    const solid: Skull = ([x, y, z]) => SOLID[wear](x * 1.06, EYES.y + y * 1.06, EYES.z + z * 1.06) / 1.06;
    if (!t) this.styles.set(key, (t = comb(hair, this.head.locks, this.far, solid, this.coarse ? 1.7 : 1)));
    this.head.comb(t);
  }
  rest(seconds: number) {
    this.head.rest(seconds);
  }
  /** On her knees: where her trunk is. */
  stoop(low: Matrix4 | null) {
    this.head.low = low;
  }
  mould(form: Form | undefined) {
    this.head.mould(form);
  }
  deck(l: Looks) {
    this.head.deck(l);
  }
  fringe(kind: Fringe | null) {
    this.head.fringe(kind);
  }
  feel(mien: Mien | null, held: boolean) {
    this.head.feel(mien, held);
  }
  update(dt: number, time: number, p: Player, eye: Vector3) {
    if (this.group.visible) this.head.update(dt, time, p, eye);
  }
}
