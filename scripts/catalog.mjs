import Ajv from 'ajv';
import formats from 'ajv-formats';
import sharp from 'sharp';
import semver from 'semver';
import schema from '../schemas/portfolio.schema.json' with { type: 'json' };
import { createHash } from 'node:crypto';

const validate = formats(new Ajv({ strict: false })).compile(schema);
export function check(doc) {
  if (!validate(doc))
    throw Error('invalid metadata: ' + validate.errors[0].instancePath);
  if (doc.published && doc.url) new URL(doc.url);
}
const org = 'tanzyyy-dev';
const api = 'https://api.github.com';
export const missing = Symbol('missing');
export async function request(url, limit = 2_000_000) {
  const res = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
    headers:
      url.startsWith(api + '/') && process.env.GH_READ_TOKEN
        ? { Authorization: 'Bearer ' + process.env.GH_READ_TOKEN }
        : {},
  });
  if (res.status === 404) return missing;
  if (!res.ok) throw Error('HTTP ' + res.status);
  const chunks = [];
  let size = 0;
  for await (const chunk of res.body) {
    size += chunk.length;
    if (size > limit) throw Error('oversize');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
async function json(get, url) {
  const data = await get(url);
  if (data === missing) return missing;
  return JSON.parse(data.toString());
}
export async function repositories(get) {
  const repos = [];
  for (let page = 1; ; page++) {
    const batch = await json(
      get,
      api + '/orgs/' + org + '/repos?type=public&per_page=100&page=' + page,
    );
    if (
      !Array.isArray(batch) ||
      !batch.every(
        (r) =>
          r.owner?.login === org &&
          typeof r.private === 'boolean' &&
          typeof r.visibility === 'string' &&
          Number.isSafeInteger(r.id) &&
          /^[\w.-]+$/.test(r.name),
      )
    )
      throw Error('invalid page');
    repos.push(...batch);
    if (batch.length < 100) break;
  }
  if (
    new Set(repos.map((r) => r.id)).size !== repos.length ||
    !repos.some((r) => r.name === 'tanzyyy-dev.github.io')
  )
    throw Error('incomplete inventory');
  return repos.filter(
    (r) =>
      r.visibility === 'public' &&
      r.private === false &&
      !r.archived &&
      !r.fork &&
      !['.github', 'tanzyyy-dev.github.io'].includes(r.name),
  );
}
export function releaseInfo(r) {
  if (!r || r.draft !== false || r.prerelease !== false || !r.published_at)
    throw Error('no stable release');
  const updatedAt = new Date(Date.parse(r.published_at) + 9 * 3600000)
    .toISOString()
    .slice(0, 10);
  const groups = { 日本語: [], English: [] };
  let current;
  for (const line of (r.body || '').split(/\r?\n/)) {
    if (line.startsWith('#'))
      current = groups[line.match(/^## (日本語|English)\s*$/)?.[1]];
    else if (current && /^- \S/.test(line)) current.push(line.slice(2).trim());
  }
  const ja = groups['日本語'],
    en = groups.English;
  const notes =
    ja.length && ja.length === en.length
      ? ja.map((text, i) => ({ ja: text, en: en[i] }))
      : [
          {
            ja: '新しいバージョンを公開しました。',
            en: 'A new version is available.',
          },
        ];
  return { version: r.tag_name, updatedAt, notes };
}
export async function convert(doc, repo, old, get, save) {
  check(doc);
  const { schemaVersion, published, $schema, status, url, release, ...p } = doc;
  if (old && (old.slug !== p.slug || old.category !== p.category))
    throw Error('identity changed');
  const name = org + '/' + repo.name;
  const github = release.source === 'github';
  const info = github
    ? releaseInfo(await json(get, api + '/repos/' + name + '/releases/latest'))
    : release;
  const version = semver.valid(info.version);
  if (
    !version ||
    semver.prerelease(version) ||
    info.updatedAt < p.releasedAt ||
    (old?.version && semver.lt(version, old.version)) ||
    old?.updatedAt > info.updatedAt
  )
    throw Error('invalid or older release');
  if (
    info.notes.some(
      (n) =>
        /[\r\n]/.test(n.ja + n.en) || n.ja.length > 2000 || n.en.length > 2000,
    )
  )
    throw Error('invalid notes');
  const repositoryUrl = 'https://github.com/' + name;
  const feature =
    old?.homeFeature === 'recommended'
      ? 'recommended'
      : old?.version === version
        ? old.homeFeature
        : old?.version || info.updatedAt > p.releasedAt
          ? 'update'
          : 'new-release';
  const media = [];
  for (const item of p.media) {
    if (item.src.startsWith('/images/')) {
      if (!old?.media.some((m) => m.src === item.src))
        throw Error('unknown legacy asset');
      media.push(item);
      continue;
    }
    const data = await get(
      'https://raw.githubusercontent.com/' + name + '/HEAD/' + item.src,
      12 * 1024 * 1024,
    );
    const ext = item.src.split('.').pop();
    if (!Buffer.isBuffer(data)) throw Error('missing image');
    const image = await sharp(data, { limitInputPixels: 40000000 }).metadata();
    if (image.format !== (ext === 'jpg' ? 'jpeg' : ext))
      throw Error('invalid image');
    const file = createHash('sha256').update(data).digest('hex') + '.' + ext;
    save(file, data);
    media.push({ ...item, src: '/synced/' + file });
  }
  return {
    ...p,
    media,
    repositoryUrl,
    availabilityStatus: status,
    ...(p.category === 'games' ? { playUrl: url } : url ? { url } : {}),
    version,
    updatedAt: old?.version === version ? old.updatedAt : info.updatedAt,
    updateNotes: info.notes,
    homeFeature: feature,
    ...(github
      ? {
          releaseUrl:
            repositoryUrl + '/releases/tag/' + encodeURIComponent(info.version),
        }
      : {}),
  };
}
export async function articles(get) {
  const items = await json(
    get,
    'https://qiita.com/api/v2/users/tanzyto40/items?per_page=3',
  );
  return items
    .filter((i) => i.private === false && i.user.id === 'tanzyto40')
    .slice(0, 3)
    .map((i) => {
      if (!/^[a-f0-9]+$/.test(i.id) || !i.title?.trim())
        throw Error('invalid article');
      return {
        id: i.id,
        title: i.title,
        url: 'https://qiita.com/tanzyto40/items/' + i.id,
        date: new Date(Date.parse(i.created_at) + 32400000)
          .toISOString()
          .slice(0, 10),
      };
    });
}
export function initial(projects) {
  return {
    entries: projects.map((project) => ({
      name: project.repositoryUrl.split('/').pop(),
      project,
      legacy: true,
    })),
    articles: [],
  };
}
// The saved list is authoritative, including an empty list. Seed only on explicit bootstrap.
export async function sync(
  previous,
  get = request,
  save = (_name, _data) => {},
  warn = console.warn,
  bootstrap = false,
  baseline = Array(),
) {
  const state = structuredClone(previous);
  try {
    state.articles = await articles(get);
  } catch {
    warn('Qiita unavailable');
  }
  let repos;
  try {
    repos = await repositories(get);
  } catch {
    if (bootstrap) throw Error('Cannot bootstrap without inventory');
    warn('GitHub inventory unavailable');
    return state;
  }
  const entries = state.entries;
  for (const entry of [...entries]) {
    if (entry.name === 'ai-distance' && entry.legacy) {
      try {
        const external = await json(get, api + '/repos/stellates/ai-distance');
        if (external !== missing && typeof external.private !== 'boolean')
          throw Error('invalid external repo');
        if (
          external === missing ||
          external.private ||
          external.visibility !== 'public'
        )
          entries.splice(entries.indexOf(entry), 1);
      } catch {
        if (bootstrap) throw Error('Cannot verify external work');
        warn('External work unavailable');
      }
      continue;
    }
    const repo = repos.find((r) =>
      entry.id ? r.id === entry.id : r.name === entry.name,
    );
    if (!repo) entries.splice(entries.indexOf(entry), 1);
    else entry.id = repo.id;
  }
  for (const repo of repos) {
    const old = entries.find((e) => e.id === repo.id);
    try {
      const file = await json(
        get,
        api + '/repos/' + org + '/' + repo.name + '/contents/portfolio.json',
      );
      const doc =
        file === missing
          ? null
          : JSON.parse(Buffer.from(file.content, 'base64').toString());
      if (file === missing || doc?.published === false) {
        if (old && (file !== missing || !old.legacy))
          entries.splice(entries.indexOf(old), 1);
        continue;
      }
      check(doc);
      if (entries.some((e) => e !== old && e.project.slug === doc.slug))
        throw Error('duplicate');
      // Only re-use an approved image path after a fresh, valid opt-in.
      const source = baseline.find(
        (p) =>
          p.slug === doc.slug &&
          p.repositoryUrl === 'https://github.com/' + org + '/' + repo.name,
      );
      const prior =
        old?.project ??
        (source && {
          slug: source.slug,
          category: source.category,
          media: source.media,
        });
      const project = await convert(doc, repo, prior, get, save);
      const next = { id: repo.id, name: repo.name, project };
      if (old) entries[entries.indexOf(old)] = next;
      else entries.push(next);
    } catch {
      if (bootstrap && old)
        throw Error('Cannot validate initial work ' + repo.name);
      warn(repo.name + ': skipped invalid or unavailable work');
    }
  }
  return state;
}
