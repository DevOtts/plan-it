// do-it one-home CONTRACT §7: plan-it's generated documents carry OKF frontmatter. Stamping a package must not
// change any verdict: every gate-check verb (and status-from-plan) gives the same exit code and output on a
// stamped copy as on the plain one, and the guard still allows a stamped PRD once the contract is frozen.
// Authored by DevOtts (https://github.com/DevOtts).
import '../lib/isolate-fixtures.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, basename, dirname } from 'node:path';

const ROOT = join(import.meta.dirname, '..', '..');
const FIX = join(ROOT, 'tests', 'fixtures');
const GC = join(ROOT, 'scripts', 'gate-check.mjs');
const STATUS = join(ROOT, 'plugins', 'plan-it', 'scripts', 'status-from-plan.mjs');
const GUARD = join(ROOT, 'scripts', 'hooks', 'planit-guard.mjs');
const RESERVED = new Set(['README.md', 'index.md', 'log.md', 'SKILL.md', 'CHANGELOG.md']);

const TYPE_BY_NAME = [
  [/^prd/i, 'PRD'], [/^epic/i, 'Epic'], [/^CONTRACT/, 'Contract'], [/^KICKOFF/, 'Kickoff'],
  [/^PLAN-REVIEW/, 'Plan Review'], [/^TEST-CONTRACT/, 'Test Contract'], [/^SHARED-CONTEXT/, 'Shared Context'],
];
const typeFor = (name) => (TYPE_BY_NAME.find(([re]) => re.test(name)) || [null, 'Design Doc'])[1];
const frontmatter = (name) =>
  `---\ntype: "${typeFor(name)}"\ntitle: "${name.replace(/\.md$/, '')}"\ndescription: "Fixture document stamped with the plan-it OKF profile."\n` +
  `tags: ["plan-it", "fixture"]\ngenerated: { by: "plan-it/5.5.0", at: "2026-12-17T00:00:00Z" }\nx-do-it-run: "run-fixture"\n---\n\n`;

function stampTree(dir) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (n.startsWith('.')) continue;
    if (statSync(p).isDirectory()) stampTree(p);
    else if (n.endsWith('.md') && !RESERVED.has(n)) writeFileSync(p, frontmatter(n) + readFileSync(p, 'utf8'));
  }
}
function copies(fixture) {
  const plain = mkdtempSync(join(tmpdir(), 'planit-okf-plain-'));
  const stamped = mkdtempSync(join(tmpdir(), 'planit-okf-stamped-'));
  cpSync(join(FIX, fixture), plain, { recursive: true });
  cpSync(join(FIX, fixture), stamped, { recursive: true });
  stampTree(stamped);
  return { plain, stamped };
}
function run(cmd, args, base) {
  const r = spawnSync('node', [cmd, ...args.map((a) => a.replaceAll('<base>', base))], { cwd: base, encoding: 'utf8' });
  // Line numbers shift by the frontmatter's length; the finding itself must not change.
  const norm = (s) => s.split(base).join('<base>').replace(/\/private<base>/g, '<base>').replace(/\.md:\d+:/g, '.md:N:');
  return { code: r.status, out: norm(`${r.stdout}${r.stderr}`) };
}

const CASES = [
  ['handoff (good)', GC, 'handoff-good', ['handoff', '<base>']],
  ['handoff (bad count)', GC, 'handoff-bad-count', ['handoff', '<base>']],
  ['handoff (cross-file tally)', GC, 'handoff-real-tally-crossfile', ['handoff', '<base>']],
  ['freeze (good)', GC, 'v4/draft-header', ['freeze', '<base>/delivery/CONTRACT.md']],
  ['adversary (deep)', GC, 'v3/adversary-deep', ['adversary', '<base>']],
  ['adversary (thin)', GC, 'v3/adversary-thin', ['adversary', '<base>']],
  ['reconcile (orphan)', GC, 'v3/orphan-req', ['reconcile', '--dir', '<base>']],
  ['reconcile (disposition good)', GC, 'v4/disposition-good', ['reconcile', '--dir', '<base>']],
  ['glossary (good)', GC, 'v4/glossary-good', ['glossary', '<base>/delivery']],
  ['glossary (unknown id)', GC, 'v4/glossary-unknown-id', ['glossary', '<base>/delivery']],
  ['handoff (glossary pkg)', GC, 'v4/glossary-unknown-id', ['handoff', '<base>/delivery']],
  ['handoff --dir (bad vocab)', GC, 'v3/bad-vocab', ['handoff', '--dir', '<base>']],
  ['status-from-plan', STATUS, 'status-json/pkg', ['--package', '<base>/delivery']],
];

for (const [name, cmd, fixture, args] of CASES) {
  test(`OKF-01 ${name}: same verdict on a stamped copy`, () => {
    const { plain, stamped } = copies(fixture);
    const a = run(cmd, args, plain);
    const b = run(cmd, args, stamped);
    assert.equal(b.code, a.code, `exit differs\nplain:\n${a.out}\nstamped:\n${b.out}`);
    assert.equal(b.out, a.out);
  });
}

test('OKF-02 the guard allows a stamped PRD write once the contract is frozen', () => {
  const d = mkdtempSync(join(tmpdir(), 'planit-okf-guard-'));
  mkdirSync(join(d, '.do-it', 'plan'), { recursive: true });
  writeFileSync(join(d, '.do-it', 'plan', 'state.json'), JSON.stringify({ contract: { version: '1.0' } }));
  const content = frontmatter('prd-1-x.md') + '# PRD-1 x\n\n1. Summary\n';
  const r = spawnSync('node', [GUARD], {
    encoding: 'utf8',
    input: JSON.stringify({ tool_name: 'Write', cwd: d, tool_input: { file_path: join(d, 'delivery', 'prds', 'prd-1-x.md'), content } }),
  });
  assert.equal(r.stdout, '', `guard denied a stamped PRD: ${r.stdout}`);
});

test('OKF-03 the template skeletons carry the profile for every generated type', () => {
  const t = readFileSync(join(ROOT, 'references', 'templates.md'), 'utf8');
  for (const ty of ['PRD', 'Epic', 'Contract', 'Kickoff', 'Shared Context', 'Design Doc', 'Plan Review', 'Test Contract'])
    assert.match(t, new RegExp(`\\| \`${ty}\` \\|`), `type table lists ${ty}`);
  for (const ty of ['Design Doc', 'Contract', 'Kickoff', 'Plan Review', 'PRD', 'Epic'])
    assert.match(t, new RegExp('```\\n---\\ntype: ' + ty + '\\n'), `${ty} skeleton starts with frontmatter`);
});
