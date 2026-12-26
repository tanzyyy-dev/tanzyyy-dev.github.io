import { Vector3, WebGLRenderer, type Object3D, type PerspectiveCamera, type WebGLRenderTarget } from 'three';
import { Director } from '../core/director';
import { Engine, type Quality } from '../core/engine';
import { Ground } from '../core/ground';
import { noiseTexture } from '../core/noise';
import { Player } from '../core/player';
import { lens, widening, type View } from '../core/rig';
import { shared } from '../core/shared';
import { Sound } from '../core/sound';
import { blank } from '../core/state';
import type { Stage } from '../stage';
import { gpu } from '../core/gpu';
import { daybreak } from '../world/daybreak';
import { Figure } from '../world/figure';
import { Lamp } from '../world/lamp';
import { buildWorld } from '../world/plan';
import type { Probe } from './probe';

/** How something is looked at: from the distance of play, from close by, and as the finale does. */
export const VIEWS = ['far', 'near', 'finale'] as const;
export type Which = (typeof VIEWS)[number];
/** What is tried: what it consists of, and what it does in every picture. */
export interface Thing {
  objects: Object3D[];
  /** Only its shaders are compiled. */
  still?: boolean;
  targets?: WebGLRenderTarget[];
  /** Eyes of its own; otherwise the visitor is looked at. */
  look?: Partial<Record<Which, View>>;
  frame?(dt: number, t: number, which: Which, view: View): void;
}
const V = (x: number, y: number, z: number) => new Vector3(x, y, z);

/**
 * An empty place in the light of the morning, with the engine and the numbers
 * of the museum but nothing of the museum in it. It stands in for the stage:
 * the parts that are tried here are the real ones and do not know the
 * difference.
 */
export class Bench {
  engine: Engine;
  figure = new Figure();
  lamp = new Lamp();
  world = buildWorld();
  ground = new Ground(this.world.kit.floors, this.world.kit.colliders);
  player = new Player(this.ground);
  director = new Director();
  sound = new Sound();
  settings = { volume: 0, calm: false, quality: 'auto' as const, moves: true };
  save = { ...blank(), done: true };
  onFrame: ((dt: number) => void)[] = [];
  works = [];
  walking = false;
  arena = null;
  realm = null;
  companion = null;
  portrait: unknown = null;
  time = 0;
  things: Thing[] = [];
  view: View = { eye: V(0, 0, 0), at: V(0, 0, 0), fov: 46 };
  private perch = V(0, 0, 0);
  probe: Probe | null = null;

  /** `direct`: straight to the screen, without any of the museum's own targets and passes. */
  constructor(canvas: HTMLCanvasElement, public quality: Quality, private direct: boolean) {
    this.engine = new Engine(canvas, quality, direct ? new WebGLRenderer({ canvas, antialias: gpu.samples, depth: true, alpha: false, stencil: false }) : undefined);
    this.engine.main.texture.name = 'main';
    this.engine.mirror.texture.name = 'mirror';
    shared.uNoise.value = noiseTexture();
    this.player.place(0, 8.2, 0, 1.2);
    // Everything has come back, and the sun is up.
    shared.uChroma.value.w = 1;
    for (const u of [shared.uStars, shared.uFlow, shared.uWord, shared.uLife]) u.value = 1;
    this.lamp.color.setRGB(1, 0.8, 0.56);
    this.lamp.power = 0.6;
    this.figure.solid = true;
    this.figure.perch(this.player, this.perch);
    this.lamp.jump(this.perch);
    this.dawn(1);
    this.engine.fade = 1;
  }
  /** For whoever was written for the stage. */
  get stage() {
    return this as unknown as Stage;
  }
  dawn(t: number) {
    daybreak(this.engine, t);
  }
  step() {}

  /** A view of something that is not the visitor. */
  at(eye: [number, number, number], at: [number, number, number], fov = 46): View {
    return { eye: V(...eye), at: V(...at), fov };
  }
  add(t: Thing) {
    this.things.push(t);
    for (const o of t.objects) this.engine.scene.add(o);
  }

  /** What the picture is really taken with. Between devices it differs even if everything else is the same. */
  conditions() {
    const { gl, camera: c } = this.engine;
    const g = gl.getContext();
    const target = gl.getRenderTarget();
    gl.setRenderTarget(this.direct ? null : this.engine.main);
    const samples = g.getParameter(g.SAMPLES) as number;
    gl.setRenderTarget(target);
    const round = (v: number) => Math.round(v * 1e5) / 1e5;
    return { samples, buffer: `${g.drawingBufferWidth}x${g.drawingBufferHeight}`, aspect: round(c.aspect), fov: round(c.fov), near: c.near, far: c.far, eye: c.position.toArray().map(round), projection: c.projectionMatrix.elements.map(round) };
  }

  /** The eyes of this view, `t` seconds after it began. */
  private look(which: Which, t: number) {
    const { view, player: { x, y, z } } = this;
    // Beside others the visitor is what is looked at.
    const own = this.things.length === 1 ? this.things[0].look?.[which] : undefined;
    if (own) {
      view.eye.copy(own.eye);
      view.at.copy(own.at);
      view.fov = own.fov;
    } else if (which === 'finale') {
      // The last way down of the finale, to where the visitor and the birds come into the picture, over and over.
      const k = Math.min(1, (t % 10) / 3);
      const s = k * k * (3 - 2 * k);
      view.eye.set(-2, 19.5, -13).lerp(V(1.75, 2.95, 0.9), s);
      view.at.set(0, 6, 40).lerp(V(-0.2, 4.1, 30), s);
      view.fov = 45;
    } else {
      const a = 0.35 + Math.sin(t * 0.4) * 0.5;
      const far = which === 'far' ? 3.4 : 0.8;
      view.eye.set(x + Math.sin(a) * far, y + (which === 'far' ? 1.75 : 1.62), z + Math.cos(a) * far);
      view.at.set(x, y + (which === 'far' ? 1.05 : 1.55), z);
      view.fov = 42;
    }
  }

  frame(dt: number, which: Which, t: number) {
    const { engine, player, figure, lamp, view } = this;
    this.time += dt;
    shared.uTime.value = this.time;
    shared.uFlowTime.value += dt;
    this.dawn(1);
    engine.fade = 1;
    this.look(which, t);
    player.update(dt, 0, 0, false, false);
    figure.perch(player, this.perch);
    for (const f of this.onFrame) f(dt);
    lamp.update(dt, this.time, this.perch);
    for (const k of this.things) k.frame?.(dt, t, which, view);
    figure.update(dt, this.time, player, 0.5, 1, view.eye);
    figure.show(1);
    const cam: PerspectiveCamera = engine.camera;
    cam.position.copy(view.eye);
    cam.lookAt(view.at);
    const fov = lens(view.fov ?? 46, widening(cam.aspect));
    if (cam.fov !== fov) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    if (this.direct) {
      engine.gl.info.reset();
      engine.gl.setRenderTarget(null);
      engine.gl.clear(true, true, false);
      engine.gl.render(engine.scene, cam);
    } else engine.render();
    this.probe?.frame();
  }
}
