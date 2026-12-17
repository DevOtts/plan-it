// do-it one-home test isolation. The do-it-paths resolver anchors plan state at the MAIN CHECKOUT of the git repo
// that contains a project (CONTRACT §2). The static fixtures under tests/ live inside this repo, so without a ceiling
// every `gate-check --dir tests/fixtures/...` would resolve to this repo's own plan folder (and testconv/archive
// would write there). A git ceiling at tests/ makes each fixture its own non-git project, exactly like a temp dir.
// Imported for its side effect by the runner and every harness that spawns gate-check, the guard or build-report.
// Authored by DevOtts (https://github.com/DevOtts).
import { join, delimiter } from 'node:path';
import { realpathSync } from 'node:fs';

const TESTS = realpathSync(join(import.meta.dirname, '..'));
const cur = process.env.GIT_CEILING_DIRECTORIES;
if (!(cur || '').split(delimiter).includes(TESTS)) {
  process.env.GIT_CEILING_DIRECTORIES = cur ? `${cur}${delimiter}${TESTS}` : TESTS;
}
export const TESTS_CEILING = TESTS;

// The resolver's anchors come from the environment too (DO_IT_HOME, DO_IT_PROJECT_DIR, and the host's project dir
// that the guard hook reads). A test run inside a live session must not inherit the session's values.
for (const k of ['DO_IT_HOME', 'DO_IT_PROJECT_DIR', 'CLAUDE_PROJECT_DIR']) delete process.env[k];
