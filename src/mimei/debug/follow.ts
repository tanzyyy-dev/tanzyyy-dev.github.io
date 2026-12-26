import type { Asked, Ending, Gpu, Level } from '../core/gpu';
import type { Quality } from '../core/engine';
import type { Watch } from '../core/watch';
import type { Stage } from '../stage';
import type { Ato } from '../works/ato';
import { estimate } from './inspect';
import { Journal, vault } from './journal';
import { Probe } from './probe';

/** The museum itself under observation: `?debug&scene=finale|morning|museum`. */
export interface Trail {
  attach(s: Stage): void;
  begin(s: Stage): void;
  frame(): void;
  lost(why: string): void;
}
const here = () => {
  try {
    return localStorage;
  } catch {
    return null;
  }
};
export const about = () => ({
  agent: navigator.userAgent, screen: `${screen.width}x${screen.height} @${devicePixelRatio}`, window: `${innerWidth}x${innerHeight}`, fingers: navigator.maxTouchPoints, cores: navigator.hardwareConcurrency,
});

export async function follow(watch: Watch, wish: Asked, how: { level: Level; quality: Quality; gpu: Gpu; finale: Ending }): Promise<Trail> {
  const shelf = here();
  if (shelf) Journal.recover(shelf);
  const book = new Journal(shelf, `scene:${wish.scene}`, location.search, document.body.dataset.build ?? '', vault());
  book.facts({ device: about(), picture: { level: how.level, ...how.quality }, features: how.gpu, leftOut: [...wish.off], finale: how.finale });
  let probe: Probe | null = null;
  let stage: Stage | null = null;
  let step = '';
  let over = false;
  let quick = false;
  const sizes = () => {
    if (!stage) return;
    const { engine } = stage;
    book.facts({ targets: engine.facts(), estimateNotMeasured: estimate([engine.scene], [engine.main, engine.mirror, ...engine.levels.flatMap((l) => [l.a, l.b]), engine.raysTarget]) });
  };
  watch.tell = (name) => {
    if (step) book.end(step);
    if (name === 'walking' && step.startsWith('finale')) over = true;
    book.begin((step = name), probe?.last());
    if (over) book.note('the finale was played to its end');
    if (/face:first|back|walking|begin/.test(name)) sizes();
  };
  document.addEventListener('visibilitychange', () => book.note(document.hidden ? 'hidden' : 'visible'));
  addEventListener('pagehide', () => book.close(over ? 'done' : 'left'));
  addEventListener('error', (e) => book.note('exception', e.message));
  addEventListener('unhandledrejection', (e) => book.note('exception', String(e.reason)));
  await book.sure();
  return {
    attach(s) {
      stage = s;
      probe = new Probe(s.engine.gl, book, new URLSearchParams(location.search).get('fence') !== '0');
      book.facts(Probe.facts(s.engine.gl.getContext() as WebGL2RenderingContext));
    },
    begin(s) {
      if (wish.scene !== 'finale') return;
      // The face is waited for: without it this would be another scene.
      const table = s.work(0) as Ato;
      const wait = setInterval(() => {
        if (how.finale !== 'still' && !table.ready && !wish.off.has('face')) return;
        clearInterval(wait);
        s.stand(0, 3, Math.PI, 1.2);
      }, 200);
    },
    frame() {
      probe?.frame();
      const now = (stage?.director.rate ?? 1) > 1;
      if (now === quick) return;
      quick = now;
      book.note(now ? 'skipping ahead' : 'at its own pace', probe?.last());
    },
    lost(why) {
      book.note('context lost', why || 'no reason given');
      if (probe) book.note('pictures', { ...probe.last(), skipping: quick });
      book.close('lost', why);
    },
  };
}
