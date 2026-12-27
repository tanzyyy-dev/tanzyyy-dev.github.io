/**
 * Does the museum still look the same? The same moments of the same scenes from two copies of the repository.
 *
 *   git worktree add ../before main && ln -s "$PWD/node_modules" ../before/node_modules
 *   npm run mimei:compare -- --before ../before [--tours finale,dress] [--way compat]
 *     [--engine chromium] [--soft] [--size 960x540] [--limit 1] [--out dir]
 *
 * The old one is taken twice: what differs between those two is chance. Fails
 * if a picture differs on average by more than `limit` of 255 from both.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from 'playwright-core';
import { bundle, hashOf, launch, serve, stop } from './shaders/browser';
import type { Look } from './shaders/still';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const given = (name: string, or: string) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? or : process.argv[i + 1]; };
const tours = given('tours', 'museum,finale,morning,song,dress,race,parade,words,climb,meadow,deep,hunt,dream').split(',');
const [width, height] = given('size', '960x540').split('x').map(Number);
const limit = Number(given('limit', '1'));
const out = given('out', join(ROOT, 'node_modules/.cache/mimei-compare'));
const way = given('way', 'full');

async function main() {
  const [before, now] = [await serve(resolve(given('before', '../before')), 4378), await serve(ROOT, 4379)];
  const browser = await launch(given('engine', 'chromium'), process.argv.includes('--soft'));
  const page = bundle('./still', './tour');
  const visit = async (base: string, tour: string) => {
    const context = await browser.newContext({ viewport: { width, height } });
    await context.addInitScript(page);
    await context.addInitScript(() => localStorage.setItem('mimei-settings', '{"moves":true}'));
    const p = await context.newPage();
    await p.goto(`${base}${way === 'full' ? '' : `?current&gpu=${way}`}${hashOf(tour)}`);
    await p.waitForSelector('body[data-ready]', { timeout: 120000 });
    await p.waitForTimeout(800);
    const looks = await p.evaluate(async (n) => {
      const w = window as unknown as { still: { begin(): void; looks: Look[] }; tour(n: string): Promise<unknown> };
      w.still.begin();
      await w.tour(n);
      return w.still.looks;
    }, tour);
    await context.close();
    return looks;
  };
  let board: Page;
  const apart = (a: string, b: string) => board.evaluate(async (urls) => {
    const [x, y] = await Promise.all(urls.map(async (u) => {
      const i = new Image();
      i.src = u;
      await i.decode();
      const c = new OffscreenCanvas(i.width, i.height).getContext('2d')!;
      c.drawImage(i, 0, 0);
      return c.getImageData(0, 0, i.width, i.height).data;
    }));
    let sum = 0;
    for (let i = 0; i < x.length; i += 4) sum += Math.max(Math.abs(x[i] - y[i]), Math.abs(x[i + 1] - y[i + 1]), Math.abs(x[i + 2] - y[i + 2]));
    return (sum * 4) / x.length;
  }, [a, b]);
  for (const tour of tours) {
    // A new one for every tour, because pictures are kept until a page is closed.
    const table = await browser.newContext();
    board = await table.newPage();
    const [first, second, last] = [await visit(before, tour), await visit(before, tour), await visit(now, tour)];
    // Something that is waited for can take one moment more: only the same moments are held against each other.
    const same = (l: Look) => (x: Look) => x.name === l.name;
    const a = first.filter((l) => last.some(same(l)));
    const [b, c] = [second, last].map((list) => a.map((l) => list.find(same(l))!));
    if (a.length < first.length * 0.9) throw new Error(`${tour}: of ${first.length} moments only ${a.length} are left`);
    const dir = join(out, tour);
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    let worst = [0, 0, ''] as [number, number, string];
    let far = 0;
    for (let i = 0; i < a.length; i++) {
      const chance = b[i] ? await apart(a[i].url, b[i].url) : 0;
      // Where the old one differs from itself, the new one has to be like one of the two.
      const d = Math.min(await apart(a[i].url, c[i].url), b[i] ? await apart(b[i].url, c[i].url) : Infinity);
      if (d > worst[0]) worst = [d, chance, a[i].name];
      if (d <= limit) continue;
      far++;
      for (const [who, l] of [['before', a[i]], ['now', c[i]]] as const) writeFileSync(join(dir, `${String(i).padStart(3, '0')} ${who}.png`), Buffer.from(l.url.split(',')[1], 'base64'));
    }
    await table.close();
    if (far) process.exitCode = 1;
    console.log(`${tour}: ${a.length} of ${first.length} pictures, ${far} differ; most: ${worst[0].toFixed(3)} (by chance ${worst[1].toFixed(3)}) at "${worst[2]}"`);
  }
  await browser.close();
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => {
  stop();
  // A browser that is still open would keep this alive.
  process.exit();
});
