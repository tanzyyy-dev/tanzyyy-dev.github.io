import assert from 'node:assert/strict';
import test from 'node:test';
import { needsAudit } from '../scripts/ci-scope';

test('the shaders are audited whenever something changed that the museum draws with', () => {
  for (const f of ['src/mimei/face/cowl.ts', 'public/mimei/face/small.bin', 'scripts/mimei/shaders/tour.ts', 'package-lock.json']) assert.ok(needsAudit(['README.md', f]), f);
});
test('and not for the rest of the site, documents or the laboratory', () => {
  assert.ok(!needsAudit(['README.md', 'src/pages/index.astro', 'src/mimei/debug/lab.ts', 'public/mimei/repro/two-surfaces.html', '.github/workflows/validate.yml']));
  assert.ok(!needsAudit([]));
});
