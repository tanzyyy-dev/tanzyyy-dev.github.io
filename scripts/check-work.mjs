import fs from 'node:fs';
import path from 'node:path';
import { check, convert } from './catalog.mjs';
const file = process.argv[2];
if (!file) throw Error('Pass a path to portfolio.json');
const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
check(doc);
if (doc.published) {
  const value =
    doc.release.source === 'github'
      ? {
          ...doc,
          release: {
            source: 'manual',
            version: '0.0.0',
            updatedAt: doc.releasedAt,
            notes: [],
          },
        }
      : doc;
  const prior = { slug: doc.slug, category: doc.category, media: doc.media };
  await convert(
    value,
    { name: 'local' },
    prior,
    async (url, limit) => {
      const src = url.split('/HEAD/')[1];
      const dir = fs.realpathSync(path.dirname(file));
      const absolute = fs.realpathSync(path.join(dir, src));
      if (
        !absolute.startsWith(dir + path.sep) ||
        fs.statSync(absolute).size > limit
      )
        throw Error('Invalid local image');
      return fs.readFileSync(absolute);
    },
    () => {},
  );
}
console.log(
  'Valid portfolio metadata (release availability and legacy images checked during sync)',
);
