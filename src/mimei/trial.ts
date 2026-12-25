import { Mesh, Vector3 } from 'three';
import { PIECES, type Watch } from './core/watch';
import type { Stage } from './stage';
import { FIRST } from './wear/me';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * On some devices the face, or something that comes together with it, brings
 * the whole browser down, and no computer shows why. So such a device draws
 * them one after another in front of an empty stage, each written down before
 * it is begun: what is drawn for some seconds without harm may be used from
 * then on, and where it ends is what failed.
 */
export async function trial(s: Stage, watch: Watch, tell: (item: string, n: number, of: number) => void) {
  const { figure, player, rig } = s;
  if (!watch.due.length) watch.anew();
  let frames = 0;
  s.onFrame.push(() => frames++);
  const lost = () => watch.log.lost;
  // Pictures count and not seconds: behind another window nothing is drawn, and nothing is shown by that.
  const drawn = async (n: number, ms: number) => {
    for (const [from, t] = [frames, performance.now()]; !lost() && (frames - from < n || performance.now() - t < ms);) await wait(100);
  };
  const look = (far: number, up: number, at: number) => {
    const [x, z] = [Math.sin(player.heading), Math.cos(player.heading)];
    rig.view = { eye: new Vector3(player.x + x * far + z * far * 0.35, player.y + up, player.z + z * far - x * far * 0.35), at: new Vector3(player.x, player.y + at, player.z), fov: 40 };
    rig.cut();
  };
  const due = watch.due;
  const of = due.length;
  let small: import('./face/small').Small | null = null;
  const face = async () => {
    const { Small } = await import('./face/small');
    small = await Small.load();
    small.wear(figure.moves);
  };
  const show: Record<string, () => Promise<unknown>> = {
    birds: async () => {
      look(9, 3.2, 4);
      (await s.flock(true))?.greet();
    },
    face: async () => {
      await face();
      figure.wear(small!);
    },
    looks: async () => (await s.wardrobe()).dress({ ...FIRST, wear: 'dress', hair: 'wave' }),
    body: async () => {
      await (await s.wardrobe()).dress({ ...FIRST });
      const { Whole } = await import('./body/whole');
      const whole = await Whole.load(figure.moves, s.quality.mobile, () => wait(0));
      figure.grow(whole);
      whole.kneel(true, [0, 0, 0]);
    },
  };
  PIECES.forEach((k, i) => (show[k] = async () => {
    if (!small) {
      await face();
      for (const m of small!.group.children) m.visible = false;
      figure.wear(small!);
    }
    (small!.group.children[i] as Mesh).visible = true;
  }));
  watch.risk(true);
  figure.solid = true;
  look(3.2, 1.7, 1.2);
  await drawn(60, 1500);
  for (const [i, item] of due.entries()) {
    if (lost()) return false;
    tell(item, i + 1, of);
    s.step(`trial:${item}`);
    look(2.6, 1.6, item === 'body' ? 0.7 : 1.3);
    await show[item]();
    await drawn(150, 3500);
    if (item !== 'birds') look(item === 'body' ? 1.9 : 0.85, item === 'body' ? 1.0 : 1.62, item === 'body' ? 0.7 : 1.58);
    await drawn(150, 3500);
    if (lost()) return false;
    watch.pass(item);
    s.step('trial-next');
  }
  watch.risk(false);
  s.engine.fade = 0.3;
  await drawn(2, 0);
  return !Object.values(watch.tried).includes('bad');
}
