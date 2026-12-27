import { CircleGeometry, DoubleSide, GLSL3, Group, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Matrix4, Mesh, PlaneGeometry, Quaternion, Scene, ShaderMaterial, Vector3 } from 'three';
import { GLOW, Glow } from '../beast/glow';
import { BORN, DYES, LOOKS, MIXED, TRAITS, alike, changed, looksOf, type Looks, type Trait } from '../beast/looks';
import type { Pup } from '../beast/pup';
import { clamp, mix } from '../core/director';
import type { View } from '../core/rig';
import { SAFE } from '../core/safe';
import type { Playing } from '../core/sound';
import { GLSL, uniforms } from '../core/shared';
import type { Realm, Stage } from '../stage';
import { EYES } from '../face/worn';
import * as me from '../wear/me';
import { block, carve, geometry, hew, limb, open, type Field, type P } from '../world/carve';
import { OPEN_AIR } from '../world/loose';
import { Mason, paving, weathered } from '../world/masonry';
import { ASIDE, BESIDE, CLOTHS, FACING, FLOOR, FRAME, HOME, MIRROR, STAND, START, colliders, floors, mirror } from './place';

const { sin, cos, PI, hypot, exp, floor, max, min, abs, random } = Math;
const any = (n: number) => 1 + floor(random() * n);
/** Any but the one there is now. */
const other = <T>(all: readonly T[], not: T) => {
  const rest = all.filter((q) => q !== not);
  return rest[floor(random() * rest.length)];
};
const wrap = (a: number) => Math.atan2(sin(a), cos(a));

/**
 * A place for changing: seven lengths of dyed cloth in the morning wind, and a
 * water that stands upright. Whoever stands before it is seen from within it.
 */
export class Room implements Realm {
  scene = new Scene();
  outside = true;
  floors = floors;
  colliders = colliders;
  framing = { distance: 5.4, pitch: 0.1, rise: 1.55, fov: 46 };
  pace = 4;
  chase: { view: View; ear: Vector3; lamp: Vector3; near: boolean; leap(): void } | null = null;
  /** Who stands on the stone. */
  private who: 'me' | 'dog' = 'dog';
  /** How near the eyes are: 0 sees everything, 1 the hair, 2 the face. */
  private nearness = 0;
  private closer = 0;
  /** What is left of a turn on the spot, in radians. */
  private twirl = 0;
  private glow = new Glow(12);
  private fires: ReturnType<typeof weathered>['fires'] = [];
  private stream: Playing | null = null;
  private asked = '';
  private since = 0;
  /** From where one looks: round the dog, above it, and how far off. */
  private round = 0;
  private above = 0.24;
  private far = 1;
  private turning = 0;
  private press: { x: number; y: number; t: number; way: number } | null = null;
  private busy = false;

  constructor(private s: Stage) {}
  private get pup() {
    return this.s.companion as Pup | null;
  }

  async prepare() {
    const { s, scene } = this;
    const { group, fires } = await build(s.quality.mobile, () => new Promise((r) => setTimeout(r, 0)));
    this.fires = fires;
    scene.add(group, this.glow.points);
    s.sound.preload('stream', 'shakesmall');
    s.sound.preloadInstrument('glass');
    await s.engine.gl.compileAsync(scene, s.engine.camera, s.engine.scene).catch(() => {});
  }

  /* ----------------------------------------------------- coming and going */

  async enter() {
    const { s } = this;
    await s.director.scene(async () => {
      s.input.release();
      s.ui.say('', 0);
      s.ui.hint(null);
      await s.fade(0, 0.7);
      s.cross(this);
      s.save.dog ??= { ...BORN };
      this.asked = '';
      s.stand(START.x, START.z, START.heading, FLOOR.y);
      s.companion?.come();
      this.stream = s.sound.play('stream', { loop: true, gain: 0.16, rate: 1.25, at: { x: mirror.x, y: 1.2, z: mirror.z }, reach: 5, echo: 0.3, attack: 1.5 });
      s.persist();
      await s.fade(1, 1.2);
    });
    if (s.realm === this) s.ui.label(s.text.dress.work);
  }

  left() {
    const { s } = this;
    this.close();
    this.stream?.stop(1);
    this.stream = null;
    s.rig.view = null;
    s.ui.ask(null);
    s.ui.label(null);
    s.ui.hint(null);
  }

  private async back() {
    const { s } = this;
    await s.director.scene(async () => {
      await s.fade(0, 0.6);
      const home = s.arena?.home;
      s.arena?.leave();
      if (home) s.stand(...home);
      s.companion?.come();
      s.persist();
      await s.fade(1, 0.9);
    });
  }

  /* ------------------------------------------------------ before the water */

  private async open(who: 'me' | 'dog') {
    const { s, pup } = this;
    if (!pup || this.chase || this.busy) return;
    this.busy = true;
    this.who = who;
    this.nearness = this.twirl = 0;
    this.closer = 0;
    s.input.release();
    s.ui.label(null);
    s.ui.hint(null);
    if (who === 'me') {
      s.save.me ??= { ...me.FIRST };
      // Fetched while the eyes are still on their way.
      void s.wardrobe().catch(console.warn);
    }
    // It hops onto the stone by itself, or next to it, while the eyes go into the water.
    const seat = who === 'me' ? { x: BESIDE.x, z: BESIDE.z } : { x: 0, z: 0 };
    pup.lead = { ...seat, pace: 2.6 };
    this.round = this.turning = 0;
    this.above = who === 'me' ? 0.06 : 0.2;
    this.far = 1;
    this.since = 0;
    this.chase = {
      view: { eye: new Vector3(), at: new Vector3(), fov: 32 },
      ear: new Vector3(0, 1.6, 0),
      lamp: new Vector3(sin(FACING + 0.75) * 1.15, 2.15, cos(FACING + 0.75) * 1.15),
      near: who === 'me',
      leap: () => {},
    };
    if (who === 'me') {
      s.figure.pose(true);
      this.showMe();
    }
    else this.show();
    this.look(0);
    s.rig.blendTime = 1.9;
    s.input.strike = (x, y) => (this.press = { x, y, t: 0, way: 0 });
    for (let t = 0; t < 40 && hypot(pup.x - seat.x, pup.z - seat.z) > 0.12; t++) await s.director.wait(0.05);
    this.busy = false;
    if (!this.chase) return;
    pup.lead = null;
    pup.audience = this.chase.view.eye;
    pup.driven = { x: pup.x, y: pup.y, z: pup.z, heading: pup.heading, speed: 0, turning: 0, air: false, rise: 0, dazed: 0 };
  }
  private close() {
    const { s, pup } = this;
    if (!this.chase) return;
    this.chase = null;
    this.press = null;
    s.input.strike = null;
    s.rig.blendTime = 1.8;
    s.ui.wardrobe(null);
    s.ui.hint(null);
    if (pup) {
      pup.driven = pup.audience = pup.lead = null;
    }
    s.figure.pose(false);
    s.persist();
  }

  private show() {
    const { s } = this;
    const t = s.text.dress;
    s.ui.wardrobe({
      name: t.place,
      rows: TRAITS.map((k) => ({
        key: k,
        name: t.traits[k],
        options: LOOKS[k].map((id) => ({ id, name: (t.kinds[k] as Record<string, string>)[id], tint: k === 'dye' ? css(DYES[id as keyof typeof DYES]?.[0]) : undefined })),
        mix: k === 'dye' ? { id: MIXED, now: () => this.s.save.dog!.mix ?? '#808080', set: (hex: string) => this.mixDog(hex), done: () => s.persist() } : undefined,
      })),
      now: () => this.s.save.dog! as Record<Trait, string>,
      idle: (k) => k === 'dye' && this.s.save.dog!.wear === 'none',
      pick: (k, id) => this.change(changed(this.s.save.dog!, k as Trait, id)),
      acts: [
        [t.trick, () => this.pup?.call()],
        [t.any, () => this.change(this.surprise())],
        [t.born, () => this.change({ ...BORN, mix: this.s.save.dog!.mix })],
      ],
      done: [t.done, () => this.close()],
      mixer: t.mixer,
    });
    s.ui.hint(document.body.dataset.touch ? t.touch1 : t.mouse);
  }
  private showMe(page: 'clothes' | 'face' | 'deck' | 'form' = 'clothes') {
    const face = page === 'face';
    const deck = page === 'deck';
    const { s } = this;
    const t = s.text.dress;
    const now = () => this.s.save.me!;
    const row = (k: me.Trait) => ({
      key: k as string,
      name: t.my.traits[k],
      options: me.LOOKS[k].map((id) => ({ id: id as string, name: (t.my.kinds[k] as Record<string, string>)[id], tint: css(me.HUES[k]?.[id]) })),
      mix: me.hued(k) ? { id: me.MIXED, now: () => now().mix?.[k] ?? '#808080', set: (hex: string) => this.mix(k, hex), done: () => s.persist() } : undefined,
    });
    const door = (name: string, to: 'clothes' | 'face' | 'deck' | 'form') => ({ key: '', name, options: [], go: () => this.showMe(to) });
    const any = (all: readonly me.Trait[]) => this.wear(me[all === me.DECKED ? 'shown' : 'looksOf']({ ...now(), ...Object.fromEntries(all.map((k) => [k, other<string>((k === 'wear' ? me.LOOKS.wear.slice(1) : me.LOOKS[k]).filter((id) => id !== me.MIXED), now()[k])])) } as me.Looks));
    this.closer = page === 'clothes' ? 0 : 2;
    this.part = page === 'form' ? me.PARTS[0] : null;
    if (page === 'form') {
      const measure = (id: me.Measure) => {
        const way = me.turned.includes(id) ? -1 : 1;
        return { name: t.my.measures[id], now: () => way * (now().form?.[id] ?? 0), set: (v: number) => this.reshape({ ...now().form, [id]: way * v }), done: () => s.persist() };
      };
      s.ui.wardrobe({
        name: t.form,
        rows: [
          ...me.PARTS.map((k) => ({
            key: k as string,
            name: t.my.parts[k],
            options: [],
            pads: me.PADS[k].map(([name, x, y]) => ({ name: t.my.pads[name], x: measure(x), y: measure(y) })),
            sliders: me.MEASURES[k].filter((id) => !me.PADS[k].some((p) => (p as readonly string[]).includes(id, 1))).map(measure),
          })),
          door(t.face, 'face'), door(t.deck, 'deck'), door(t.clothes, 'clothes'),
        ],
        now: () => ({}),
        idle: () => false,
        tall: true,
        open: (k) => (this.part = k as me.Part),
        pick: () => {},
        acts: [
          [t.any, () => (this.reshape(me.anyForm()), s.persist())],
          [t.partless, () => (this.reshape(me.without(now().form, this.part!)), s.persist())],
          [t.formless, () => (this.reshape(undefined), s.persist())],
        ],
        done: [t.done, () => this.close()],
      });
      s.ui.hint(t.shaping);
      this.since = 0;
      return;
    }
    s.ui.wardrobe({
      name: face ? t.face : deck ? t.deck : t.mine,
      rows: face ? [...me.PAINTED.map(row), ...me.FELT.map(row), door(t.deck, 'deck'), door(t.clothes, 'clothes'), door(t.form, 'form')]
        : deck ? [...me.DECKED.map(row), door(t.clothes, 'clothes'), door(t.face, 'face'), door(t.form, 'form')]
        : [...me.WORN.map(row), door(t.face, 'face'), door(t.deck, 'deck'), door(t.form, 'form')],
      now: () => now() as Record<me.Trait, string>,
      idle: () => false,
      tall: true,
      open: (k) => (this.closer = face ? 2 : deck ? (k === 'pin' || k === 'gem' ? 1.35 : 1.8) : k === 'hair' || k === 'tint' ? 1 : 0),
      pick: (k, id) => this.wear(me.changed(now(), k as me.Trait, id)),
      acts: face
        ? [[t.shut, () => s.figure.rest(2.6)], [t.any, () => any(me.PAINTED)], [t.bare, () => this.wear({ ...now(), ...me.BARE })]]
        : deck ? [[t.twirl, () => (this.twirl ||= 2 * PI)], [t.any, () => any(me.DECKED)], [t.undeck, () => this.wear({ ...now(), ...me.PLAINLY })]]
        : [[t.twirl, () => (this.twirl ||= 2 * PI)], [t.any, () => any(me.WORN)], [t.first, () => this.wear({ ...me.FIRST, mix: now().mix, form: now().form })]],
      done: [t.done, () => this.close()],
      mixer: t.mixer,
    });
    if (this.since < 9) s.ui.hint(document.body.dataset.touch ? t.touch1 : t.mouse);
  }
  /** However fast the finger is, the face is made anew once in a frame. */
  private reshape(form: me.Form | undefined) {
    const { s } = this;
    s.save.me = me.looksOf({ ...s.save.me!, form });
    if (this.shaping) return;
    this.shaping = true;
    requestAnimationFrame(() => {
      this.shaping = false;
      s.figure.mould(s.save.me!.form);
    });
  }
  private shaping = false;
  /** The part of the face that is being shaped. */
  private part: me.Part | null = null;
  /** Which part a finger has met: the nearest one, as long as it is on the head at all. */
  private feature(o: Vector3, d: Vector3): me.Part | null {
    const { player } = this.s;
    const [c, n] = [cos(player.heading), sin(player.heading)];
    const off = ([x, y, z]: readonly number[]) => {
      const [hx, hy, hz] = [EYES.x + 1.06 * x, EYES.y + 1.06 * y, EYES.z + 1.06 * z];
      return new Vector3(player.x + hx * c + hz * n, player.y + hy, player.z + hz * c - hx * n).sub(o).cross(d).length();
    };
    const near = ([['brow', 0.034, 0.021, 0.015], ['brow', -0.034, 0.021, 0.015], ['eye', 0.030, 0, 0.012], ['eye', -0.030, 0, 0.012], ['nose', 0, -0.030, 0.035], ['mouth', 0.010, -0.068, 0.020], ['mouth', -0.010, -0.068, 0.020]] as const)
      .map(([k, ...at]) => [k, off(at)] as const).sort((a, b) => a[1] - b[1])[0];
    return near[1] < 0.022 ? near[0] : off([0, -0.03, -0.02]) < 0.11 ? 'outline' : null;
  }
  /** The colour changes under the finger, without a sound. */
  private mix(k: me.Hued, hex: string) {
    const { s } = this;
    const to = me.looksOf({ ...s.save.me!, [k]: me.MIXED, mix: { ...s.save.me!.mix, [k]: hex } });
    s.save.me = to;
    if (k !== 'dye') s.figure.paint(to);
    if (k === 'dye' || k === 'tint') void s.wardrobe().then((o) => o.dress(s.save.me!)).catch(console.warn);
  }
  private mixDog(hex: string) {
    const { s, pup } = this;
    s.save.dog = looksOf({ ...s.save.dog!, dye: MIXED, mix: hex });
    void pup?.body.dress(s.save.dog, () => new Promise((r) => setTimeout(r, 0))).catch(console.warn);
  }
  private wear(to: me.Looks) {
    const { s } = this;
    const from = s.save.me!;
    if (me.alike(from, to)) return;
    s.save.me = to;
    s.persist();
    const news = me.TRAITS.filter((k) => from[k] !== to[k]);
    s.figure.paint(to);
    s.ui.tell(news.filter((k) => to[k] !== me.MIXED).map((k) => (s.text.dress.my.kinds[k] as Record<string, string>)[to[k]]).join(' '));
    const sewn = !me.alike(from, to, me.WORN);
    void (sewn ? s.wardrobe().then((o) => o.dress(to)) : Promise.resolve(true)).then((ok) => {
      if (!ok || s.realm !== this || !this.chase) return;
      const { sound, player } = s;
      const cloth = from.wear !== to.wear;
      const at = { x: player.x, y: player.y + (cloth ? 0.9 : 1.55), z: player.z };
      if (cloth) sound.play(`cloth${any(4)}`, { gain: 0.7, rate: 0.9 + random() * 0.15, at, echo: 0.2 });
      if (cloth || from.hair !== to.hair) s.spray.burst(at, { count: 60, out: 0.7, up: 0.5, wide: cloth ? 0.42 : 0.2, size: 0.013, glow: 1, weight: 0.06, life: 1.1 });
      sound.note('glass', [74, 77, 81, 86, 72, 88, 84, 79, 91, 93][me.TRAITS.indexOf(news[0])] ?? 81, { gain: 0.16, at, echo: 0.6 });
    }).catch(console.warn);
  }
  /** Something else than now, in every respect that can be seen. */
  private surprise() {
    const now = this.s.save.dog!;
    return looksOf({ ears: other(LOOKS.ears, now.ears), cut: other(LOOKS.cut, now.cut), coat: other(LOOKS.coat, now.coat), wear: other(LOOKS.wear, now.wear), dye: other(LOOKS.dye.filter((d) => d !== MIXED), now.dye), mix: now.mix });
  }

  private change(to: Looks) {
    const { s, pup } = this;
    const from = s.save.dog!;
    if (!pup || alike(from, to)) return;
    s.save.dog = looksOf(to);
    s.persist();
    s.ui.tell(TRAITS.filter((k) => from[k] !== to[k] && to[k] !== MIXED).map((k) => (s.text.dress.kinds[k] as Record<string, string>)[to[k]]).join(' '));
    const { sound } = s;
    const at = { x: pup.x, y: pup.y + 0.35, z: pup.z };
    void pup.body.dress(s.save.dog, () => new Promise((r) => setTimeout(r, 0))).then((ok) => {
      if (!ok || s.realm !== this || !this.chase) return;
      const cut = !alike(from, to, ['ears', 'cut']);
      const cloth = from.wear !== to.wear;
      if (cloth) sound.play(`cloth${any(4)}`, { gain: 0.55, rate: 1.2 + random() * 0.15, at, echo: 0.2 });
      if (cut && !s.settings.calm) pup.shake();
      if (cut || cloth) s.spray.burst(at, { count: 44, out: 0.55, up: 0.5, wide: 0.26, size: 0.013, glow: 1, weight: 0.06, life: 1.1 });
      sound.note('glass', [74, 77, 81, 86, 88][TRAITS.findIndex((k) => from[k] !== to[k])] ?? 81, { gain: 0.16, at, echo: 0.6 });
    });
  }

  /* -------------------------------------------------------- every frame */

  tread(what: 'step' | 'jump' | 'land', hard: number) {
    const { sound, player } = this.s;
    const at = { x: player.x, y: player.y, z: player.z };
    if (what === 'land') sound.play('land', { gain: 0.35 * hard, at, echo: 0.4 });
    else sound.play(`stone${any(8)}`, { gain: 0.26, rate: 0.94 + random() * 0.12, at, reach: 9, echo: 0.4 });
  }

  frame(dt: number) {
    this.since += dt;
    if (this.chase) this.look(dt);
    this.offer();
    this.shine();
  }

  /** Whatever can be done from here. */
  private offer() {
    const { s } = this;
    const { player } = s;
    const t = s.text.dress;
    const free = s.walking && !s.director.playing && !this.chase && !!this.pup;
    const key = !free ? '' : hypot(player.x - HOME.x, player.z - HOME.z) < 1.9 ? 'home' : hypot(player.x, player.z) < 3.1 || hypot(player.x - mirror.x, player.z - mirror.z) < 2.4 ? 'dog' : '';
    if (key === this.asked) return;
    this.asked = key;
    const act = (fn: () => void) => () => {
      this.asked = '';
      fn();
    };
    if (!key) s.ui.ask(null);
    else if (key === 'home') s.ui.ask([[t.back, act(() => void this.back())]]);
    else s.ui.ask([...(s.trusts('looks') && s.trusts('face') ? [[t.me, act(() => void this.open('me'))] as [string, () => void]] : []), [t.dog, act(() => void this.open('dog'))]]);
  }

  /** The eyes are in the water. Drawing over the picture goes round the dog. */
  private look(dt: number) {
    const { s, chase, pup } = this;
    if (!chase || !pup) return;
    const { input } = s;
    this.turning += ((abs(input.move.x) > 0.15 ? input.move.x * 1.9 : 0) - this.turning) * (1 - exp(-dt * 8));
    this.round += -input.lookX * 3.4 + this.turning * dt;
    this.above = clamp(this.above + input.lookY * 2.2 - input.move.y * dt * 0.9, -0.02, 1.15);
    this.far = clamp(this.far * exp(input.zoom * 0.08), 0.62, 1.7);
    if (this.press) {
      this.press.t += dt;
      this.press.way += abs(input.lookX) + abs(input.lookY);
      if (this.press.way > 0.012 || this.press.t > 0.4) this.press = null;
      else if (!input.pressing) {
        const { o, d } = s.ray(this.press.x, this.press.y);
        const part = this.part && this.feature(o, d);
        if (part) s.ui.turnTo?.(part);
        else if (this.who === 'me' && !this.part) this.twirl ||= 2 * PI;
        this.press = null;
        pup.touch(o, d);
      }
    }
    if (input.lookX || this.turning > 0.2 || this.since > 9) s.ui.hint(null);
    input.lookX = input.lookY = input.zoom = 0;
    // The visitor steps aside, or onto the stone.
    const { player } = s;
    const mine = this.who === 'me';
    if (this.since > 0.7 && !this.aside) {
      this.aside = true;
      if (mine) player.place(0, 0, FACING - 0.10, STAND.y);
      else player.place(ASIDE.x, ASIDE.z, FACING, FLOOR.y);
    }
    if (mine && this.aside) {
      const left = this.twirl;
      this.twirl = max(0, left - dt * min(6.5, 1.2 + 3.2 * min(left, 2 * PI - left + 0.3)));
      player.heading = FACING - 0.10 - this.twirl;
      player.turning = left ? ((left - this.twirl) / max(dt, 1e-3)) * 1.4 : 0;
      player.squash = left ? 0.45 * sin(this.twirl / 2) ** 2 : 0;
    }
    const a = FACING + this.round;
    // The panel covers the lower part of the picture; the dog stands above it.
    const { innerWidth: w, innerHeight: h } = window;
    const hidden = clamp(s.ui.covered / h, 0, 0.6);
    this.hidden += (hidden - this.hidden) * (dt ? 1 - exp(-dt * 6) : 1);
    const covered = this.hidden;
    const upright = w < h;
    this.nearness += (this.closer - this.nearness) * (dt ? 1 - exp(-dt * 4) : 1);
    const n = min(1, this.nearness);
    const face = max(0, this.nearness - 1);
    const r = (mine ? mix(mix(3.5, 1.45, n), 0.92, face) : upright ? 2.0 : 1.95) * this.far * (1 + 0.45 * covered);
    const [x, y, z] = mine ? [0, STAND.y + mix(0.84, 1.47, n) + 0.045 * face, 0] : [pup.driven ? pup.x : 0, STAND.y + 0.31, pup.driven ? pup.z : 0];
    chase.view.eye.set(x + sin(a) * cos(this.above) * r, max(FLOOR.y + 0.12, y + sin(this.above) * r), z + cos(a) * cos(this.above) * r);
    if (mine) chase.view.fov = mix((upright ? 31 : 36) + 18 * covered, 32, n);
    const fov = ((chase.view.fov! * PI) / 360) * (upright ? 1.3 : 1);
    chase.view.at.set(x, y - Math.tan(fov) * r * covered * 0.92, z);

    const d = pup.driven;
    if (d && !pup.busy) {
      const turn = wrap(FACING - 0.42 - pup.heading);
      const step = clamp(turn * 5, -4, 4);
      d.turning = abs(turn) > 0.04 ? step : 0;
      d.heading = pup.heading + step * dt;
    }
  }
  private aside = false;
  /** How much of the picture the panel covers. */
  private hidden = 0;

  private shine() {
    const { glow, s, fires } = this;
    if (!this.chase) this.aside = false;
    glow.begin();
    const home = { x: HOME.x, y: FLOOR.y + 1.02, z: HOME.z };
    glow.add(home, 0.9, 1.1 + 0.1 * sin(s.time * 2.2), GLOW.light, 9);
    fires[0].set(home.x, home.y, home.z, 0.7);
    glow.end();
  }
}
const css = (c?: readonly number[]) => c && `rgb(${c.map((v) => Math.round(255 * min(1, 1.25 * v) ** (1 / 2.2))).join(' ')})`;

/* ------------------------------------------------------- stone and cloth */

const put = (x: number, y: number, z: number, yaw: number) => new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw), new Vector3(1, 1, 1));
const HANG = 2.42;

const SHAPES: { f: Field; from: P; to: P; h: number; cuts: [number, number]; at: () => Matrix4[] }[] = [
  {
    // Two posts and a lintel to hang a cloth from.
    f: (x, y, z) => min(block([abs(x), y, z], [FRAME, 1.2, 0], [0.095, 1.45, 0.095], 0.03), block([x, y, z], [0, 2.62, 0], [FRAME + 0.26, 0.10, 0.11], 0.04)),
    from: [-1.25, -0.3, -0.25], to: [1.25, 2.85, 0.25], h: 0.05, cuts: [6, 0.02],
    at: () => CLOTHS.map(({ x, z, a }) => put(x, FLOOR.y, z, a)),
  },
  {
    // The ring in which the water stands, on a foot of its own.
    f: (x, y, z) => {
      const d = hypot(x, y - MIRROR.high) - MIRROR.wide - 0.17;
      const ring = max(abs(d) - 0.17, abs(z) - 0.16);
      return max(min(ring, block([x, y, z], [0, 0.05, 0], [0.95, 0.24, 0.34], 0.05)), -(hypot(x, y - MIRROR.high) - MIRROR.wide));
    },
    from: [-1.85, -0.3, -0.45], to: [1.85, 3.4, 0.45], h: 0.055, cuts: [22, 0.035],
    at: () => [put(mirror.x, FLOOR.y, mirror.z, FACING)],
  },
  {
    f: (x, y, z) => min(
      block([x, y, z], [0, 0.32, 0], [0.24, 0.5, 0.24], 0.05), block([x, y, z], [0, 1.44, 0], [0.36 - 0.12 * (y - 1.3), 0.13, 0.36 - 0.12 * (y - 1.3)], 0.04),
      limb([abs(x), y, abs(z)], [0.2, 0.7, 0.2], [0.2, 1.4, 0.2], 0.05),
    ),
    from: [-0.5, -0.3, -0.5], to: [0.5, 1.7, 0.5], h: 0.05, cuts: [5, 0.03],
    at: () => [put(HOME.x, FLOOR.y, HOME.z, HOME.a)],
  },
];

function cloths() {
  const plane = new PlaneGeometry(1, 1, 14, 22);
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', plane.attributes.position);
  g.setAttribute('uv', plane.attributes.uv);
  g.setIndex(plane.index);
  const [at, hue, line]: number[][] = [[], [], []];
  // Each length is made of two, with a slit between them.
  for (const { x, z, a, dye } of CLOTHS) for (const side of [-1, 1]) {
    at.push(x + cos(a) * 0.37 * side, z - sin(a) * 0.37 * side, a, side);
    hue.push(...DYES[dye][0]);
    line.push(...DYES[dye][1]);
  }
  g.setAttribute('aAt', new InstancedBufferAttribute(new Float32Array(at), 4));
  g.setAttribute('aHue', new InstancedBufferAttribute(new Float32Array(hue), 3));
  g.setAttribute('aLine', new InstancedBufferAttribute(new Float32Array(line), 3));
  const mesh = new Mesh(g, new ShaderMaterial({
    glslVersion: GLSL3, side: DoubleSide, uniforms: uniforms({}),
    vertexShader: /* glsl */ `${SAFE}
      uniform float uTime;
      in vec4 aAt; in vec3 aHue, aLine;
      out vec3 vWorld; out vec2 vUv; out vec3 vHue; out vec3 vLine; out float vSide;
      void main() {
        vUv = uv; vHue = aHue; vLine = aLine; vSide = aAt.w;
        float down = 1.0 - uv.y;
        float t = uTime * 0.9 + aAt.z * 3.0 + aAt.w * 0.5;
        /* It hangs from its upper edge: the wind moves the lower one, and runs through it in waves. */
        float gust = 0.55 + 0.45 * sin(uTime * 0.31 + aAt.x * 0.4);
        float sway = down * down * (0.16 * gust + 0.09 * sin(t) * gust) + down * 0.030 * sin(t * 1.9 - down * 5.0 + uv.x * 3.0);
        float fold = 0.022 * sin(uv.x * 19.0 + 1.5 * sin(down * 2.0 + aAt.z)) * (0.4 + 0.6 * down);
        vec2 c = vec2(cos(aAt.z), -sin(aAt.z)), n = vec2(sin(aAt.z), cos(aAt.z));
        vec2 p = aAt.xy + c * position.x * 0.70 + n * (sway + fold);
        vWorld = vec3(p.x, ${(FLOOR.y + HANG).toFixed(2)} - down * 2.02 + 0.10 * sway, p.y);
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL}
      ${OPEN_AIR}
      in vec3 vWorld; in vec2 vUv; in vec3 vHue; in vec3 vLine; in float vSide; out vec4 outColor;
      void main() {
        vec3 V = unit(cameraPosition - vWorld);
        vec3 N = unit(cross(dFdx(vWorld), dFdy(vWorld)));
        if (dot(N, V) < 0.0) N = -N;
        vec2 q = vUv * vec2(0.70, 2.02);
        vec4 wide = texture(uNoise, q * 0.23 + vHue.xy), fine = texture(uNoise, q * 3.0);
        float px = max(length(dFdx(q)), length(dFdy(q)));
        if (cameraPosition.y < uPlane && vWorld.y < uPlane) discard;
        float weave = mix(1.0, 0.86 + 0.28 * (0.5 + 0.5 * sin(q.x * 900.0) * sin(q.y * 900.0)), 1.0 - smoothstep(0.0008, 0.004, px));
        /* The dye has run a little, and leaves the lower edge undyed. */
        float edge = q.y - 0.17 - 0.030 * (wide.b - 0.5) - 0.012 * (fine.b - 0.5);
        float dyed = smoothstep(-0.010, 0.014, edge);
        vec3 plain = vec3(0.50, 0.47, 0.40);
        vec3 albedo = mix(plain, vHue * (0.80 + 0.6 * wide.b), dyed) * weave * (1.0 + 0.2 * (fine.b - 0.5));
        float line = (1.0 - smoothstep(0.0, max(px, 1e-6), abs(q.y - 0.235) - 0.004)) * 0.6;
        albedo = mix(albedo, vLine, line);
        /* Thin cloth: the sun behind it shines through. */
        float sun = smoothstep(0.35, 1.0, uDawn);
        float through = sat(-dot(N, uSunDir));
        vec3 E = openSky(N) * 0.55 + openSky(-N) * 0.2 + openSun(N) * 0.55 + lampLight(vWorld, N);
        vec3 c = albedo * E + sqrt(max(albedo, 0.0)) * albedo * through * sun * vec3(2.6, 1.35, 0.72) * 0.5;
        outColor = vec4(develop(applyFog(c, vWorld, cameraPosition), vWorld), 1.0);
      }`,
  }));
  mesh.frustumCulled = false;
  return mesh;
}

/** A film of water in the ring. It gives back the sky, and lets the other side through in ripples. */
function film() {
  const mesh = new Mesh(new CircleGeometry(MIRROR.wide + 0.03, 72), new ShaderMaterial({
    glslVersion: GLSL3, side: DoubleSide, transparent: true, depthWrite: false, uniforms: uniforms({}),
    vertexShader: /* glsl */ `${SAFE}
      out vec3 vWorld; out vec2 vAt;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; vAt = position.xy; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      ${GLSL}
      in vec3 vWorld; in vec2 vAt; out vec4 outColor;
      const vec3 FRONT = vec3(${sin(FACING).toFixed(5)}, 0.0, ${cos(FACING).toFixed(5)});
      void main() {
        vec3 V = unit(cameraPosition - vWorld);
        vec3 N = dot(FRONT, V) < 0.0 ? -FRONT : FRONT;
        /* It runs down slowly in long veils. */
        vec2 q = vAt * vec2(0.55, 0.16) + vec2(0.0, uTime * 0.045);
        vec2 a = texture(uNoise, q).rg - 0.5, b = texture(uNoise, q * vec2(2.7, 2.1) + vec2(0.3, uTime * 0.05)).rg - 0.5;
        float r = length(vAt) / ${MIRROR.wide.toFixed(2)};
        vec2 slope = a * 0.34 + b * 0.22 + vAt * smoothstep(0.86, 1.0, r) * 0.35;
        vec3 side = unit(cross(vec3(0.0, 1.0, 0.0), N));
        vec3 n = unit(N + side * slope.x + vec3(0.0, slope.y, 0.0));
        vec3 R = reflect(-V, n);
        float F = 0.10 + 0.90 * pow(1.0 - sat(dot(V, n)), 4.0);
        vec3 c = atmosphere(vec3(R.x, abs(R.y), R.z)) * 0.92;
        c += vec3(2.6, 1.5, 0.9) * pow(sat(dot(R, uSunDir)), 40.0) * smoothstep(0.35, 1.0, uDawn);
        c += vec3(2.2, 1.25, 0.7) * smoothstep(0.35, 1.0, uDawn) * pow(sat(dot(-V, uSunDir)), 30.0) * smoothstep(0.02, 0.10, a.x + 0.6 * b.x);
        float alpha = clamp(0.42 + 0.5 * F + 0.9 * abs(a.x + b.x) + 0.3 * smoothstep(0.93, 1.0, r), 0.0, 0.94);
        outColor = vec4(develop(applyFog(c, vWorld, cameraPosition), vWorld), alpha);
      }`,
  }));
  mesh.position.set(mirror.x, FLOOR.y + MIRROR.high, mirror.z);
  mesh.rotation.y = FACING;
  mesh.renderOrder = 3;
  return mesh;
}

async function build(coarse: boolean, wait: () => Promise<unknown>) {
  const group = new Group();
  const { material, fires } = weathered();
  const k = new Mason();
  paving(k, [[1, 1.7], [10, 3.1], [16, 4.9], [24, FLOOR.r]], FLOOR.y);
  paving(k, [[1, 0.34], [7, STAND.r]], STAND.y, 0.16);
  group.add(new Mesh(k.build(), material));
  let seed = 90;
  for (const { f, from, to, h, cuts, at } of SHAPES) {
    await wait();
    const g = hew(f, from, to, cuts[0], cuts[1], seed++);
    const { pos, idx } = carve(g, from, to, h * (coarse ? 1.3 : 1));
    const body = geometry(pos, idx, { aShade: { size: 2, of: (x, y, z, n) => [0.3 + 0.7 * open(g, x, y, z, n, [0.12, 0.35, 0.8]), 0] } }, g, 0.02);
    const all = at();
    const mesh = new InstancedMesh(body, material, all.length);
    all.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  group.add(cloths(), film());
  return { group, fires };
}
