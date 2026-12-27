/**
 * Runs the minimal reproduction once for every condition and asks its own
 * measurements whether the condition was really there, and nothing else.
 *
 *   npx tsx scripts/mimei/repro/check.ts [--engine chromium|webkit] [--try "query"]
 */
import { readFileSync } from 'node:fs';
import { launch } from '../shaders/browser';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const given = (name: string, or: string) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? or : process.argv[i + 1]; };
const engine = given('engine', 'chromium');
const LIKE = 'scale=1.2&dx=0.6&dy=-0.3&split=0';
/** Each by itself: what is asked for, and what has to be measured. */
const CASES: Record<string, [query: string, holds: (r: Any, base: Any) => boolean]> = {
  'wholly inside': ['scale=1.1', (r) => !r.measured.shell.xyCut && !r.measured.shell.nearCut],
  'cut by the edge only': ['scale=0.35&dx=0.95', (r) => r.measured.shell.xyCut > 0 && !r.measured.shell.nearCut],
  'cut by the near plane only': ['near=0.72&scale=0.35', (r) => r.measured.shell.nearCut > 0 && !r.measured.shell.xyCut],
  'large, cut by the edge': ['scale=2.2', (r) => r.measured.shell.area > 1 && r.measured.shell.xyCut > 0 && !r.measured.shell.nearCut],
  'the surfaces do not meet': ['scale=0.35&apart=-0.5', (r) => !r.boxesMeet],
  'the surfaces meet': ['scale=0.35', (r) => r.boxesMeet],
  'no samples': ['msaa=0', (r) => r.samples.drawn <= 1],
  'two samples': ['msaa=2', (r) => r.samples.drawn === 2],
  'the long sky, called': [`${LIKE}&call=1`, (r, base) => r.picture !== base.picture],
  'the long sky, written out': [`${LIKE}&call=2`, (r, base) => r.picture !== base.picture],
  'like the hood of the museum': [LIKE, (r) => Math.abs(r.measured.shell.area - 0.63) < 0.08 && Math.abs(r.measured.shell.xyCut - 550) < 90 && Math.abs(r.measured.shell.outside - 2843) < 300 && !r.measured.shell.nearCut],
};
(async () => {
  const html = readFileSync(new URL('../../../public/mimei/repro/two-surfaces.html', import.meta.url), 'utf8');
  const browser = await launch(engine, false);
  const run = async (q: string) => {
    const p = await browser.newPage({ viewport: { width: 900, height: 700 } });
    await p.route('http://lab.test/**', (r) => r.fulfill({ contentType: 'text/html', body: html }));
    await p.goto(`http://lab.test/?auto=1&time=0.5&${q}`);
    const r = await (await p.waitForFunction(() => (window as Any).result, null, { timeout: 20000 })).jsonValue() as Any;
    await p.close();
    return r;
  };
  const tell = (r: Any) => { const s = r.measured.shell; return `area ${s.area} edge ${s.xyCut} near ${s.nearCut} out ${s.outside} tiles ${s.tiles} samples ${r.samples?.drawn}`; };
  const wish = given('try', '');
  if (wish) for (const q of wish.split(' ')) console.log(q, tell(await run(q)));
  else {
    const base = await run('');
    for (const [name, [q, holds]] of Object.entries(CASES)) {
      const r = await run(q);
      const well = !r.errors?.length && !(r.measured.shell.notFinite + r.measured.shell.zeroArea) && holds(r, base);
      if (!well) process.exitCode = 1;
      console.log(`${well ? 'right' : 'WRONG'}  ${name}: ${tell(r)} ${JSON.stringify(r.errors ?? [])}`);
    }
  }
  if (!wish) {
    // The two long skies differ in their text only.
    const [a, b] = [await run(`${LIKE}&call=1`), await run(`${LIKE}&call=2`)];
    const same = JSON.stringify(a.measured) === JSON.stringify(b.measured) && a.covered === b.covered;
    if (!same) process.exitCode = 1;
    console.log(`${same ? 'right' : 'WRONG'}  called or written out, the same surfaces; ${a.picture === b.picture ? 'every pixel the same' : 'pixels differ'}`);
  }
  await browser.close();
})();
