// do-it one-home (CONTRACT §3, §5; RESOLVER-READY R5): plan state lives in .do-it/plan/, a project not yet
// migrated keeps working entirely in .plan-it/, nothing is ever split, and the guard protects both layouts.
// Authored by DevOtts (https://github.com/DevOtts).
import '../lib/isolate-fixtures.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';

const ROOT = join(import.meta.dirname, '..', '..');
const GATECHECKS = [join(ROOT, 'scripts', 'gate-check.mjs'), join(ROOT, 'plugins/plan-it/skills/plan-it/scripts/gate-check.mjs')];
const GUARDS = [join(ROOT, 'scripts', 'hooks', 'planit-guard.mjs'), join(ROOT, 'plugins/plan-it/scripts/hooks/planit-guard.mjs')];
const ENV = (() => {
  const e = { ...process.env };
  for (const k of Object.keys(e)) if (k.startsWith('DO_IT_')) delete e[k];
  return e;
})();

const tmp = (p = 'planit-onehome-') => mkdtempSync(join(tmpdir(), p));
const write = (p, s) => {
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, s);
};
const stateJson = (over = {}) =>
  JSON.stringify({
    schemaVersion: 1,
    machineVersion: '5.5.0',
    run: { goal: 'one-home fixture', startedAt: '2026-12-17T00:00:00Z' },
    state: 'specAuthoring',
    gates: {},
    contract: { version: null, path: null, frozenAt: null },
    artifacts: [],
    history: [],
    ...over,
  });
function gc(gcPath, args, cwd) {
  const r = spawnSync('node', [gcPath, ...args], { cwd: cwd ?? ROOT, encoding: 'utf8', env: ENV });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
function guard(guardPath, cwd, filePath) {
  const r = spawnSync('node', [guardPath], {
    encoding: 'utf8',
    env: ENV,
    input: JSON.stringify({ tool_name: 'Write', cwd, tool_input: { file_path: filePath, content: 'scope only' } }),
  });
  return r.stdout.includes('"deny"') ? 'deny' : 'allow';
}

for (const GC of GATECHECKS) {
  const which = GC.includes('plugins') ? 'plugin' : 'root';

  test(`OH-01 [${which}] legacy-only project: reads AND writes .plan-it/, never creates .do-it/plan, notice once`, () => {
    const d = tmp();
    write(join(d, '.plan-it', 'state.json'), stateJson());
    const s = gc(GC, ['state', '--dir', d]);
    assert.equal(s.code, 0, s.out + s.err);
    assert.match(s.out, /specAuthoring/);
    assert.match(s.err, /legacy folder .*\.plan-it in use — run do-it migrate/);
    assert.equal((s.err.match(/legacy folder/g) || []).length, 1, 'notice printed once per run');
    const t = gc(GC, ['testconv', '--dir', d, '--decline']);
    assert.equal(t.code, 0, t.out + t.err);
    assert.equal(JSON.parse(readFileSync(join(d, '.plan-it', 'state.json'), 'utf8')).testConventions.declined, true);
    assert.equal(existsSync(join(d, '.do-it')), false, 'an un-migrated project is never split into .do-it/plan');
  });

  test(`OH-02 [${which}] migrated project: only .do-it/plan/ is read and written, a stale .plan-it/ is ignored`, () => {
    const d = tmp();
    write(join(d, '.do-it', 'plan', 'state.json'), stateJson({ state: 'synthesis' }));
    write(join(d, '.plan-it', 'state.json'), stateJson({ state: 'intake' }));
    const s = gc(GC, ['state', '--dir', d]);
    assert.equal(s.code, 0, s.out + s.err);
    assert.match(s.out, /synthesis/);
    assert.doesNotMatch(s.err, /legacy folder/);
    gc(GC, ['testconv', '--dir', d, '--decline']);
    assert.equal(JSON.parse(readFileSync(join(d, '.do-it', 'plan', 'state.json'), 'utf8')).testConventions.declined, true);
    assert.equal(JSON.parse(readFileSync(join(d, '.plan-it', 'state.json'), 'utf8')).testConventions, undefined, 'legacy file untouched');
  });

  test(`OH-03 [${which}] fresh project: a new run is written to .do-it/plan/, never to .plan-it/`, () => {
    const d = tmp();
    const t = gc(GC, ['testconv', '--dir', d, '--decline']);
    assert.equal(t.code, 0, t.out + t.err);
    assert.ok(existsSync(join(d, '.do-it', 'plan', 'state.json')));
    assert.equal(existsSync(join(d, '.plan-it')), false);
  });

  test(`OH-04 [${which}] R5: a spine READINESS.json alone does not flip a .plan-it/ project to the new folder`, () => {
    const d = tmp();
    write(join(d, '.do-it', 'plan', 'READINESS.json'), '{}\n');
    write(join(d, '.plan-it', 'state.json'), stateJson({ state: 'discovery' }));
    const s = gc(GC, ['state', '--dir', d]);
    assert.equal(s.code, 0, s.out + s.err);
    assert.match(s.out, /discovery/);
    gc(GC, ['testconv', '--dir', d, '--decline']);
    assert.equal(existsSync(join(d, '.do-it', 'plan', 'state.json')), false);
    assert.deepEqual(readdirSync(join(d, '.do-it', 'plan')), ['READINESS.json']);
  });

  test(`OH-05 [${which}] archive and runs use the active plan folder in both layouts`, () => {
    for (const [layout, sub] of [['new', join('.do-it', 'plan')], ['legacy', '.plan-it']]) {
      const d = tmp();
      write(join(d, sub, 'r1.state.json'), stateJson({ state: 'done' }));
      const a = gc(GC, ['archive', 'r1', '--dir', d]);
      assert.equal(a.code, 0, `${layout}: ${a.out}${a.err}`);
      const moved = JSON.parse(readFileSync(join(d, sub, 'done', 'r1.state.json'), 'utf8'));
      assert.equal(moved.archive.from, `${sub.split('\\').join('/')}/r1.state.json`, layout);
      const r = gc(GC, ['runs', '--dir', d, '--json']);
      assert.equal(r.code, 0, r.err);
      const rows = JSON.parse(r.out).runs ?? JSON.parse(r.out);
      assert.ok(JSON.stringify(rows).includes('"r1"'), `${layout}: runs lists the archived run`);
    }
  });

  test(`OH-06 [${which}] git worktree: --dir <worktree> shares the main checkout's .do-it/plan/`, () => {
    const main = tmp('planit-onehome-git-');
    const git = (args, cwd = main) => execFileSync('git', args, { cwd, env: { ...ENV, GIT_CEILING_DIRECTORIES: '' }, stdio: 'pipe' });
    git(['init', '-q']);
    git(['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '--allow-empty', '-m', 'init']);
    const wt = join(tmp('planit-onehome-wt-'), 'wt');
    git(['worktree', 'add', '-q', wt]);
    write(join(main, '.do-it', 'plan', 'state.json'), stateJson({ state: 'verify' }));
    const r = spawnSync('node', [GC, 'state', '--dir', wt], { cwd: wt, encoding: 'utf8', env: { ...ENV, GIT_CEILING_DIRECTORIES: '' } });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /verify/);
  });
}

for (const G of GUARDS) {
  const which = G.includes('plugins') ? 'plugin' : 'root';
  test(`OH-07 [${which}] guard denies a PRD write while unfrozen — new layout, legacy layout`, () => {
    for (const sub of [join('.do-it', 'plan'), '.plan-it']) {
      const d = tmp();
      write(join(d, sub, 'state.json'), stateJson());
      assert.equal(guard(G, d, join(d, 'delivery', 'prds', 'prd-1-x.md')), 'deny', sub);
      write(join(d, sub, 'state.json'), stateJson({ contract: { version: '1.0', path: 'delivery/CONTRACT.md' } }));
      assert.equal(guard(G, d, join(d, 'delivery', 'prds', 'prd-1-x.md')), 'allow', `${sub} frozen`);
    }
  });

  test(`OH-08 [${which}] guard protects a named legacy run even when the new folder is in use`, () => {
    const d = tmp();
    write(join(d, '.do-it', 'plan', 'state.json'), stateJson({ contract: { version: '1.0', path: 'delivery/CONTRACT.md' } }));
    write(join(d, '.plan-it', 'old.state.json'), stateJson({ run: { deliveryRoot: 'docs/implementation/old/' } }));
    assert.equal(guard(G, d, join(d, 'docs', 'implementation', 'old', 'prds', 'prd-1.md')), 'deny');
    assert.equal(guard(G, d, join(d, 'delivery', 'prds', 'prd-1.md')), 'allow', 'the active generic run is frozen');
  });

  test(`OH-09 [${which}] guard fails open with no plan state in either folder`, () => {
    assert.equal(guard(G, tmp(), 'delivery/prds/prd-1.md'), 'allow');
  });
}

test('OH-10 build-report reads brand.json from the active plan folder', async () => {
  const { resolveBrand } = await import('../../scripts/build-report.mjs');
  const brand = (name) => JSON.stringify({ name, roles: {} });
  const n = tmp();
  write(join(n, '.do-it', 'plan', 'brand.json'), brand('new'));
  assert.equal(resolveBrand({ manifestDir: n, cwd: n }).brand.name, 'new');
  const l = tmp();
  write(join(l, '.plan-it', 'brand.json'), brand('legacy'));
  assert.equal(resolveBrand({ manifestDir: l, cwd: l }).brand.name, 'legacy');
});

test('OH-11 build-report renders an OKF document without its frontmatter; plain documents are unchanged', async () => {
  const { stripFrontmatter } = await import('../../scripts/build-report.mjs');
  const doc = '---\ntype: PRD\ntitle: "x"\n---\n\n# PRD x\n';
  assert.equal(stripFrontmatter(doc), '# PRD x\n');
  assert.equal(stripFrontmatter('# plain\n'), '# plain\n');
  const hr = '---\nnot frontmatter\n---\nbody\n';
  assert.equal(stripFrontmatter(hr), hr, 'a block without type is not frontmatter');
});

// ---- inside real git repos (no test ceiling): the resolver anchors at the main checkout ----------------------
const NOCEIL = { ...ENV, GIT_CEILING_DIRECTORIES: '' };
function gitRepo() {
  const main = tmp('planit-onehome-repo-');
  const git = (args, cwd = main) => execFileSync('git', args, { cwd, env: NOCEIL, stdio: 'pipe' });
  git(['init', '-q']);
  git(['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '--allow-empty', '-m', 'init']);
  return { main, git };
}
const gcIn = (args, cwd, env = NOCEIL) => {
  const r = spawnSync('node', [GATECHECKS[0], ...args], { cwd, encoding: 'utf8', env });
  return { code: r.status, out: r.stdout + r.stderr };
};

test('OH-12 a freestanding contract in a repo sub-directory stays v2; the repo-root contract is run-backed', () => {
  const { main } = gitRepo();
  write(join(main, '.do-it', 'plan', 'state.json'), stateJson()); // no casesReviewed
  const good = readFileSync(join(ROOT, 'tests', 'fixtures', 'contract-good.md'), 'utf8');
  write(join(main, 'sub', 'delivery', 'CONTRACT.md'), good);
  write(join(main, 'delivery', 'CONTRACT.md'), good);
  const sub = gcIn(['freeze', join(main, 'sub', 'delivery', 'CONTRACT.md')], main);
  assert.equal(sub.code, 0, `sub-directory contract must stay v2:\n${sub.out}`);
  const top = gcIn(['freeze', join(main, 'delivery', 'CONTRACT.md')], main);
  assert.equal(top.code, 1, top.out);
  assert.match(top.out, /C-W1-03/);
});

test('OH-13 testconv and archive from a linked worktree write the main checkout home', () => {
  const { main, git } = gitRepo();
  const wt = join(tmp('planit-onehome-wt2-'), 'wt');
  git(['worktree', 'add', '-q', wt]);
  const t = gcIn(['testconv', '--dir', wt, '--decline'], wt);
  assert.equal(t.code, 0, t.out);
  assert.ok(existsSync(join(main, '.do-it', 'plan', 'state.json')), 'state written to the shared home');
  assert.equal(existsSync(join(wt, '.do-it')), false, 'nothing written in the worktree');
  write(join(main, '.do-it', 'plan', 'r2.state.json'), stateJson({ state: 'done' }));
  const a = gcIn(['archive', 'r2', '--dir', wt], wt);
  assert.equal(a.code, 0, a.out);
  assert.ok(existsSync(join(main, '.do-it', 'plan', 'done', 'r2.state.json')));
});

test('OH-14 with no --dir, DO_IT_PROJECT_DIR anchors the plan folder (a cd into another folder does not move it)', () => {
  const proj = tmp();
  const elsewhere = tmp();
  write(join(proj, '.do-it', 'plan', 'mine.state.json'), stateJson({ state: 'done' }));
  const r = gcIn(['runs', '--json'], elsewhere, { ...ENV, DO_IT_PROJECT_DIR: proj });
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /"mine"/);
});

test('OH-15 the guard anchors at the host project dir (a git checkout) when the hook cwd is a nested folder', () => {
  const { main } = gitRepo();
  write(join(main, '.do-it', 'plan', 'state.json'), stateJson());
  const nested = join(main, 'services', 'api');
  mkdirSync(nested, { recursive: true });
  for (const G of GUARDS) {
    const r = spawnSync('node', [G], {
      encoding: 'utf8',
      env: { ...NOCEIL, CLAUDE_PROJECT_DIR: main },
      input: JSON.stringify({ tool_name: 'Write', cwd: nested, tool_input: { file_path: join(main, 'delivery', 'prds', 'prd-1.md'), content: 'x' } }),
    });
    assert.match(r.stdout, /"deny"/, G);
  }
});

test('OH-16 A4: a sub-project with its own .plan-it uses that folder (nested), from inside it or via --dir', () => {
  const { main } = gitRepo();
  write(join(main, '.do-it', 'plan', 'state.json'), stateJson({ state: 'intake' }));
  const sub = join(main, 'Standards');
  write(join(sub, '.plan-it', 'state.json'), stateJson({ state: 'discovery' }));
  const deep = join(sub, 'notes');
  mkdirSync(deep, { recursive: true });
  const fromInside = gcIn(['state', '--dir', sub], deep);
  assert.equal(fromInside.code, 0, fromInside.out);
  assert.match(fromInside.out, /discovery/);
  assert.match(fromInside.out, /sub-project plan folder .*Standards\/\.plan-it in use/);
  const runs = gcIn(['runs', '--json'], deep);
  assert.match(runs.out, /"discovery"/, 'no --dir: the nearest .plan-it from cwd wins');
  gcIn(['testconv', '--dir', sub, '--decline'], main);
  assert.equal(JSON.parse(readFileSync(join(sub, '.plan-it', 'state.json'), 'utf8')).testConventions.declined, true);
  assert.equal(JSON.parse(readFileSync(join(main, '.do-it', 'plan', 'state.json'), 'utf8')).testConventions, undefined);
  // a contract at the sub-project's canonical delivery path is backed by the sub-project's run
  write(join(sub, 'delivery', 'CONTRACT.md'), readFileSync(join(ROOT, 'tests', 'fixtures', 'contract-good.md'), 'utf8'));
  const fr = gcIn(['freeze', join(sub, 'delivery', 'CONTRACT.md')], main);
  assert.equal(fr.code, 1, fr.out);
  assert.match(fr.out, /C-W1-03: casesReviewed !== true in .*Standards\/\.plan-it\/state\.json/);
});

test('OH-17 A5: a repo nested under the session folder keeps its own plan folder', () => {
  const session = tmp('planit-onehome-session-');
  const repo = join(session, 'app');
  mkdirSync(repo);
  execFileSync('git', ['init', '-q'], { cwd: repo, env: NOCEIL });
  write(join(repo, '.do-it', 'plan', 'app.state.json'), stateJson({ state: 'done' }));
  write(join(session, '.do-it', 'plan', 'outer.state.json'), stateJson({ state: 'done' }));
  const r = gcIn(['runs', '--json'], repo, { ...NOCEIL, DO_IT_PROJECT_DIR: session });
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /"app"/);
  assert.doesNotMatch(r.out, /"outer"/);
});

test('OH-18 the guard protects a nested sub-project plan folder', () => {
  const { main } = gitRepo();
  write(join(main, '.do-it', 'plan', 'state.json'), stateJson({ contract: { version: '1.0', path: 'delivery/CONTRACT.md' } }));
  const sub = join(main, 'Standards');
  write(join(sub, '.plan-it', 'state.json'), stateJson());
  for (const G of GUARDS) {
    const r = spawnSync('node', [G], {
      encoding: 'utf8',
      env: { ...NOCEIL, CLAUDE_PROJECT_DIR: main },
      input: JSON.stringify({ tool_name: 'Write', cwd: sub, tool_input: { file_path: join(sub, 'delivery', 'prds', 'prd-1.md'), content: 'x' } }),
    });
    assert.match(r.stdout, /"deny"/, `${G}: the sub-project's unfrozen run governs`);
    const top = spawnSync('node', [G], {
      encoding: 'utf8',
      env: { ...NOCEIL, CLAUDE_PROJECT_DIR: main },
      input: JSON.stringify({ tool_name: 'Write', cwd: main, tool_input: { file_path: join(main, 'delivery', 'prds', 'prd-1.md'), content: 'x' } }),
    });
    assert.equal(top.stdout, '', `${G}: the repo's own frozen run allows`);
  }
});
