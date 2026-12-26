import { AdditiveBlending, GLSL3, Mesh, Scene, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
import { GLOW, Glow } from '../beast/glow';
import { clamp, ease, mix } from '../core/director';
import { SAFE } from '../core/safe';
import { GLSL, shared, uniforms } from '../core/shared';
import type { Realm, Stage } from '../stage';
import type { Gathering } from './gathering';
import { Jellies } from './jelly';
import { Meadow } from './meadow';
import { EDGE, HALLS, TOP, WELL, WHALE, bed, floors, stands, walls } from './place';
import { daylight, ruins, weeds } from './ruins';
import { Shoal } from './shoal';
import { Bubbles } from './water';
import { Whale } from './whale';

const { sin, cos, hypot, atan2, PI, min, max, random, floor } = Math;
const any = (n: number) => 1 + floor(random() * n);
/** Bits of what has been met: one for each hall, and the whale. */
export const ALL = 15;

/**
 * Under the pool in the middle of the museum. When morning comes above, this is
 * where the night goes: old stones, a light through the water, and three
 * gatherings of small lights. Who has met them all is met by something large.
 */
export class Deep implements Realm {
  scene = new Scene();
  floors = floors();
  private plan = stands();
  colliders = walls(this.plan);
  framing = { distance: 6.4, pitch: 0.06, rise: 1.5, fov: 50 };
  pace = 3.3;
  private halls: Gathering[] = [];
  private whale: Whale;
  private bubbles = new Bubbles();
  private flames = new Glow(24);
  private helmet = helmet();
  private built: Promise<void> | null = null;
  /** The hall the visitor stands in, or -1. */
  private hall = -1;
  private riding = false;
  private seated = 0;
  private breath = 2;
  private offered: 'up' | 'ride' | null = null;
  private quiet = 6;
  private song = 20;
  private leaving = false;
  private arriving = false;
  private light = { dawn: 0, exposure: 1, contrast: 0, shaft: 0, bloom: 0 };

  constructor(private s: Stage) {
    this.whale = new Whale(s);
  }

  /** Everything is carved while the visitor is still above. */
  prepare() {
    return (this.built ??= (async () => {
      const { s, scene } = this;
      const { mobile } = s.quality;
      const wait = () => new Promise((r) => setTimeout(r, 0));
      scene.add(await ruins(this.plan, mobile, wait));
      scene.add(daylight(), weeds(mobile ? 90 : 210), this.bubbles.points, this.flames.points, this.helmet);
      for (const [i, H] of [Jellies, Shoal, Meadow].entries()) {
        const h = new H(s);
        await wait();
        if (this.found & (1 << i)) h.remember();
        h.onMet = () => this.met(i);
        this.halls.push(h);
        scene.add(h.group);
      }
      await this.whale.build(mobile, wait);
      scene.add(this.whale.group);
      s.sound.preload('plunge', 'surface', 'bubble1', 'bubble2', 'bubble3', 'swim1', 'swim2', 'tread1', 'tread2', 'tread3', 'whale1', 'whale2', 'under', 'deep');
      const was = this.whale.group.visible;
      this.whale.group.visible = true;
      await s.engine.gl.compileAsync(scene, s.engine.camera).catch(() => {});
      this.whale.group.visible = was;
    })());
  }

  private get found() {
    return this.s.save.sea ?? 0;
  }

  /* ----------------------------------------------------- coming and going */

  /** From the pool above to here. */
  async dive() {
    const { s } = this;
    const { player, engine } = s;
    const a = atan2(player.x, player.z);
    s.splash();
    await s.director.scene(async () => {
      s.input.release();
      s.ui.hint(null);
      s.ui.say('', 0);
      s.sound.play('plunge', { gain: 0.7, echo: 0 });
      await s.director.wait(0.35);
      engine.fadeColor.set(0.02, 0.10, 0.14);
      await s.fade(0, 0.55);
      await this.prepare();
      s.cross(this);
      s.save.sea ??= 0;
      this.enter();
      const r = 9;
      s.stand(sin(a) * r, cos(a) * r, a, bed(sin(a) * r, cos(a) * r));
      player.y += 9.5;
      player.vy = -1.6;
      player.air = true;
      s.companion?.come();
      s.rig.snap(player, a + PI + 0.5);
      s.rig.pitch = 0.3;
      this.bubbles.blow({ x: player.x, y: player.y + 0.6, z: player.z }, 130, 0.7, 0.05);
      await s.fade(1, 1.3);
    });
    engine.fadeColor.set(0, 0, 0);
    if (s.realm !== this) return;
    s.ui.label(s.text.deep.work);
  }

  private enter() {
    const { s } = this;
    const { engine } = s;
    this.light = { dawn: shared.uDawn.value, exposure: engine.exposure, contrast: engine.contrast, shaft: engine.shaft, bloom: engine.bloom };
    shared.uDeep.value = 1;
    shared.uDawn.value = 0;
    engine.exposure = 1.55;
    engine.contrast = 0.3;
    engine.bloom = 1.15;
    s.player.afloat = true;
    s.dust.uniforms.uAmount.value = 2.2;
    s.ui.day(false);
    s.score.dive();
    s.sound.room(0.55);
    this.hall = -1;
    this.quiet = 7;
    this.offered = null;
    this.leaving = this.riding = false;
    this.whale.shown = this.found === ALL ? 1 : 0;
    // It is on the far side when somebody comes down.
    this.whale.t = 20;
    this.song = 9;
    // Whoever went up before it came is met now.
    if (this.found === 7) void s.director.wait(9).then(() => this.arrive());
  }

  /** The museum is there again; whoever calls this puts the visitor somewhere. */
  left() {
    const { s } = this;
    const { engine } = s;
    shared.uDeep.value = 0;
    s.dawn(1);
    engine.bloom = this.light.bloom;
    engine.shaft = this.light.shaft;
    engine.fadeColor.set(0, 0, 0);
    s.player.afloat = false;
    s.player.goal = null;
    s.dust.uniforms.uAmount.value = 1;
    if (s.companion) s.companion.held = null;
    this.riding = false;
    s.rig.view = null;
    s.sound.room(0);
    s.ui.ask(null);
    s.ui.say('', 0);
    s.ui.label(null);
    s.ui.hint(null);
    s.ui.skippable(false);
    s.ui.day(true);
    s.score.day(1.5);
  }

  /** Up through the light, and out of the pool where one jumped in. */
  private async rise() {
    if (this.leaving) return;
    this.leaving = true;
    const { s } = this;
    const { player, engine } = s;
    await s.director.scene(async () => {
      s.ui.ask(null);
      s.ui.label(null);
      s.input.release();
      s.sound.play('swim1', { gain: 0.5 });
      const from = player.y;
      const high = min(TOP - 2, from + 9);
      engine.fadeColor.set(0.42, 0.72, 0.74);
      const fade = s.director.wait(0.9).then(() => s.fade(0, 1.1));
      this.bubbles.blow({ x: player.x, y: player.y + 0.5, z: player.z }, 60, 0.4);
      await s.director.to(2, (t) => {
        player.y = mix(from, high, t * t);
        player.vy = 2;
        player.air = true;
      });
      await fade;
      s.sound.play('surface', { gain: 0.7, echo: 0.4 });
      const home = s.arena?.home;
      s.arena?.leave();
      if (home) s.stand(...home);
      s.companion?.come();
      s.persist();
      await s.fade(1, 1);
    });
    this.leaving = false;
  }

  /* -------------------------------------------------------- every frame */

  tread(what: 'step' | 'jump' | 'land', hard: number) {
    const { sound, player } = this.s;
    const at = { x: player.x, y: player.y, z: player.z };
    if (what === 'jump') {
      sound.play(`swim${any(2)}`, { gain: 0.30, rate: 0.9 + random() * 0.2, at, echo: 0.6 });
      if (random() < 0.6) this.bubbles.blow({ x: at.x, y: at.y + 1.4, z: at.z }, 5, 0.12, 0.02);
    } else sound.play(`tread${any(3)}`, { gain: (what === 'land' ? 0.42 : 0.28) * (0.5 + 0.5 * hard), rate: 0.9 + random() * 0.2, at, echo: 0.5 });
  }

  tap(x: number, y: number) {
    if (this.hall !== 0) return false;
    const { o, d } = this.s.ray(x, y);
    return (this.halls[0] as Jellies).pick(o, d);
  }
  hand() {
    return this.hall === 0 && (this.halls[0] as Jellies).reach();
  }

  frame(dt: number) {
    const { s, whale } = this;
    const { player } = s;
    // A slow current keeps everyone inside, and nobody swims through the ceiling.
    const r = hypot(player.x, player.z);
    if (r > EDGE) {
      player.x *= EDGE / r;
      player.z *= EDGE / r;
    }
    const top = TOP - 2.4;
    if (player.y > top) {
      player.y = top;
      player.vy = min(0, player.vy);
    }
    whale.update(dt);
    this.ride(dt);

    let at = -1;
    this.halls.forEach((h, i) => {
      const { x, z, r: wide } = HALLS[i];
      const away = hypot(player.x - x, player.z - z);
      h.update(dt, away);
      if (away < wide - 0.5) at = i;
    });
    if (at !== this.hall) {
      this.hall = at;
      if (at >= 0 && !this.riding && !s.director.playing) s.ui.label(s.text.deep.halls[at]);
      else if (at < 0) s.ui.label(null);
    }

    this.flames.begin();
    for (const p of this.plan) if (p.shape === 'post') this.flames.add(q.set(p.x, p.y + 0.98, p.z), 1.0, 0.42 + 0.05 * sin(s.time * 2.1 + p.x), GLOW.light);
    this.flames.end();

    this.breath -= dt;
    if (this.breath < 0) {
      this.breath = 3 + random() * 3.5;
      const f = player.heading;
      this.bubbles.blow({ x: player.x + sin(f) * 0.25, y: player.y + 1.5, z: player.z + cos(f) * 0.25 }, 4 + any(6), 0.05, 0.022);
      if (random() < 0.7) s.sound.play(`bubble${any(3)}`, { gain: 0.16, rate: 0.85 + random() * 0.4, at: { x: player.x, y: player.y + 1.5, z: player.z }, echo: 0.4 });
    }
    this.crown();
    this.offer(dt, r);

    if (this.whale.shown > 0) {
      this.song -= dt;
      if (this.song < 0) {
        this.song = 21 + random() * 14;
        s.sound.play(`whale${any(2)}`, { gain: 0.85, rate: 0.96 + random() * 0.06, at: whale.p, reach: 26, echo: 1 });
      }
    }
  }

  /** The dog carries its own air. */
  private crown() {
    const { companion } = this.s;
    this.helmet.visible = !!companion?.group.visible;
    if (!companion || !this.helmet.visible) return;
    companion.crown(this.helmet.position);
    this.helmet.scale.setScalar(0.215 * (1 + 0.015 * sin(this.s.time * 2.3)));
  }

  /** What can be asked for here: to go up, or to be carried. */
  private offer(dt: number, r: number) {
    const { s, whale } = this;
    const { player } = s;
    const { deep } = s.text;
    if (s.director.playing || !s.walking) return;
    if (player.y > TOP - 5 && r < WELL.r1 + 1.5 && !this.riding) {
      void this.rise();
      return;
    }
    this.quiet = max(0, this.quiet - dt);
    const ride = whale.shown > 0.9 && !this.riding && whale.distance(player.x, player.y + 1, player.z) < (this.offered === 'ride' ? 6.5 : 5);
    const up = !this.riding && !player.air && r < WELL.r1 - (this.offered === 'up' ? 0 : 1) && this.quiet === 0;
    const want = ride ? 'ride' : up ? 'up' : null;
    if (want === this.offered) return;
    this.offered = want;
    if (want === 'ride') s.ui.ask([[deep.ride, () => this.mount()]]);
    else if (want === 'up') s.ui.ask([[deep.up, () => void this.rise()]]);
    else s.ui.ask(null);
  }

  /* ----------------------------------------------------------- the whale */

  private mount() {
    const { s } = this;
    this.riding = true;
    this.seated = 0;
    this.offered = null;
    this.from.set(s.player.x, s.player.y, s.player.z);
    s.input.release();
    s.player.air = false;
    s.player.vx = s.player.vy = s.player.vz = 0;
    s.ui.label(null);
    s.ui.hint(s.text.deep.letGo);
    setTimeout(() => this.riding && s.ui.hint(null), 7000);
    s.sound.play('whale2', { gain: 0.9, echo: 1 });
  }
  private from = new Vector3();
  private ride(dt: number) {
    const { s, whale } = this;
    const { player, companion } = s;
    const near = 1 - Math.exp(-dt);
    this.framing.distance += ((this.riding ? 12.5 : 6.4) - this.framing.distance) * near;
    this.framing.pitch += ((this.riding ? 0.46 : 0.06) - this.framing.pitch) * near;
    if (!this.riding) return;
    if (player.air) {
      // A jump lets go of it.
      this.riding = false;
      player.vx = sin(whale.heading) * 1.7;
      player.vz = cos(whale.heading) * 1.7;
      if (companion) companion.held = null;
      s.ui.hint(null);
      return;
    }
    this.seated = min(1, this.seated + dt / 1.3);
    const k = ease(this.seated);
    whale.seat(3.4, q);
    q.y -= 0.03;
    if (k < 1) q.lerpVectors(this.from, q.clone(), k);
    player.x = q.x;
    player.y = q.y;
    player.z = q.z;
    player.vx = player.vy = player.vz = player.speed = 0;
    player.goal = null;
    const d = atan2(sin(whale.heading - player.heading), cos(whale.heading - player.heading));
    player.heading += d * (1 - Math.exp(-dt * 3));
    // One looks ahead over its back, and down on the stones it passes; the hand may still turn the view.
    const b = whale.heading + PI + 0.45 - s.rig.yaw;
    s.rig.yaw += atan2(sin(b), cos(b)) * (1 - Math.exp(-dt * 0.7));
    if (companion && k > 0.6) {
      whale.seat(2.3, q);
      companion.held = { x: q.x, y: q.y - 0.02, z: q.z, heading: whale.heading };
    }
  }

  /** One of the halls has answered. */
  private met(i: number) {
    const { s } = this;
    const { deep } = s.text;
    s.save.sea = this.found | (1 << i);
    s.persist();
    s.sound.play('returned', { gain: 0.34, bus: 'music', echo: 0.8 });
    s.ui.label(null);
    s.ui.say(deep.halls[i].returned, 5);
    const left = [1, 2, 4].filter((b) => !(this.found & b)).length;
    void s.director.wait(6).then(() => {
      if (s.realm !== this) return;
      if (left) s.ui.say(deep.left(left), 5);
      else void this.arrive();
    });
  }

  /** All three have answered: something large has heard it. */
  private async arrive() {
    const { s } = this;
    if (this.arriving || s.realm !== this || this.found !== 7) return;
    this.arriving = true;
    try {
      await this.appear();
    } finally {
      this.arriving = false;
    }
  }
  private async appear() {
    const { s, whale } = this;
    const { player } = s;
    await s.sound.load('whale1');
    s.sound.play('whale1', { gain: 0.9, echo: 1 });
    s.ui.say(s.text.deep.heard, 5);
    await s.director.wait(4.5);
    while (s.realm === this && player.air) await s.director.wait(0.1);
    if (s.realm !== this) return;
    await s.director.scene(async () => {
      s.input.release();
      s.ui.ask(null);
      s.ui.skippable(true);
      this.offered = null;
      // Start it so that it passes between the visitor and the light.
      const a = atan2(player.x, player.z);
      whale.lift = 5;
      whale.t = ((a - 0.95 + PI * 4) / (PI * 2)) * WHALE.round;
      const back = hypot(player.x, player.z) + 5.5;
      const [ex, ez] = [sin(a + 0.07) * back, cos(a + 0.07) * back];
      const view = { eye: new Vector3(ex, bed(ex, ez) + 1.1, ez), at: new Vector3(0, 12, 0), fov: 58 };
      const look = new Vector3();
      player.heading = a + PI;
      s.rig.blendTime = 2.6;
      s.rig.view = view;
      await s.director.to(15, (t) => {
        whale.shown = max(whale.shown, ease(clamp(t * 3.2)));
        look.copy(whale.p).multiplyScalar(0.72);
        look.y = whale.p.y - 4.5;
        if (t < 0.05) view.at.copy(look);
        else view.at.lerp(look, 0.05);
      });
      s.sound.play('whale2', { gain: 0.8, at: whale.p, reach: 30, echo: 1 });
      whale.shown = 1;
      s.ui.skippable(false);
      s.rig.yaw = a;
      s.rig.view = null;
    });
    void s.director.wait(4).then(() => s.director.to(14, (t) => (whale.lift = 5 * (1 - ease(t)))));
    s.rig.blendTime = 2.2;
    if (s.realm !== this) {
      whale.shown = 1;
      return;
    }
    s.save.sea = this.found | 8;
    s.persist();
    s.ui.label(s.text.deep.whale);
  }
}
const q = new Vector3();

function helmet() {
  const mesh = new Mesh(new SphereGeometry(1, 28, 20), new ShaderMaterial({
    glslVersion: GLSL3, transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: uniforms({}),
    vertexShader: /* glsl */ `${SAFE}
      uniform float uTime; out vec3 vWorld; out vec3 vN;
      void main() {
        vec3 p = position * (1.0 + 0.022 * sin(position.y * 5.0 + uTime * 2.1) * cos(position.x * 4.0 - uTime * 1.7));
        vWorld = (modelMatrix * vec4(p, 1.0)).xyz; vN = unit(position);
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL}
      in vec3 vWorld; in vec3 vN; out vec4 outColor;
      void main() {
        vec3 N = unit(vN), V = unit(cameraPosition - vWorld);
        float f = pow(1.0 - sat(dot(N, V)), 2.6);
        float spot = pow(sat(dot(reflect(-V, N), unit(vec3(-0.35, 0.85, 0.25)))), 60.0);
        vec3 c = vec3(0.26, 0.60, 0.70) * f * 0.55 + vec3(0.8, 0.95, 1.0) * spot * 0.8 + vec3(0.006, 0.014, 0.017);
        outColor = vec4(develop(c, vWorld) * (1.0 - fogAmount(vWorld, cameraPosition)), 1.0);
      }`,
  }));
  mesh.renderOrder = 25;
  return mesh;
}
