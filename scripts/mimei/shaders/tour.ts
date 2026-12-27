/**
 * Through everything the museum can show, from inside the page and quicker
 * than time: the world is moved on frame by frame, so nothing is left out.
 */
import type { Stage } from '../../../src/mimei/stage';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
interface Guard { scene(name: string): void; rest(): void; told(): unknown; counts(): Record<string, number> }
/** With `still.ts` in the page time stands still, and every tour is the same each time. */
interface Still { tick(): void; settle(): Promise<void>; look(name: string): void }
const w = window as unknown as { mimei: { stage: Stage; shared: Any }; guard?: Guard; still?: Still };
const breathe = async (ms = 0) => {
  if (w.still && ms >= 40) for (let t = 0; t < ms; t += 50) { w.still.tick(); await w.still.settle(); }
  else await new Promise((r) => setTimeout(r, ms));
};
const walked: string[] = [];
const scene = (name: string) => (w.still ? w.still.look(name) : w.guard?.scene(name));
const move = (step = 0.05) => {
  if (w.still) return w.still.tick();
  w.mimei.stage.frame(step);
  w.guard?.rest();
};
/** Something is being loaded or built that does not need the world to go on. */
const loaded = async (ready: () => unknown) => {
  for (let i = 0; !ready() && i < 900; i++) {
    if (!w.still) move();
    await breathe(30);
  }
  await w.still?.settle();
};

/** `seconds` of the world, looked at anew every second or so. */
async function run(name: string, seconds: number, each = 1.5, step = 0.05) {
  walked.push(name);
  let next = 0;
  for (let t = 0; t < seconds; t += step) {
    if (t >= next) {
      scene(`${name} ${t.toFixed(0)}s`);
      next += each;
      await breathe();
    }
    move(step);
    await w.still?.settle();
  }
}
/** Until something that also takes real time is over. */
async function until(name: string, done: Promise<unknown> | (() => boolean), most = 120) {
  let over = false;
  if (typeof done !== 'function') void done.then(() => (over = true));
  walked.push(name);
  const from = performance.now();
  for (let i = 0; !(typeof done === 'function' ? done() : over); i++) {
    if (i % 30 === 0) scene(`${name} ${(i * 0.05).toFixed(0)}s`);
    move();
    if (w.still) await w.still.settle();
    else if (i % 4 === 0) await breathe();
    if (performance.now() - from > most * 1000) throw new Error(`${name} does not end`);
  }
}
const begin = async () => {
  (document.querySelector('#start') as HTMLElement).click();
  await breathe(600);
  await run('begin', 2);
};

/** In the morning, once the face is on and the small dog has come. */
const dawned = async () => {
  await begin();
  const s = w.mimei.stage as Any;
  await loaded(() => s.figure.faced && s.companion);
  if (!s.companion) throw new Error('nobody has come');
};

/** Before the morning: all works, asleep, touched and awake, and the way between them. */
async function museum() {
  const s = w.mimei.stage;
  await begin();
  for (const z of [100, 88, 70, 50]) {
    s.stand(0, z, Math.PI, 0);
    await run(`causeway ${z}`, 2);
  }
  s.player.jump();
  await run('jump', 1.5);
  for (let k = 1; k < 7; k++) {
    await until(`to ${k}`, s.travel(k));
    await run(`work ${k}`, 4);
    const a = (k * Math.PI * 2) / 7;
    for (const r of [34, 48, 60, 66]) {
      if (s.active) break;
      const f = s.ground.height(Math.sin(a) * r, Math.cos(a) * r, 30, 40, 40);
      s.stand(Math.sin(a) * r, Math.cos(a) * r, a, f?.y ?? 1);
      await run(`work ${k} at ${r}`, 3);
    }
    // Whoever finds nothing for long is shown the way.
    if (k === 1) await run(`work ${k} searched`, 26, 5);
    for (const [x, y] of [[0, 0], [0.3, 0.2], [-0.3, -0.2], [0.1, 0.4]]) {
      s.input.onTap(x, y, false);
      await run(`work ${k} touched`, 1.5);
    }
    if (k === 6) {
      // The tree has twigs only if somebody lets it grow, and only twigs have flowers.
      const tree = (s as Any).work(k);
      s.stand(Math.sin(a) * 60, Math.cos(a) * 60, a, s.ground.height(Math.sin(a) * 60, Math.cos(a) * 60, 30, 40, 40)?.y ?? 1);
      for (let i = 0; i < 50 && !tree.closing; i++) {
        s.input.held = { x: Math.sin(i * 1.3) * 0.3, y: 0.15 + 0.4 * Math.cos(i * 0.7), dx: 0, dy: 0 };
        await run(`work ${k} grows ${i}`, 1.5, 6);
      }
      s.input.held = null;
      if (!tree.closing) throw new Error('the tree does not grow');
      await run(`work ${k} flowers`, 9, 2);
    }
    void s.awaken(k);
    await until(`work ${k} wakes`, () => !s.director.playing && s.save.awake.includes(k));
    await run(`work ${k} awake`, 5);
  }
}
/** From the table in the middle to the morning. */
async function finale() {
  const s = w.mimei.stage as Any;
  await begin();
  await run('table', 3);
  const ato = s.works.find((x: Any) => !x.k);
  await loaded(() => ato.portrait || s.portrait);
  await until('finale', ato.finale(), 1500);
  await run('morning after it', 6);
}
/** The seven ways out of the morning. */
async function morning() {
  const s = w.mimei.stage as Any;
  await dawned();
  (await s.birds)?.greet();
  await run('morning', 14);
  s.companion?.call();
  await run('dog', 4);
  s.stand(0, 24, 0, 1.2);
  await run('lanterns', 4);
  for (let k = 1; k < 8; k++) {
    s.stand(...s.lanterns.constructor.before(k), 1.2);
    await run(`lantern ${k}`, 1.5);
  }
  // All works as they are afterwards.
  for (let k = 1; k < 7; k++) {
    const a = (k * Math.PI * 2) / 7;
    for (const r of [48, 60, 66]) {
      const f = s.ground.height(Math.sin(a) * r, Math.cos(a) * r, 30, 40, 40);
      s.stand(Math.sin(a) * r, Math.cos(a) * r, a, f?.y ?? 1);
      await run(`work ${k} in the morning at ${r}`, 2);
    }
  }
}
const way = (k: number) => async () => {
  const s = w.mimei.stage as Any;
  await dawned();
  const go = await built<() => Promise<void>>(`way ${k} is built`, s.lanterns.ways[k - 1].load());
  // It begins with its music: how long that takes to arrive is chance too.
  if (w.still && k === 4) await s.sound.load('parade');
  await until(`way ${k} is entered`, go());
  await run(`way ${k}`, 6);
  // What follows is begun by touching, or by the button that is asked with.
  for (let i = 0; i < 4; i++) {
    const b = document.querySelector<HTMLElement>('#ask button');
    if (b) b.click();
    else {
      s.realm?.hand?.();
      s.input.onTap(0, 0, false);
    }
    await breathe(50);
    await run(`way ${k} played ${i}`, 7);
  }
  s.input.move.y = 1;
  await run(`way ${k} walked`, 8);
};
/** How long something takes to be built is chance: where time stands still nothing moves meanwhile. */
async function built<T>(name: string, p: Promise<T>): Promise<T> {
  if (w.still) {
    await p;
    await w.still.settle();
    scene(name);
  } else await until(name, p);
  return p;
}
/** All clothes, hairstyles, paints and faces of the visitor, and those of the dog. */
async function dress() {
  const s = w.mimei.stage as Any;
  await dawned();
  const go = await built<() => Promise<void>>('water of dresses', s.lanterns.ways[1].load());
  await until('water of dresses entered', go());
  const { realm } = s;
  const me = await import(/* @vite-ignore */ new URL('/src/mimei/wear/me.ts', location.href).href);
  const dog = await import(/* @vite-ignore */ new URL('/src/mimei/beast/looks.ts', location.href).href);
  void realm.open('me');
  await until('before the water', () => realm.chase && !realm.busy);
  await run('before the water', 3);
  const outfit = await s.wardrobe();
  const all = me.LOOKS as Record<string, string[]>;
  const most = Math.max(...Object.values(all).map((l) => l.length));
  for (let i = 0; i < most; i++) {
    const l = { ...me.FIRST, ...Object.fromEntries(Object.entries(all).map(([k, v]) => [k, v.filter((x) => x !== 'mixed')[i % v.filter((x) => x !== 'mixed').length]])) };
    if (l.wear === 'cloak' && i) l.wear = 'down';
    s.figure.paint(l);
    await outfit.dress(l);
    await run(`dressed ${i}`, 2);
  }
  realm.close();
  await run('away from the water', 2);
  void realm.open('dog');
  await until('the dog before the water', () => realm.chase && !realm.busy);
  const looks = dog.LOOKS as Record<string, string[]>;
  for (let i = 0; i < Math.max(...Object.values(looks).map((l) => l.length)); i++) {
    const l = { ...dog.BORN, ...Object.fromEntries(Object.entries(looks).map(([k, v]) => [k, v[i % v.length]])) };
    await s.companion.body.dress(l, () => breathe());
    await run(`dog dressed ${i}`, 2);
  }
}
async function parade() {
  await way(4)();
  const s = w.mimei.stage as Any;
  for (const t of [18, 34, 50, 66, 82, 97, 104, 112, 124]) {
    if (!s.realm) break;
    s.realm.t = t;
    await run(`parade at ${t}`, 1.5);
  }
}
async function meadow() {
  await way(7)();
  const s = w.mimei.stage as Any;
  s.input.move.y = 0;
  await until('kneel', () => !!s.realm.touch, 60);
  void s.realm.kneel();
  await until('kneeling', () => s.realm.close && !s.director.playing, 60);
  await run('kneeling', 12);
  for (const b of [...document.querySelectorAll<HTMLElement>('#deck button')].slice(0, -1)) {
    b.click();
    await run(`asked: ${b.textContent}`, 4);
  }
}
async function deep() {
  const s = w.mimei.stage as Any;
  await dawned();
  s.stand(0, 16, Math.PI, 1.2);
  if (w.still) await run('to the water', 2);
  await loaded(() => s.depths.deep);
  await built('the deep is built', s.depths.deep.prepare());
  await until('dive', s.depths.deep.dive());
  await run('deep', 4);
  for (let i = 0; i < 3; i++) {
    const a = Math.PI + (i * Math.PI * 2) / 3;
    s.stand(Math.sin(a) * 31, Math.cos(a) * 31, a, 3.8);
    await run(`hall ${i}`, 8);
    s.input.onTap(0, 0, false);
    await run(`hall ${i} touched`, 2);
    s.depths.deep.halls[i].remember?.();
    s.depths.deep.met?.(i);
    await run(`hall ${i} met`, 5);
  }
  await run('whale', 30);
}
const beast = (dream: boolean) => async () => {
  const s = w.mimei.stage as Any;
  await dawned();
  const { hunt } = s.islet;
  await built('the beast is carved', hunt.prepare());
  if (dream) await import(/* @vite-ignore */ new URL('/src/mimei/beast/dream.ts', location.href).href);
  void hunt.start(dream);
  // What it fetches first is there before time goes on.
  if (w.still) for (let i = 0; i < 12; i++) await breathe(30);
  await until('the beast wakes', () => hunt.phase === 'fight', 200);
  await run('fight', 40);
  if (hunt.phase === 'fight') void hunt.win();
  await run('won', 45);
};
/** Everything that is put on, built or left again, six times. Something may be seen for the first time in a later round; what is kept anew in most of them is lost. */
async function again() {
  const s = w.mimei.stage as Any;
  await dawned();
  const me = await import(/* @vite-ignore */ new URL('/src/mimei/wear/me.ts', location.href).href);
  const dog = await import(/* @vite-ignore */ new URL('/src/mimei/beast/looks.ts', location.href).href);
  const outfit = await s.wardrobe();
  const kept: Record<string, number>[] = [];
  const ready: Record<number, () => Promise<void>> = {};
  for (let n = 0; n < 6; n++) {
    for (const l of [{ wear: 'down', hair: 'braid' }, { wear: 'cloak' }]) {
      const to = { ...me.FIRST, ...l };
      s.figure.paint(to);
      await outfit.dress(to);
      await run(`round ${n} dressed`, 0.5);
    }
    for (const l of [{ cut: 'show', wear: 'cape' }, {}]) {
      await s.companion.body.dress({ ...dog.BORN, ...l }, () => breathe());
      await run(`round ${n} dog dressed`, 0.5);
    }
    for (const k of [0, 2, 4]) {
      // Built once and entered again and again, as the lanterns do it.
      const go = (ready[k] ??= await built<() => Promise<void>>(`way ${k + 1} is built`, s.lanterns.ways[k].load()));
      await until(`round ${n}: way ${k + 1} is entered`, go());
      await run(`round ${n}: way ${k + 1}`, 2);
      s.arena?.leave();
      await run(`round ${n}: left`, 0.5);
    }
    kept.push(w.guard!.counts());
  }
  for (const what of Object.keys(kept[0])) {
    const more = kept.slice(1).filter((x, i) => x[what] > kept[i][what]).length;
    if (more > 2) throw new Error(`more and more is kept: ${what} ${kept.map((x) => x[what]).join(', ')}`);
  }
  walked.push(JSON.stringify(kept));
}
export const TOURS: Record<string, () => Promise<void>> = {
  museum, finale, morning, song: way(1), dress, race: way(3), parade, words: way(5), climb: way(6), meadow, deep, hunt: beast(false), dream: beast(true), again,
};
Object.assign(window, { tour: async (name: string) => {
  await TOURS[name]();
  return walked;
} });
