/**
 * Time that only goes on when it is told to, and chance that always falls the
 * same way: two visits to the same scene give the same picture, so that two
 * versions of a shader can be compared pixel by pixel. To be put into the page
 * before anything else.
 */
const real = { raf: requestAnimationFrame.bind(window), wait: setTimeout.bind(window), };
let now = 1000;
let still = false;
let seed = 20261226;
Math.random = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
let frames: { id: number; f: FrameRequestCallback }[] = [];
let timers: { id: number; at: number; f: () => void }[] = [];
let ids = 1e6;
/* Until `begin` no time passes at all, however long the loading takes. */
performance.now = () => now;
window.requestAnimationFrame = (f) => {
  frames.push({ id: ++ids, f });
  if (!still) real.raf(() => !still && flush());
  return ids;
};
window.cancelAnimationFrame = (id) => void (frames = frames.filter((x) => x.id !== id));
function flush() {
  const list = frames;
  frames = [];
  for (const { f } of list) f(performance.now());
}
window.setTimeout = ((f: () => void, ms = 0, ...rest: unknown[]) => {
  if (!still || ms < 40) return real.wait(f, ms, ...rest);
  timers.push({ id: ++ids, at: now + ms, f });
  return ids;
}) as typeof setTimeout;
const forget = clearTimeout.bind(window);
window.clearTimeout = (id) => {
  timers = timers.filter((x) => x.id !== id);
  forget(id);
};
export interface Look { name: string; url: string }
const looks: Look[] = [];
/** The world does not move while it is being loaded either. */
let world: { stage: { frame(dt: number): void } } | undefined;
Object.defineProperty(window, 'mimei', {
  get: () => world,
  set(v) {
    world = v;
    const { stage } = v;
    const frame = stage.frame.bind(stage);
    stage.frame = (dt: number) => { if (still) frame(dt); };
  },
});
Object.assign(window, { still: {
  begin() { still = true; seed = 20261226; },
  /** A twentieth of a second. */
  tick() {
    now += 50;
    // Chance starts anew with every step: whatever happened to be loaded in between has no part in it.
    seed = Math.imul(now, 7919);
    for (const t of timers.filter((x) => x.at <= now)) {
      timers = timers.filter((x) => x !== t);
      t.f();
    }
    flush();
  },
  /** Everything that has been promised has come. */
  settle: () => new Promise<void>((done) => { const c = new MessageChannel(); c.port1.onmessage = () => done(); c.port2.postMessage(0); }),
  look(name: string) {
    const canvas = document.querySelector('canvas')!;
    const stage = world!.stage;
    stage.frame(0);
    looks.push({ name, url: canvas.toDataURL('image/png') });
  },
  looks,
} });
