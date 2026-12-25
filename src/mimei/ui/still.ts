import { clamp, ease, type Director } from '../core/director';
import type { Score } from '../core/score';
import type { Sound } from '../core/sound';
import type { Text } from './text';
import type { Ui } from './ui';

export interface StillOptions {
  text: Text; ui: Ui; score: Score; sound: Sound; director: Director;
  /** The way of the visitor: x, z, seconds. */
  points: number[];
  calm: boolean;
  /** The first picture covers everything; the last one is about to go. */
  dark?(): void;
  light?(): void;
  /** The last picture remains. */
  stay?: boolean;
}

/** From which second of the last piece each picture is shown. */
const FROM = [0, 9, 19, 41, 60.4, 66.6, 70.6, 75];
const LENGTH = 86;
/** The one from high above, on which the way is drawn. */
const ABOVE = 2;

/** Where a place of the museum lies in that picture, in parts of its width and height: rows for x, z and 1. */
const SEEN = {
  tall: { size: [960, 1600], m: [0.005397, -9.69985e-05, 0.499987, 6.45423e-06, 0.003149, 0.503697, -3.52272e-07, -0.000171873, 1] },
  wide: { size: [1600, 1000], m: [0.00277768, -9.16524e-05, 0.499993, 8.95933e-06, 0.00435403, 0.505074, -3.53664e-07, -0.000171873, 1] },
};

/** The way as a line on the picture, open where the visitor was carried by the plan. */
function line(points: number[], m: number[], [w, h]: number[]) {
  let d = '';
  for (let i = 0; i < points.length; i += 3) {
    const [x, z] = [points[i], points[i + 1]];
    const k = m[6] * x + m[7] * z + m[8];
    const jump = !i || Math.hypot(x - points[i - 3], z - points[i - 2]) > 7;
    d += `${jump ? 'M' : 'L'}${(((m[0] * x + m[1] * z + m[2]) / k) * w).toFixed(1)} ${(((m[3] * x + m[4] * z + m[5]) / k) * h).toFixed(1)}`;
  }
  return d;
}

/**
 * The finale without the graphics card: the same minute and a half, the same
 * music and words, in pictures of the real one. The way of the visitor is
 * drawn over them, so it stays the end of their own walk.
 */
export async function still(o: StillOptions) {
  const { ui, text, director, score, sound } = o;
  const tall = innerHeight > innerWidth;
  const { size, m } = tall ? SEEN.tall : SEEN.wide;
  const box = document.createElement('div');
  box.id = 'still';
  box.addEventListener('click', () => director.skip());
  document.body.prepend(box);
  const src = (i: number) => `/mimei/still/${tall ? 'tall' : 'wide'}${i}.webp`;
  const fetched = new Map<number, Promise<HTMLElement>>();
  const picture = (i: number) => {
    let p = fetched.get(i);
    if (!p) {
      p = (async () => {
        const layer = document.createElement('div');
        const img = Object.assign(new Image(), { src: src(i), alt: '' });
        // A picture that does not arrive is a dark moment, not the end.
        await img.decode().catch(() => {});
        layer.append(img);
        if (i === ABOVE) {
          layer.insertAdjacentHTML('beforeend', `<svg viewBox="0 0 ${size[0]} ${size[1]}" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path pathLength="1" d="${line(o.points, m, size)}"/></svg>`);
        }
        return layer;
      })();
      fetched.set(i, p);
    }
    return p;
  };
  await Promise.race([picture(0), new Promise((r) => setTimeout(r, 4000))]);
  void picture(1);
  ui.quiet(true);
  ui.skippable(true);
  score.finale();

  let shown = -1;
  let way: SVGPathElement | null = null;
  const show = (i: number) => {
    shown = i;
    void picture(i).then((layer) => {
      if (shown !== i) return;
      const before = [...box.children] as HTMLElement[];
      box.append(layer);
      way = layer.querySelector('path');
      // The layout has to know it before it can fade in.
      void layer.offsetWidth;
      layer.dataset.on = '1';
      // One face over another would be a third: they follow each other through the dark.
      for (const b of before) delete b.dataset.on;
      // Never more than two of them are kept.
      setTimeout(() => before.forEach((b) => b.remove()), 1900);
      fetched.delete(i);
      if (i + 1 < FROM.length) void picture(i + 1);
    });
  };
  const cue = new Set<string>();
  const once = (n: number, now: number, name: string, fn: () => void) => {
    if (now < n || cue.has(name)) return;
    cue.add(name);
    fn();
  };
  await director.to(LENGTH, (q) => {
    const t = q * LENGTH;
    const i = FROM.reduce((best, from, n) => (t >= from ? n : best), 0);
    if (i !== shown) show(i);
    if (way) {
      way.style.strokeDashoffset = String(1 - ease(clamp((t - 20) / 11)));
      way.style.opacity = String(1 - 0.6 * ease(clamp((t - 34) / 6)));
    }
    once(1.5, t, 'said', () => ui.say(text.finale, 5));
    once(2.2, t, 'dark', () => o.dark?.());
    once(29.5, t, 'lock', () => void sound.cue('lock', { gain: 0.55, bus: 'music' }));
    once(47, t, 'day', () => ui.day(true));
    once(77.1, t, 'morning', () => {
      void sound.cue('sparrows', { gain: 0.8, echo: 0.25 });
      ui.say(text.morning, 5);
    });
  });
  ui.day(true);
  o.light?.();
  ui.skippable(false);
  ui.quiet(false);
  if (o.stay) return;
  shown = 99;
  box.dataset.gone = '1';
  setTimeout(() => box.remove(), 2000);
}
