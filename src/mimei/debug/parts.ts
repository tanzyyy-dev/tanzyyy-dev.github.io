import { Matrix4, Object3D, Vector2, Vector4 } from 'three';
import { PIECES } from '../core/watch';
import { evening } from '../core/state';
import { FINE, type Fine } from '../face/her';
import { SCENE } from '../face/scene';
import { FIRST, type Looks } from '../wear/me';
import { createDust } from '../world/dust';
import { Flora } from '../world/flora';
import { lightmap } from '../world/lightmap';
import { RingStones } from '../world/ring';
import { createSea, createSky } from '../world/sky';
import { createStone } from '../world/stone';
import { BASICS } from './basics';
import type { Bench, Thing } from './bench';

/** Fetches and makes what is tried. `mark` is told before every piece of work that could be the last one. */
type Make = (b: Bench, mark: (what: string) => void) => Promise<Thing> | Thing;
export interface Part { label: string; group: string; make: Make }

const wait = () => new Promise((r) => setTimeout(r, 0));
const named = <T extends Object3D>(o: T, name: string) => Object.assign(o, { name });

/** The face that is walked about in: all of it, or pieces that are made without the others. */
const light = (only?: readonly string[]): Make => async (b, mark) => {
  mark('fetch');
  const { Small } = await import('../face/small');
  const small = await Small.load(false, only);
  mark('build');
  if (only) small.wear(b.figure.moves, only);
  else b.figure.wear(small);
  // Without the figure it still has to go where she goes.
  const group = only ? small.group : new Object3D().add(small.group);
  return { objects: [group], frame: (dt, _t, _w, view) => {
    const { player } = b;
    group.position.set(player.x, player.y, player.z);
    group.rotation.y = player.heading;
    if (only) small.update(dt, b.time, player, view.eye);
  } };
};
/** The face of the finale, playing its scene: from afar its beginning, from close by its end. */
const fine = (only?: readonly Fine[]): Make => async (b, mark) => {
  const { Portrait } = await import('../face/portrait');
  const p = await Portrait.load(b.stage, only, mark);
  // It enters by itself with the first picture.
  return { objects: [], frame: (_dt, t, which, view) => {
    const k = Math.abs((t * 0.5) % 2 - 1);
    b.engine.fade = p.play(which === 'finale' ? t % SCENE : which === 'far' ? 1.4 + 4 * k : 9.6 + 3.8 * k, view);
  } };
};
const birds = (keep?: number): Make => async (b, mark) => {
  mark('fetch');
  const { Birds } = await import('../world/birds');
  mark('build');
  const flock = new Birds(b.stage);
  flock.group.children.forEach((m, i) => named(m, ['pigeons', 'pigeon-shadows', 'flock'][i] ?? `birds-${i}`));
  if (keep !== undefined) flock.group.remove(...flock.group.children.filter((_, i) => i !== keep));
  flock.greet();
  let last = 0;
  // Twelve seconds after the greeting everybody has come down: greet again.
  return { objects: [flock.group], frame: (_dt, t) => {
    if (t < last || t - last > 14) {
      last = t;
      flock.greet();
    }
  }, look: { far: b.at([2.6, 3.4, 4], [0, 2.2, 14]), near: b.at([1.4, 2.0, 9.4], [0.6, 1.4, 11]) } };
};
const outfit = (kneeling: boolean, more: Partial<Looks> = {}): Make => async (b, mark) => {
  mark('fetch');
  const { Outfit } = await import('../wear/outfit');
  const worn = await Outfit.load(b.figure, false);
  b.figure.hang(worn);
  mark('build');
  const looks: Looks = kneeling ? { ...FIRST } : { ...FIRST, wear: 'dress', hair: 'wave', ...more };
  b.figure.paint(looks);
  await worn.dress(looks);
  named(worn.group, 'outfit');
  if (kneeling) {
    const { Whole } = await import('../body/whole');
    mark('build:body');
    const whole = await Whole.load(b.figure.moves, false, wait);
    whole.parts.forEach((m, i) => named(m, `body-${i}`));
    b.figure.grow(whole);
    whole.kneel(true, [0, 0, 0]);
  }
  const near = b.at([0.75, 2.0, 9.5], [0, 1.95, 8.3], 42);
  return { objects: [b.figure.group], ...(kneeling ? { look: { near } } : {}) };
};
const stone: Make = async (b, mark) => {
  mark('fetch');
  const [day, sun] = await Promise.all([lightmap('a', false), lightmap('b', false)]);
  mark('build');
  const s = createStone(b.world.kit, day);
  const u = s.uniforms;
  u.uLightB.value = sun;
  u.uSunReady.value = 1;
  u.uSpectrumFrame.value = new Matrix4();
  u.uBobFrame.value = new Matrix4();
  u.uBobRow.value = new Vector2(0, 1);
  u.uBobs.value = Array.from({ length: 37 }, () => new Vector4());
  const { engine } = b;
  engine.beforeMirror = () => void (s.mesh.material = s.mirror);
  engine.afterMirror = () => void (s.mesh.material = s.material);
  return { objects: [named(s.mesh, 'stone')] };
};

const world: Record<string, [string, Make]> = {
  figure: ['主人公（顔のないフードと衣）', (b) => ({ objects: [named(b.figure.group, 'figure')] })],
  lamp: ['灯り', (b) => ({ objects: [named(b.lamp.points, 'lamp')] })],
  sky: ['空と星', () => {
    const s = createSky(2400);
    return { objects: [named(s.dome, 'sky'), named(s.stars, 'stars')] };
  }],
  sea: ['海（水面反射）', (b) => {
    const s = createSea();
    s.uniforms.uMirror.value = b.engine.mirror.texture;
    s.uniforms.uMirrorMatrix.value = b.engine.mirrorMatrix;
    b.engine.notMirrored.push(s.mesh);
    return { objects: [named(s.mesh, 'sea')] };
  }],
  stone: ['建築', stone],
  ring: ['環の石', (b) => {
    const r = new RingStones();
    for (const f of r.fragments) f.t = 1;
    return { objects: [named(r.group, 'ring')], frame: (dt) => r.update(dt, b.time), look: { far: b.at([0, 24, -75], [0, 4, 10]), near: b.at([0, 10, -20], [0, 5, 45]) } };
  }],
  flora: ['草花', (b) => {
    const f = new Flora(4200, b.ground, () => 1, 12);
    f.sow(evening(null, true).path);
    b.engine.notMirrored.push(f.mesh);
    return { objects: [named(f.mesh, 'flora')], look: { far: b.at([1.5, 3.2, 12], [0, 1.2, 22]), near: b.at([0.6, 2, 17], [0, 1.2, 20]) } };
  }],
  dust: ['光の粒', (b) => {
    const { points } = createDust(3600);
    b.engine.notMirrored.push(points);
    return { objects: [named(points, 'dust')] };
  }],
};
const PIECE = { skin: '肌', hair: '髪', eyes: '目', lashes: 'まつげ', mouth: '口', hood: 'フード', loose: '細い髪' };

export const PARTS: Record<string, Part> = {
  face: { label: '軽い顔（全体）', group: '軽い顔', make: light() },
  ...Object.fromEntries(PIECES.map((k) => [`face-${k}`, { label: `軽い顔：${PIECE[k]}だけ`, group: '軽い顔', make: light([k]) }])),
  portrait: { label: '高精細な顔（全体）', group: '高精細な顔', make: fine() },
  ...Object.fromEntries(FINE.map((k) => [`portrait-${k}`, { label: `高精細な顔：${PIECE[k]}だけ`, group: '高精細な顔', make: fine([k]) }])),
  birds: { label: '鳥（全体）', group: '鳥', make: birds() },
  'birds-pigeons': { label: '鳩だけ', group: '鳥', make: birds(0) },
  'birds-shadows': { label: '鳩の影だけ', group: '鳥', make: birds(1) },
  'birds-flock': { label: '遠くを飛ぶ群れだけ', group: '鳥', make: birds(2) },
  looks: { label: '服と髪型', group: '体と服', make: outfit(false) },
  trinkets: { label: '眼鏡と飾り', group: '体と服', make: outfit(false, { hair: 'up', specs: 'round', glass: 'sea', ring: 'drop', pin: 'blossom' }) },
  body: { label: '手とひざ', group: '体と服', make: outfit(true) },
  ...Object.fromEntries(Object.entries(world).map(([k, [label, make]]) => [k, { label, group: '館', make }])),
  ...Object.fromEntries(Object.entries(BASICS).map(([k, [label, make]]) => [`gl-${k}`, { label, group: 'WebGLの機能', make }])),
};
/** Several at once, from few to many: tried after each of them has been tried alone. */
export const SETS: Record<string, string> = {
  'figure,face': '主人公 + 軽い顔',
  'figure,face,birds': '主人公 + 軽い顔 + 鳥',
  'figure,face,birds,sky,sea': '+ 空と海（反射）',
  'figure,face,birds,sky,sea,stone': '+ 建築',
  'figure,face,birds,sky,sea,stone,ring,flora,dust,lamp': '+ 環、草花、光の粒、灯り',
  'figure,portrait': '主人公 + 高精細な顔',
  'figure,portrait,sky,sea,stone': '主人公 + 高精細な顔 + 空、海、建築',
};
/** Every shader once: compiled, but nothing drawn with it. */
const SHADERS = ['figure', 'face', 'birds', 'looks', ...Object.keys(world).filter((k) => k !== 'figure')];
export function partsOf(test: string): [name: string, part: Part][] | null {
  if (test === 'shader') return SHADERS.map((k) => [k, PARTS[k]]);
  const names = test.split(',').filter(Boolean);
  return names.length && names.every((k) => PARTS[k]) ? names.map((k) => [k, PARTS[k]]) : null;
}
