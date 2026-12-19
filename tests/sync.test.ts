import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  check,
  convert,
  initial,
  releaseInfo,
  sync,
  missing,
} from '../scripts/catalog.mjs';
import { visible } from '../src/data/news';
import { games } from '../src/data/projects/games';
import { contents } from '../src/data/projects/contents';

const json = (x: unknown) => Buffer.from(JSON.stringify(x));
const template = (name: string) =>
  JSON.parse(fs.readFileSync('templates/' + name + '.json', 'utf8'));
const repo = (name: string, id: number) => ({
  name,
  id,
  visibility: 'public',
  private: false,
  owner: { login: 'tanzyyy-dev' },
});
const site = repo('tanzyyy-dev.github.io', 1),
  work = repo('example', 2);
const doc = {
  ...template('tools'),
  release: {
    source: 'manual',
    version: '1.0.0',
    updatedAt: '2026-01-01',
    notes: [],
  },
};
const stable = {
  tag_name: 'v1.1.0',
  draft: false,
  prerelease: false,
  published_at: '2026-01-02T16:00:00Z',
  body: '## 日本語\n- 改善\n## English\n- Improved',
};
function mock(value: unknown = doc, repos = [site, work], release = stable) {
  return async (url: string) => {
    if (url.includes('qiita.com')) return json([]);
    if (url.includes('/orgs/')) return json(repos);
    if (url.endsWith('/releases/latest')) return json(release);
    if (value instanceof Error) throw value;
    return json({ content: json(value).toString('base64') });
  };
}
const quiet = () => {};
const run = (
  prior: ReturnType<typeof initial>,
  get: (url: string) => Promise<Buffer<ArrayBuffer> | typeof missing> = mock(),
) => sync(prior, get, quiet, quiet);
test('three category templates and opt-out', () => {
  for (const category of ['tools', 'contents', 'games'])
    check(template(category));
  check({ published: false });
  for (const patch of [
    { slug: '../bad' },
    { summary: { ja: 'x' } },
    { url: 'javascript:alert(1)' },
    { secret: 'x' },
    { media: [{ src: '../foo.png' }] },
  ])
    assert.throws(() => check({ ...doc, ...patch }));
});
test('seven migrations survive serialization and honor deletion and opt-out', async () => {
  const baseline = [...games, ...contents];
  const repos = [site];
  const files = new Map<string, Buffer<ArrayBuffer>>();
  const get = async (url: string) => {
    if (url.includes('stellates/')) return json(repo('ai-distance', 20));
    if (url.includes('/contents/'))
      return files.get(url.split('/')[5]) ?? missing;
    return mock(doc, repos)(url);
  };
  const reload = (state: unknown) => JSON.parse(JSON.stringify(state));
  const collect = (state: unknown) =>
    sync(reload(state), get, quiet, quiet, false, baseline);
  for (const p of [...games, ...contents].filter(
    (p) => p.slug !== 'ai-distance',
  )) {
    const {
      repositoryUrl,
      availabilityStatus,
      version,
      updatedAt,
      updateNotes,
      homeFeature,
      ...base
    } = p;
    const x = {
      ...base,
      schemaVersion: 1,
      published: true,
      status: availabilityStatus,
      release: { source: 'manual', version, updatedAt, notes: updateNotes },
    };
    if ('playUrl' in x)
      (Object.assign(x, { url: x.playUrl }),
        Reflect.deleteProperty(x, 'playUrl'));
    repos.push(repo(p.slug, repos.length + 1));
    files.set(p.slug, json({ content: json(x).toString('base64') }));
  }
  const migrated = await collect(initial(baseline));
  assert.equal(
    migrated.entries.filter((entry: { legacy?: boolean }) => !entry.legacy)
      .length,
    7,
  );
  assert.deepEqual(
    migrated.entries.map((entry: { project: unknown }) => entry.project),
    baseline,
  );
  for (const [name, file] of [...files]) {
    for (const stop of ['delete', 'opt-out']) {
      if (stop === 'delete') files.delete(name);
      else
        files.set(
          name,
          json({ content: json({ published: false }).toString('base64') }),
        );
      const hidden = await collect(migrated);
      assert.deepEqual(
        hidden.entries,
        migrated.entries.filter(
          (entry: { name: string }) => entry.name !== name,
        ),
      );
      assert.deepEqual(await collect(hidden), hidden);
      assert.deepEqual(
        await sync(
          reload(hidden),
          async () => {
            throw Error('offline');
          },
          quiet,
          quiet,
          false,
          baseline,
        ),
        hidden,
      );
    }
    files.set(name, file);
  }
});
test('discover, release, repeat, ignore regression and prereleases', async () => {
  const first = await run(initial([]));
  assert.equal(first.entries[0].project.homeFeature, 'new-release');
  const updated = await run(first, mock(template('tools')));
  const p = updated.entries[0].project;
  assert.equal(p.version, '1.1.0');
  assert.equal(p.updatedAt, '2026-01-03');
  assert.equal(p.homeFeature, 'update');
  assert.deepEqual(p.updateNotes, [{ ja: '改善', en: 'Improved' }]);
  assert.deepEqual(await run(updated, mock(template('tools'))), updated);
  assert.deepEqual(await run(updated), updated);
  assert.throws(() => releaseInfo({ ...stable, prerelease: true }));
  assert.throws(() => releaseInfo({ ...stable, draft: true }));
  assert.ok(releaseInfo({ ...stable, body: 'other' }).notes[0].en);
});
test('revocation and private inventory remove legacy records permanently across outages', async () => {
  const prior = initial([
    { ...games[0], repositoryUrl: 'https://github.com/tanzyyy-dev/example' },
  ]);
  for (const get of [
    mock({ published: false }),
    mock(doc, [site]),
    mock(doc, [site, { ...work, private: true }]),
  ]) {
    const removed = await run(prior, get);
    assert.deepEqual(removed.entries, []);
    assert.deepEqual(await run(removed, mock(new Error('timeout'))), removed);
    assert.deepEqual(
      await run(removed, async () => {
        throw Error('429');
      }),
      removed,
    );
  }
});
test('invalid, failed or partial fetch keeps last valid data', async () => {
  const prior = await run(initial([]));
  for (const get of [
    mock({ bad: true }),
    mock(new Error('503')),
    mock(doc, []),
    mock(doc, [site, work, repo('duplicate', 3)]),
  ])
    assert.deepEqual(await run(prior, get), prior);
  const cached = { ...prior, articles: [{ title: 'old' }] };
  assert.deepEqual(
    await run(cached, async () => {
      throw Error('403');
    }),
    cached,
  );
});
test('images must be bounded repository paths and valid binary data', async () => {
  const item = { type: 'image', src: 'art/demo.gif', alt: doc.summary };
  const value = { ...doc, media: [item] };
  assert.throws(() =>
    check({ ...doc, media: [{ ...item, src: '../secret.gif' }] }),
  );
  await assert.rejects(
    convert(value, work, null, async () => Buffer.from('html'), quiet),
  );
  const result = await convert(
    value,
    work,
    null,
    async () =>
      Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64'),
    quiet,
  );
  assert.match(result.media[0].src, /^\/synced\/[a-f0-9]{64}.gif$/);
});
test('same static data expires at midnight JST on day 15', () => {
  const start = Date.parse('2026-01-01T00:00:00+09:00'),
    end = start + 14 * 86400000;
  for (const type of ['update', 'new-release']) {
    assert.equal(visible(type, '2026-01-01', start - 1), false);
    assert.equal(visible(type, '2026-01-01', start), true);
    assert.equal(visible(type, '2026-01-01', end - 1), true);
    assert.equal(visible(type, '2026-01-01', end), false);
  }
  assert.equal(visible('recommended', undefined, end), true);
});
test('absent metadata after migration cannot fall back to the old catalog', async () => {
  const existing = await run(initial([]));
  const removed = await run(existing, async (url) =>
    url.endsWith('portfolio.json') ? missing : mock()(url),
  );
  assert.equal(removed.entries.length, 0);
  assert.deepEqual(await run(removed, mock(new Error('timeout'))), removed);
});
test('an edited date alone never renews a notification', async () => {
  const existing = await run(initial([]));
  const edited = await run(
    existing,
    mock({ ...doc, release: { ...doc.release, updatedAt: '2026-04-01' } }),
  );
  assert.deepEqual(edited, existing);
});
test('new work immediately disappears on successful opt-out even with another API down', async () => {
  const existing = await run(initial([]));
  const stopped = await run(existing, async (url) => {
    if (url.includes('qiita')) throw Error('429');
    return mock({ published: false })(url);
  });
  assert.equal(stopped.entries.length, 0);
});
test('only public Qiita fields are projected', async () => {
  const item = {
    id: '111fff',
    user: { id: 'tanzyto40' },
    title: 'Example',
    private: false,
    body: 'ignored',
    created_at: '2026-01-02T23:00:00Z',
  };
  const result = await run(initial([]), async (url) =>
    url.includes('qiita')
      ? json([item, { ...item, private: true }])
      : mock()(url),
  );
  assert.deepEqual(result.articles, [
    {
      id: item.id,
      title: item.title,
      url: 'https://qiita.com/tanzyto40/items/111fff',
      date: '2026-01-03',
    },
  ]);
});
