import { GLSL3, Group, Matrix4, Mesh, Quaternion, ShaderMaterial, SphereGeometry, Vector3, type BufferGeometry } from 'three';
import { clamp, ease, mix } from '../core/director';
import { SAFE } from '../core/safe';
import { GLSL, uniforms } from '../core/shared';
import { OPEN_AIR } from '../world/loose';
import { GIANT } from './form';
import { GLOW, type Glow } from './glow';
import { STONES, carveStone, type StoneName } from './shapes';
import { pressed, sew } from './clothes';
import { BORN, alike, clothOf, type Looks } from './looks';
import { Coat, partOf, skinOf, type Joint, type Skin } from './young';

/**
 * A schnauzer of separate stones that nothing but its hunger holds together.
 * A pose is a handful of numbers; from them the joints are found, the legs are
 * bent so that the feet stay where they are put, and every stone then follows
 * its place with a weight of its own. The small dog that is left of it has the
 * same joints and the same tricks, but younger proportions and a skin.
 */
export const REST = {
  /** Trunk: metres up, forwards and sideways; nose up, lean, chest turned against the hips (radians). */
  lift: 0, surge: 0, sway: 0, pitch: 0, roll: 0, bend: 0,
  /** Neck: angle above the horizon, turn. Head: up, turn, tilt. */
  neck: 1.02, neckYaw: 0, head: 0, headYaw: 0, headRoll: 0,
  jaw: 0.05, ears: 0, tail: 0, wag: 0,
  /** Hind feet lie flat, as when a dog sits. */
  squat: 0,
};
export type Pose = typeof REST;

type V = Vector3;
const v = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const { sin, cos, PI } = Math;
const [X, Y, Z] = [v(1), v(0, 1), v(0, 0, 1)];

interface Stone {
  name: StoneName;
  /** The small dog has none: its joints move a skin. */
  mesh: Mesh<BufferGeometry, ShaderMaterial> | null;
  mirror: number;
  /** How closely it follows its place. */
  grip: number;
  goal: V;
  turn: Quaternion;
  p: V;
  q: Quaternion;
  /** Coming together: from where, and how far on the way (1 is in place). */
  from: V;
  spun: Quaternion;
  join: number;
  /** Falling on its own. */
  free: { v: V; w: V } | null;
}

/** What clothes are cut around. */
const TRUNK = new Set<StoneName>(['chest', 'hips', 'neck', 'arm', 'thigh']);
const HEADS = new Set<StoneName>(['skull', 'jaw', 'ear']);
const GRIP: Partial<Record<StoneName, number>> = { chest: 30, hips: 28, plate: 20, neck: 27, skull: 26, jaw: 32, ear: 15, tail: 17, arm: 32, thigh: 30 };

/** Fetch from a small store, or make it and forget the oldest. */
function recall<T>(store: Map<string, Promise<T>>, key: string, most: number, make: () => Promise<T>) {
  let it = store.get(key);
  if (it) store.delete(key);
  else it = make();
  store.set(key, it);
  if (store.size > most) store.delete(store.keys().next().value!);
  return it;
}

export class Body {
  group = new Group();
  x = 0;
  y = 0;
  z = 0;
  heading = 0;
  /** Metres per second and radians per second; the feet keep step with them. */
  vx = 0;
  vz = 0;
  turning = 0;
  /** The pose asked for, and the one on its way there. */
  pose: Pose = { ...REST };
  now: Pose = { ...REST };
  /** How fast a pose is taken, per second. */
  quick = 9;
  /** Feet that are told where to be, in the beast's own space; w is how much they obey. */
  feet;
  /** Brightness of the fire, of the eyes, a white flash when it is hurt, black stone (0) to grey (1). */
  fire = 1;
  eyes = 1;
  flash = 0;
  pale = 0;
  /** The sun it has eaten: 0 is an empty belly. */
  sun = 1;
  /** Eyes closed: 1 is asleep. */
  shut = 0;
  /** The front leg that is held out level, or none: its skin must not twist on the way up. */
  giving = -1;
  onFoot: (x: number, z: number, hind: boolean) => void = () => {};
  readonly stones: Stone[] = [];
  /** Places in the world. */
  readonly belly = v();
  readonly mouth = v();
  readonly gaze = v(0, 0, 1);
  private joints: V[] = [];
  private phase = 0;
  private stood = [true, true, true, true];
  private eye: Mesh<SphereGeometry, ShaderMaterial>[] = [];
  private lid = 1;
  private blink = 3;
  private own = uniforms({
    uFire: { value: 1 }, uFlash: { value: 0 }, uPale: { value: 0 }, uAmbient: { value: 1 }, uGrain: { value: 1 },
  });
  private look = uniforms({ uEye: { value: 1 } });
  private material: ShaderMaterial;
  /** The small dog's skin, and for every joint the way back from the pose it was made in. */
  coat: Coat | null = null;
  private back: Matrix4[] = [];
  private last = v();

  constructor(public size = 1, readonly form = GIANT) {
    this.feet = form.feet.map(([x, z]) => ({ x, y: 0, z, w: 0, now: v(x, 0, z), hold: 0 }));
    this.group.matrixAutoUpdate = false;
    this.own.uGrain.value = size;
    this.material = stoneOfTheBeast(this.own);
    for (let i = 0; i < 18; i++) this.joints.push(v());
  }

  /** Carve and assemble; gives way to the picture between one stone and the next. */
  async build(cell: number, wait: () => Promise<unknown> = () => Promise.resolve(), looks = BORN) {
    const { alive } = this.form;
    const made = new Map<StoneName, BufferGeometry>();
    if (!alive) for (const name of STONES) {
      made.set(name, carveStone(name, cell));
      await wait();
    }
    const add = (name: StoneName, mirror = 1) => {
      const mesh = alive ? null : new Mesh(made.get(name)!, this.material);
      if (mesh) {
        mesh.matrixAutoUpdate = false;
        mesh.frustumCulled = false;
        this.group.add(mesh);
      }
      this.stones.push({ name, mesh, mirror, grip: GRIP[name] ?? 34, goal: v(), turn: new Quaternion(), p: v(), q: new Quaternion(), from: v(), spun: new Quaternion(), join: 1, free: null });
    };
    add('chest');
    add('hips');
    for (let i = 0; i < 3; i++) add('plate');
    add('neck');
    add('skull');
    add('jaw');
    add('ear');
    add('ear', alive ? 1 : -1);
    for (let i = 0; i < 2; i++) for (const n of ['arm', 'fore', 'paw'] as const) add(n);
    for (let i = 0; i < 2; i++) for (const n of ['thigh', 'shank', 'foot'] as const) add(n);
    add('tail');
    if (alive) await this.grow(cell, wait, looks);
    const ball = new SphereGeometry(1, 16, 12);
    for (let i = 0; i < 2; i++) {
      const m = new Mesh(ball, eyeball(this.look));
      m.matrixAutoUpdate = false;
      m.frustumCulled = false;
      this.eye.push(m);
      this.group.add(m);
    }
    this.settle();
  }

  /** What the small dog looks like at the moment. */
  looks: Looks = BORN;
  private cell = 0.12;
  private stand: { name: StoneName; second: boolean; at: Matrix4; scale: number }[] = [];
  /** Skins that were made not long ago, by ears and cut; and clothes, which fit every one of them. */
  private skins = new Map<string, Promise<Skin[]>>();
  private wardrobe = new Map<string, Promise<BufferGeometry>>();

  /** The skin is made around a dog that stands still with its mouth open. */
  private async grow(cell: number, wait: () => Promise<unknown>, looks: Looks) {
    const { size, x, y, z, heading } = this;
    this.size = 1;
    this.x = this.y = this.z = this.heading = 0;
    Object.assign(this.now, REST, { jaw: 0.8, ears: 0.12 });
    this.solve(0);
    let ears = 0;
    this.stand = this.stones.map((s) => {
      const scale = HEADS.has(s.name) ? this.form.head : 1;
      return { name: s.name, second: s.name === 'ear' && ears++ > 0, at: new Matrix4().compose(s.goal, s.turn, t0.setScalar(scale)), scale };
    });
    this.back = this.stand.map((j) => j.at.clone().invert());
    Object.assign(this, { size, x, y, z, heading });
    this.cell = cell;
    this.coat = new Coat(await this.skin(looks, wait), this.stand.length);
    this.group.add(...this.coat.meshes);
    this.looks = { ...BORN, ears: looks.ears, cut: looks.cut };
    await this.dress(looks, wait);
  }
  private joints4(looks: Looks, only?: Set<StoneName>): Joint[] {
    return this.stand.map(({ name, second, at, scale }) => ({ part: only && !only.has(name) ? null : partOf(name, second, looks), at, scale }));
  }
  private skin(looks: Looks, wait: () => Promise<unknown>) {
    return recall(this.skins, `${looks.ears} ${looks.cut}`, 4, async () => {
      const skins = [];
      for (const h of [this.cell, this.cell * 1.8]) skins.push(await skinOf(this.joints4(looks), [-1.75, -0.12 - 2 * h, -3.4], [1.75, 8.2, 7.4], h, wait));
      return skins;
    });
  }

  /**
   * Change its looks. What has to be made anew is made while the old stays on;
   * whoever changes their mind meanwhile gets only the last wish.
   */
  async dress(to: Looks, wait: () => Promise<unknown>) {
    const { coat } = this;
    if (!coat) return false;
    const wish = (this.wish = {});
    coat.colour(to.coat);
    clothOf(to).forEach((c, i) => coat.clothes.dye[i].setRGB(...c));
    const [skins, cloth] = await Promise.all([
      alike(to, this.looks, ['ears', 'cut']) ? null : this.skin(to, wait),
      // Clothes are cut to the natural dog, so that they fit after every visit to the hairdresser.
      to.wear === 'none' ? null : recall(this.wardrobe, to.wear, 4, () => sew(to.wear as Exclude<Looks['wear'], 'none'>, this.joints4(BORN, TRUNK), 0.085, wait)),
    ]);
    if (this.wish !== wish) return false;
    if (skins) coat.grow(skins);
    coat.clothes.put(to.wear, cloth);
    coat.press(pressed(to.wear));
    this.looks = { ...to };
    return true;
  }
  private wish = {};

  /** Everything at its place at once. */
  settle() {
    const { form } = this;
    Object.assign(this.now, this.pose);
    this.feet.forEach((f, i) => (f.w > 0.5 ? f.now.set(f.x, f.y * form.tall, f.z * form.long) : f.now.set(form.feet[i][0], 0, form.feet[i][1])));
    this.last.set(this.x, this.y, this.z);
    this.solve(0);
    for (const s of this.stones) {
      s.p.copy(s.goal);
      s.q.copy(s.turn);
      s.join = 1;
      s.free = null;
    }
    this.show(0);
  }

  /** A place on a stone, in the world. */
  on(name: StoneName, x: number, y: number, z: number, out: V, n = 0) {
    const s = this.stones.filter((q) => q.name === name)[n];
    return out.set(x * s.mirror, y, z).multiplyScalar(this.size * (HEADS.has(name) ? this.form.head : 1)).applyQuaternion(s.q).add(s.p);
  }
  /** The six knots: right and left shoulder, right and left hip, tail, throat. */
  knot(i: number, out: V) {
    if (i < 2) return this.on('chest', i ? 1.36 : -1.36, 0.45, 1.05, out);
    if (i < 4) return this.on('hips', i === 3 ? 1.3 : -1.3, 0.5, -0.5, out);
    if (i === 4) return this.on('tail', 0, 1.5, -0.1, out);
    return this.on('neck', 0, 0.55, 1.2, out);
  }

  update(dt: number) {
    const k = 1 - Math.exp(-dt * this.quick);
    for (const key of Object.keys(REST) as (keyof Pose)[]) this.now[key] += (this.pose[key] - this.now[key]) * k;
    this.walk(dt);
    this.solve(dt);
    // Flesh is carried along; stones have to catch up.
    const carried = t5.set(this.x, this.y, this.z).sub(this.last);
    this.last.set(this.x, this.y, this.z);
    const { alive } = this.form;
    for (const s of this.stones) {
      if (alive) s.p.add(carried);
      if (s.free) {
        const wet = s.p.y < 0;
        s.free.v.y -= (wet ? 2.2 : 9.8) * dt;
        if (wet) s.free.v.multiplyScalar(Math.exp(-dt * 2.6));
        s.p.addScaledVector(s.free.v, dt);
        const { w } = s.free;
        const a = w.length();
        if (a > 1e-4) s.q.premultiply(spare.setFromAxisAngle(t0.copy(w).divideScalar(a), a * dt * (wet ? 0.3 : 1)));
        continue;
      }
      if (s.join < 1) {
        const t = ease(clamp(s.join));
        s.p.lerpVectors(s.from, s.goal, t);
        s.p.y += sin(PI * t) * 1.6 * this.size;
        s.q.slerpQuaternions(s.spun, s.turn, t);
        continue;
      }
      const g = dt ? 1 - Math.exp(-dt * s.grip * (alive ? 1.5 : 1)) : 1;
      s.p.lerp(s.goal, g);
      s.q.slerp(s.turn, Math.min(1, g * 1.1));
      const far = t0.subVectors(s.p, s.goal);
      const most = 0.5 * this.size;
      if (far.lengthSq() > most * most) s.p.copy(s.goal).add(far.setLength(most));
    }
    this.show(dt);
  }

  /** Put the feet down one after another, so that none of them slides. */
  private walk(dt: number) {
    const { size, form } = this;
    const c = cos(this.heading);
    const n = sin(this.heading);
    // Speed in the beast's own space and in its own metres.
    const vx = (this.vx * c - this.vz * n) / size;
    const vz = (this.vx * n + this.vz * c) / size;
    // Small legs swing faster: steps are alike when speed goes with the root of the size.
    const pace = Math.sqrt(size);
    const speed = Math.hypot(vx, vz) * pace;
    const w = this.turning;
    const busy = clamp((speed + Math.abs(w) * pace * 2.4) / 1.1);
    const run = clamp((speed - 9) / 8);
    const round = mix(1.05, 0.40, clamp(speed / 20)) * pace;
    this.phase = (this.phase + (dt / round) * (busy > 0.02 ? 1 : 0)) % 1;
    const duty = mix(0.62, 0.36, run);
    const trot = [0, 0.5, 0.5, 0];
    const gallop = [0.08, 0.22, 0.58, 0.72];
    this.feet.forEach((f, i) => {
      const [rx, rz] = form.feet[i];
      const u = (this.phase + mix(trot[i], gallop[i], run)) % 1;
      const down = u < duty;
      const s = down ? 0.5 - u / duty : -0.5 + ease((u - duty) / (1 - duty));
      const reach = duty * round * s * busy;
      const x = rx + (vx + w * rz) * reach;
      const z = rz + (vz - w * rx) * reach;
      const y = down ? 0 : sin((PI * (u - duty)) / (1 - duty)) * mix(0.7, 1.5, run) * busy * form.tall;
      const k = 1 - Math.exp(-dt * 22);
      f.hold += (f.w - f.hold) * (1 - Math.exp(-dt * (f.w > f.hold ? 16 : 9)));
      t0.set(mix(x, f.x, f.hold), mix(y, f.y * form.tall, f.hold), mix(z, f.z * form.long, f.hold));
      f.now.lerp(t0, dt ? k : 1);
      const stands = f.now.y < 0.12;
      if (stands && !this.stood[i] && dt) this.onFoot(this.x + (f.now.x * c + f.now.z * n) * size, this.z + (f.now.z * c - f.now.x * n) * size, i > 1);
      if (stands || f.now.y > 0.3) this.stood[i] = stands;
    });
    // The trunk rises and falls with the steps.
    this.bob = sin(this.phase * PI * (run > 0.5 ? 2 : 4)) * busy * mix(0.07, 0.32, run);
    this.rock = run * sin(this.phase * PI * 2 + 1.1) * 0.13;
  }
  private bob = 0;
  private rock = 0;

  /** From the pose to the place of every stone. */
  private solve(_dt: number) {
    const p = this.now;
    const { form } = this;
    const HEAD = form.head;
    const pitch = p.pitch + this.rock;
    const m = m0.set(p.sway, form.withers + (p.lift + this.bob) * form.tall, p.surge * form.long);
    const trunk = qTrunk.setFromAxisAngle(X, -pitch).multiply(qa.setFromAxisAngle(Z, p.roll));
    const chestQ = qChest.setFromAxisAngle(Y, p.bend * 0.5).multiply(qa.setFromAxisAngle(X, -pitch * 0.55)).multiply(qb.setFromAxisAngle(Z, p.roll));
    const hipsQ = qHips.setFromAxisAngle(Y, -p.bend * 0.5).multiply(qa.setFromAxisAngle(X, -pitch * 1.05)).multiply(qb.setFromAxisAngle(Z, p.roll));
    const chest = chestAt.set(sin(p.bend * 0.5), 0, cos(p.bend * 0.5)).multiplyScalar(form.trunk[0]).applyQuaternion(trunk).add(m);
    const hips = hipsAt.set(sin(p.bend * 0.5), 0, -cos(p.bend * 0.5)).multiplyScalar(form.trunk[1]).applyQuaternion(trunk).add(m);
    let i = 0;
    const put = (at: V, q: Quaternion) => {
      const s = this.stones[i++];
      s.goal.copy(at);
      s.turn.copy(q);
    };
    const j = this.joints;
    put(chest, chestQ);
    put(hips, hipsQ);
    // The back: three plates across the gap through which the belly shows.
    const mid = qMid.slerpQuaternions(chestQ, hipsQ, 0.5);
    for (const a of [0, 1.05, -1.05]) {
      put(t1.set(sin(a) * 1.23, cos(a) * 1.34, -0.15).applyQuaternion(mid).add(m), qa.copy(mid).multiply(qb.setFromAxisAngle(Z, -a)));
    }
    this.belly.copy(m).add(t1.set(0, -0.1, -0.15).applyQuaternion(mid));

    // Neck and head: the head keeps its own horizon, whatever the trunk does.
    const base = t1.set(0, form.nape[0], form.nape[1]).applyQuaternion(chestQ).add(chest);
    j[0].copy(base);
    const yaw = p.neckYaw + p.bend * 0.5;
    const lean = p.neck + pitch * 0.35;
    const way = t2.set(sin(yaw) * cos(lean), sin(lean), cos(yaw) * cos(lean));
    const head = t3.copy(base).addScaledVector(way, form.neck);
    along(qa, head, base, t4.set(sin(yaw), 0.35, cos(yaw)));
    put(base, qa);
    const skullQ = qHead.setFromAxisAngle(Y, yaw + p.headYaw).multiply(qa.setFromAxisAngle(X, -p.head)).multiply(qb.setFromAxisAngle(Z, p.headRoll));
    head.add(t4.set(0, -0.05, -0.45).applyQuaternion(skullQ));
    put(head, skullQ);
    j[1].copy(t4.set(0, 0.1, 0.1).applyQuaternion(skullQ).add(head));
    this.gaze.set(0, 0, 1).applyQuaternion(skullQ);
    const hinge = t4.set(0, form.hinge * HEAD, 0.62 * HEAD).applyQuaternion(skullQ).add(head);
    const jawQ = qb.copy(skullQ).multiply(qa.setFromAxisAngle(X, p.jaw * 0.8));
    put(hinge, jawQ);
    this.mouth.set(0, -0.6 * HEAD, 2.7 * HEAD).applyQuaternion(skullQ).add(head);
    for (const side of [1, -1]) {
      const at = t5.set(side * 0.58 * HEAD, 0.90 * HEAD, 0.42 * HEAD).applyQuaternion(skullQ).add(head);
      const tip = p.ears;
      put(at, qa.copy(skullQ).multiply(qb.setFromAxisAngle(Z, side * (-0.22 - 0.35 * Math.max(0, -tip)))).multiply(qc.setFromAxisAngle(X, -tip * 0.55)));
    }

    // Legs. The front ones bend backwards, the hind ones forwards. On its back the paws hang over.
    const over = clamp((Math.abs(p.roll) - 0.7) / 1.4) * p.roll;
    const [os, oc] = [sin(over), cos(over)];
    for (let f = 0; f < 2; f++) {
      const foot = this.feet[f].now;
      const side = f ? -1 : 1;
      const top = t1.set(side * form.shoulder[0], form.shoulder[1], form.shoulder[2]).applyQuaternion(chestQ).add(chest);
      const wrist = t2.set(foot.x - 0.5 * os, foot.y + 0.5 * oc, foot.z);
      const elbow = bend(top, wrist, form.front[0], form.front[1], t4.set(side * 0.12, 0, -1), t3);
      along(qa, top, elbow, Z);
      put(top, qa);
      const given = this.giving === f;
      along(qa, elbow, wrist, given ? t4.subVectors(wrist, elbow).cross(X) : Z);
      put(elbow, qa);
      put(wrist, qa.setFromAxisAngle(Z, over).multiply(qb.setFromAxisAngle(X, clamp(foot.y / 1.6) * (given ? 0.25 : 0.75))));
      j[2 + f * 3].copy(top);
      j[3 + f * 3].copy(elbow);
      j[4 + f * 3].copy(wrist);
    }
    const flat = p.squat * 0.95;
    for (let f = 0; f < 2; f++) {
      const foot = this.feet[f + 2].now;
      const side = f ? -1 : 1;
      const top = t1.set(side * form.hip[0], form.hip[1], form.hip[2]).applyQuaternion(hipsQ).add(hips);
      const lift = clamp(foot.y / 1.5) * 0.6;
      const hock = t2.set(foot.x - form.hock * cos(flat) * os, foot.y + form.hock * cos(flat) * oc, foot.z - 0.3 - 0.9 * form.hock * sin(flat));
      const knee = bend(top, hock, form.hind[0], form.hind[1], t4.set(side * 0.3, 0.1, 1), t3);
      along(qa, top, knee, Z);
      put(top, qa);
      along(qa, knee, hock, Z);
      put(knee, qa);
      put(hock, qa.setFromAxisAngle(Z, over).multiply(qb.setFromAxisAngle(X, lift - flat)));
      j[8 + f * 3].copy(top);
      j[9 + f * 3].copy(knee);
      j[10 + f * 3].copy(hock);
    }
    const root = t1.set(0, form.tail[0], form.tail[1]).applyQuaternion(hipsQ).add(hips);
    put(root, qa.copy(hipsQ).multiply(qb.setFromAxisAngle(Z, p.wag)).multiply(qc.setFromAxisAngle(X, -0.38 - p.tail)));
    j[14].copy(root);

    // From the beast's own space into the world.
    const turn = qa.setFromAxisAngle(Y, this.heading);
    const world = (at: V) => {
      at.multiplyScalar(this.size).applyQuaternion(turn);
      at.x += this.x;
      at.y += this.y;
      at.z += this.z;
    };
    for (const s of this.stones) {
      world(s.goal);
      s.turn.premultiply(turn);
    }
    for (let n = 0; n < 15; n++) world(j[n]);
    world(this.belly);
    world(this.mouth);
    this.gaze.applyQuaternion(turn);
  }

  private show(dt: number) {
    const { size, form, coat } = this;
    const HEAD = form.head;
    this.stones.forEach((s, i) => {
      const fat = size * (HEADS.has(s.name) ? HEAD : 1);
      const m = s.mesh?.matrix ?? coat?.bones[i];
      if (!m) return;
      m.compose(s.p, s.q, t0.set(fat * s.mirror, fat, fat));
      if (s.mesh) s.mesh.matrixWorldNeedsUpdate = true;
      else {
        if (coat && s.name === 'jaw') {
          // The tongue shows when it pants.
          const out = clamp((this.now.jaw - 0.22) / 0.3);
          coat.tongue.visible = out > 0.01;
          coat.tongue.matrix.copy(m).multiply(at.compose(t1.set(0, 0.06, mix(1.35, 1.72, out)), qa.setFromAxisAngle(X, 0.06), t2.set(0.25, 0.07, mix(0.5, 0.86, out))));
          coat.tongue.matrixWorldNeedsUpdate = true;
        }
        m.multiply(this.back[i]);
      }
    });
    this.blink -= dt;
    if (this.blink < 0) this.blink = 2.4 + Math.random() * 3.5;
    this.lid += ((this.blink < 0.14 ? 0.08 : 1) - this.lid) * (dt ? 1 - Math.exp(-dt * 30) : 1);
    const skull = this.stones[6];
    if (skull) {
      this.eye.forEach((m, i) => {
        const [ex, ey, ez, er] = form.eye;
        const at = t0.set(i ? -ex : ex, ey, ez).multiplyScalar(size * HEAD).applyQuaternion(skull.q).add(skull.p);
        m.matrix.compose(at, skull.q, t1.set(er, er * this.lid * (1 - 0.94 * this.shut) * (this.eyes > 0.01 || form.alive ? 1 : 0), er * 0.8).multiplyScalar(size * HEAD));
        m.matrixWorldNeedsUpdate = true;
      });
    }
    this.own.uFire.value = this.fire;
    this.own.uFlash.value = this.flash;
    this.own.uPale.value = this.pale;
    this.look.uEye.value = this.eyes;
    this.flash *= Math.exp(-dt * 9);
  }

  /** The lights that belong to the body itself. */
  shine(glow: Glow) {
    const { size, fire } = this;
    if (this.sun > 0) glow.add(this.belly, 5.2 * size * (0.5 + 0.5 * this.sun), this.sun, GLOW.sun);
    if (fire < 0.01) return;
    const whole = this.stones.every((s) => s.join >= 1 && !s.free);
    if (whole) for (let i = 0; i < 15; i++) glow.add(this.joints[i], (i < 2 ? 2.6 : 1.7) * size, fire * 0.42, GLOW.ember, i);
    else for (const [i, s] of this.stones.entries()) if (!s.free) glow.add(s.p, 1.5 * size, fire * 0.3, GLOW.ember, i);
    if (this.eyes > 0) {
      const skull = this.stones[6];
      for (const x of [0.42, -0.42]) glow.add(t0.set(x, 0.62, 2.1).multiplyScalar(size * this.form.head).applyQuaternion(skull.q).add(skull.p), 1.3 * size, this.eyes * this.lid * 0.9, GLOW.ember, x);
    }
    if (this.now.jaw > 0.15) glow.add(this.on('skull', 0, -0.55, 1.5, t0), 2.4 * size, fire * this.now.jaw, GLOW.ember, 9);
  }
}

/* ------------------------------------------------------------------- joints */

const [t0, t1, t2, t3, t4, t5] = [v(), v(), v(), v(), v(), v()];
const [m0, chestAt, hipsAt] = [v(), v(), v()];
const [qa, qb, qc, spare, qTrunk, qChest, qHips, qMid, qHead] = Array.from({ length: 9 }, () => new Quaternion());
const [b0, b1, b2, b3] = [v(), v(), v(), v()];
const basis = new Matrix4();
const at = new Matrix4();

/** The turn of a stone that hangs from `from` towards `to` (its -y) and looks along `front` as far as it can. */
function along(q: Quaternion, from: V, to: V, front: V) {
  const y = b0.subVectors(from, to).normalize();
  const z = b1.copy(front).addScaledVector(y, -front.dot(y));
  if (z.lengthSq() < 1e-6) z.set(0, 1, 0).addScaledVector(y, -y.y);
  z.normalize();
  return q.setFromRotationMatrix(basis.makeBasis(b2.crossVectors(y, z), y, z));
}
/** The middle joint of a leg from a to c; out of reach, the stones simply drift apart. */
function bend(a: V, c: V, upper: number, lower: number, pole: V, out: V) {
  const dir = b0.subVectors(c, a);
  const d = dir.length() || 1e-3;
  dir.divideScalar(d);
  if (d >= upper + lower) return out.copy(a).addScaledVector(dir, (d * upper) / (upper + lower));
  const x = clamp((d * d + upper * upper - lower * lower) / (2 * d), -upper, upper);
  const h = Math.sqrt(Math.max(0, upper * upper - x * x));
  const side = b3.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
  return out.copy(a).addScaledVector(dir, x).addScaledVector(side, h);
}

/* ---------------------------------------------------------------- materials */

export function stoneOfTheBeast(own: ReturnType<typeof uniforms>) {
  return new ShaderMaterial({
    glslVersion: GLSL3, uniforms: own,
    vertexShader: /* glsl */ `${SAFE}
      in vec2 aInfo;
      out vec3 vWorld; out vec3 vN; out vec2 vUv; out vec2 vInfo;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz; vN = mat3(modelMatrix) * normal; vUv = uv; vInfo = aInfo;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL}
      ${OPEN_AIR}
      uniform float uFire, uFlash, uPale, uAmbient, uGrain;
      in vec3 vWorld; in vec3 vN; in vec2 vUv; in vec2 vInfo; out vec4 outColor;
      const vec3 FIRE = vec3(1.0, 0.40, 0.11);
      void main() {
        vec3 N = unit(vN);
        vec3 V = unit(cameraPosition - vWorld);
        float dist = distance(cameraPosition, vWorld) / max(uGrain, 1e-3);
        vec4 wide = texture(uNoise, vUv * 0.055);
        vec4 near = texture(uNoise, vUv * 0.23);
        vec4 fine = texture(uNoise, vUv * 1.1);
        /* The mirror looks up from below: it must not see what lies under the water. */
        if (cameraPosition.y < uPlane && vWorld.y < uPlane - 0.02) discard;
        float close = 1.0 - smoothstep(6.0, 26.0, dist);
        vec3 T = unit(abs(N.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : cross(vec3(0.0, 1.0, 0.0), N));
        vec3 B = cross(N, T);
        vec2 slope = (wide.rg - 0.5) * 0.35 + (near.rg - 0.5) * 0.75 + (fine.rg - 0.5) * 0.7 * close;
        vec3 n = unit(N - T * slope.x - B * slope.y);

        vec3 albedo = mix(vec3(0.056, 0.057, 0.062), vec3(0.40, 0.392, 0.376), uPale);
        albedo *= 1.0 + 0.8 * (wide.b - 0.5) + 0.5 * (near.b - 0.5) + 0.3 * (fine.b - 0.5) * close;
        albedo *= 1.0 - 0.4 * max(near.a, fine.a * close);

        vec3 E = (openSky(n) * vInfo.x + openSun(n) * smoothstep(0.1, 0.5, vInfo.x)) * uAmbient;
        /* The ring of light around the black sun stands behind it and draws its edges. */
        E += uEclipse.x * vec3(1.05, 1.12, 1.25) * sq(sat(dot(n, uSunDir) * 0.62 + 0.38)) * vInfo.x;
        E += lampLight(vWorld, n);
        vec3 c = albedo * E;
        vec3 R = reflect(-V, n);
        float F = pow(1.0 - sat(dot(V, n)), 5.0);
        c += atmosphere(vec3(R.x, abs(R.y), R.z)) * mix(0.16, 0.03, uPale) * (0.10 + 0.90 * F) * uAmbient * vInfo.x;
        c = applyFog(c, vWorld, cameraPosition);

        /* Fire shows where stones face each other, and through the veins. */
        float heat = vInfo.y;
        float vein = (1.0 - smoothstep(0.0, 0.045, abs(near.b - 0.5))) * smoothstep(0.42, 0.62, wide.b) + near.a * 0.7;
        float beat = 0.82 + 0.18 * sin(uTime * 2.1 + vWorld.y * 0.8) * sin(uTime * 3.3 + vWorld.x);
        vec3 glow = FIRE * uFire * beat * (heat * heat * (0.75 + 1.1 * near.b) * 1.25 + vein * (0.10 + 1.5 * heat));
        glow = mix(glow, vec3(1.0, 0.80, 0.55), 0.0) + vec3(1.0, 0.86, 0.66) * uFlash * (0.16 + 0.8 * F);
        outColor = vec4(develop(c, vWorld) + glow, 1.0);
      }`,
  });
}

function eyeball(own: ReturnType<typeof uniforms>) {
  return new ShaderMaterial({
    glslVersion: GLSL3, uniforms: own,
    vertexShader: /* glsl */ `${SAFE}
      out vec3 vWorld; out vec3 vN; out vec3 vAt;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; vN = mat3(modelMatrix) * normal; vAt = position; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      ${GLSL}
      uniform float uEye;
      in vec3 vWorld; in vec3 vN; in vec3 vAt; out vec4 outColor;
      void main() {
        vec3 N = unit(vN), V = unit(cameraPosition - vWorld);
        /* A dark, wet eye with the sky in it; awake, it burns. */
        vec3 R = reflect(-V, N);
        vec3 c = vec3(0.012, 0.008, 0.006) + atmosphere(vec3(R.x, abs(R.y), R.z)) * (0.05 + 0.5 * pow(1.0 - sat(dot(N, V)), 4.0));
        c += vec3(1.6) * smoothstep(0.985, 0.996, dot(N, unit(V + vec3(0.25, 0.75, 0.1))));
        float ring = length(vAt.xy);
        vec3 fire = mix(vec3(1.0, 0.86, 0.58) * 5.0, vec3(1.0, 0.36, 0.08) * 3.0, smoothstep(0.1, 0.9, ring));
        outColor = vec4(develop(c, vWorld) * (1.0 - uEye) + fire * uEye, 1.0);
      }`,
  });
}
