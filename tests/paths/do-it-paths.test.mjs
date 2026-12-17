// one-home (do-it 1.2.0 CONTRACT §4): the vendored do-it-paths resolver is byte-identical to the canonical
// file (do-it core/paths, commit 12385e2) in all three places plan-it ships it, and passes the golden vectors.
// Authored by DevOtts (https://github.com/DevOtts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as js from '../../scripts/lib/do-it-paths.mjs';
import { runVectors } from './vectors-runner.mjs';

const ROOT = join(import.meta.dirname, '..', '..');
// sha256 of do-it core/paths/do-it-paths.mjs at 12385e2 (DO_IT_PATHS_VERSION 1.3.0). Re-pin only when re-vendoring.
const PINNED_SHA256 = '19b59ace87649825bae9c3605b3657008b4973cb9b9d1002fac43427baf6553d';
const PINNED_VECTORS_SHA256 = '1fdbb13a9f0343fb439489475fa866c11998bdeb380e12f5fd0d98b2262f1ffd';
// Root copy: whole-repo installs (root scripts/gate-check.mjs and scripts/hooks/planit-guard.mjs).
// Plugin copies: next to the plugin's gate-check/build-report and next to its guard hook.
const COPIES = [
  'scripts/lib/do-it-paths.mjs',
  'plugins/plan-it/skills/plan-it/scripts/lib/do-it-paths.mjs',
  'plugins/plan-it/scripts/lib/do-it-paths.mjs',
];
const sha = (p) => createHash('sha256').update(readFileSync(join(ROOT, p))).digest('hex');

test('PATHS-01 every vendored do-it-paths.mjs copy matches the pinned canonical sha256', () => {
  for (const c of COPIES) assert.equal(sha(c), PINNED_SHA256, `${c} drifted from the canonical resolver`);
});

test('PATHS-02 the golden vectors file is the canonical one', () => {
  assert.equal(sha('tests/paths/vectors.json'), PINNED_VECTORS_SHA256);
});

test('PATHS-03 do-it-paths vectors', (t) => {
  const r = runVectors({ vectorsFile: new URL('./vectors.json', import.meta.url).pathname, js, pyDir: null });
  assert.deepEqual(r.failures, []);
  assert.ok(r.cases > 0, 'no vector cases ran');
  if (r.python === 'missing') t.diagnostic('IMPLEMENTED-NOT-VERIFIED: python3 missing');
});
