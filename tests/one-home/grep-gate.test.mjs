// do-it one-home CONTRACT §10.1 grep gate: no shipped plan-it file writes to (or tells the model to write to) an
// old per-plugin folder. An old prefix may appear only on a line that is explicitly legacy-compat: in code, a line
// carrying the word "legacy" (the `// one-home: legacy-compat` marker or a comment about the fallback); in prose,
// a line about legacy folders or `do-it migrate`. JSON manifests may not name an old prefix at all.
// Out of scope: tests, CHANGELOG, the vendored resolver copies (its legacy table is the contract), and this
// repo's own dogfood/planning folders (docs/, delivery/, .plan-it/, .do-it/).
// Authored by DevOtts (https://github.com/DevOtts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, extname } from 'node:path';

const ROOT = join(import.meta.dirname, '..', '..');
const OLD = /\.plan-it\b|\.taskstate\b|\.build-it-reports\b|\.fable-it-reports\b|\.review-it\/|\.conclude-it\b/;
const SHIPPED = ['SKILL.md', 'README.md', 'machine.json', 'hooks', 'scripts', 'references', 'plugins', '.claude-plugin'];
const VENDORED = /(^|\/)lib\/do-it-paths\.mjs$/;

function walk(p, out = []) {
  const st = statSync(p, { throwIfNoEntry: false });
  if (!st) return out;
  if (st.isDirectory()) {
    for (const n of readdirSync(p)) if (n !== 'node_modules') walk(join(p, n), out);
  } else out.push(p);
  return out;
}

export function violations(rel, text) {
  const ext = extname(rel);
  const out = [];
  text.split('\n').forEach((line, i) => {
    if (!OLD.test(line)) return;
    if (ext === '.json') return out.push(`${rel}:${i + 1}: ${line.trim()}`);
    if (ext === '.mjs' || ext === '.js' || ext === '.py') {
      if (!/legacy/i.test(line)) out.push(`${rel}:${i + 1}: ${line.trim()}`);
      return;
    }
    if (!/legacy|migrat/i.test(line)) out.push(`${rel}:${i + 1}: ${line.trim()}`);
  });
  return out;
}

test('GATE-01 self-test: the gate flags a writer and a prose instruction, and passes marked legacy-compat lines', () => {
  assert.equal(violations('x.mjs', 'mkdirSync(join(dir, ".plan-it"));').length, 1);
  assert.equal(violations('x.md', 'Write the state to `.plan-it/state.json`.').length, 1);
  assert.equal(violations('x.json', '"stateFile": ".plan-it/state.json"').length, 1);
  assert.equal(violations('x.mjs', 'dirs.push(join(cwd, ".plan-it")); // one-home: legacy-compat').length, 0);
  assert.equal(violations('x.md', 'Projects not yet migrated keep their old folder (e.g. `.plan-it/`).').length, 0);
});

test('GATE-02 no shipped file writes to an old per-plugin folder', () => {
  const files = SHIPPED.flatMap((s) => walk(join(ROOT, s)))
    .map((f) => relative(ROOT, f).split('\\').join('/'))
    .filter((r) => !VENDORED.test(r) && /\.(mjs|js|py|json|md|html)$/.test(r));
  assert.ok(files.length > 20, `scanned a real file set (${files.length})`);
  const bad = files.flatMap((r) => violations(r, readFileSync(join(ROOT, r), 'utf8')));
  assert.deepEqual(bad, []);
});
