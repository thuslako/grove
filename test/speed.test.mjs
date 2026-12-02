import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { makeWorld } from './harness.mjs';

// Speed budgets (ADR 0003): grove's own time per call.
const IN_REPO_BUDGET_MS = 100;
const MULTI_REPO_BUDGET_MS = 300;

// Method, so machine load does not fail the test and the budgets stay as they are:
// - One warm-up call first (disk cache, first spawn).
// - Each round runs the baseline (`node -e ''`, bare Node start) and grove back to back,
//   so a load spike hits both. Grove's own time = grove - baseline, per round.
// - The verdict is the median of the rounds, so one bad round cannot decide it.
const ROUNDS = 11;

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

function timed(fn) {
  const t = process.hrtime.bigint();
  fn();
  return Number(process.hrtime.bigint() - t) / 1e6;
}

function ownTime(w, args, opts) {
  const baseline = () => spawnSync(process.execPath, ['-e', '']);
  assert.equal(w.run(args, opts).code, 0);
  baseline();
  const own = [];
  for (let i = 0; i < ROUNDS; i++) {
    const base = timed(baseline);
    const grove = timed(() => assert.equal(w.run(args, opts).code, 0));
    own.push(grove - base);
  }
  return median(own);
}

function sixRepos() {
  const w = makeWorld();
  const repos = [];
  for (let i = 0; i < 6; i++) {
    const r = w.makeRepo(`repo${i}`);
    w.addWorktree(r, `topic-${i}`, join(w.root, `repo${i}`, `topic-${i}`));
    repos.push(r);
  }
  w.setup();
  return { w, repos };
}

test('a match in the current repo is fast (median of own time)', () => {
  const { w, repos } = sixRepos();
  const ms = ownTime(w, ['path', 'topic-3'], { cwd: repos[3] });
  console.log(`# in-repo own-time median ${ms.toFixed(0)} ms`);
  assert.ok(ms < IN_REPO_BUDGET_MS, `median ${ms.toFixed(0)} ms`);
});

test('a search of all repos with 6 repos is fast (median of own time)', () => {
  const { w } = sixRepos();
  const ms = ownTime(w, ['path', 'topic-3']);
  console.log(`# multi-repo own-time median ${ms.toFixed(0)} ms`);
  assert.ok(ms < MULTI_REPO_BUDGET_MS, `median ${ms.toFixed(0)} ms`);
});
