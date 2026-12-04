import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { readdirSync, realpathSync } from 'node:fs';
import { makeWorld } from './harness.mjs';

// Guard: no test may touch the developer's real home or find a real claude or codex.
const node = (w, code, extra) =>
  spawnSync(process.execPath, ['-e', code], { encoding: 'utf8', env: w.env(extra), cwd: w.base });

test('a child process sees the temp HOME, not the real one', () => {
  const w = makeWorld();
  const r = node(w, 'console.log(JSON.stringify([process.env.HOME, require("os").homedir()]))');
  const [home, osHome] = JSON.parse(r.stdout);
  assert.equal(realpathSync(home), realpathSync(join(w.base, 'home')));
  assert.equal(realpathSync(osHome), realpathSync(join(w.base, 'home')));
  assert.notEqual(realpathSync(home), realpathSync(homedir()));
});

test('PATH holds only git and node', () => {
  const w = makeWorld();
  const r = node(w, 'console.log(process.env.PATH)');
  assert.equal(r.stdout.trim(), join(w.base, 'bin'));
  assert.deepEqual(readdirSync(join(w.base, 'bin')).sort(), ['git', 'node']);
});

test('platform variables are removed even when the parent sets them', () => {
  const w = makeWorld();
  const saved = {};
  for (const k of ['CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'ZDOTDIR']) { saved[k] = process.env[k]; process.env[k] = '/real'; }
  try {
    const r = node(w, 'console.log(JSON.stringify([process.env.CLAUDE_CONFIG_DIR, process.env.CODEX_HOME, process.env.ZDOTDIR]))');
    assert.deepEqual(JSON.parse(r.stdout), [null, null, null]);
    const r2 = node(w, 'console.log(process.env.CODEX_HOME)', { CODEX_HOME: '/x' });
    assert.equal(r2.stdout.trim(), '/x', 'a test can set one on purpose');
  } finally {
    for (const [k, v] of Object.entries(saved)) v === undefined ? delete process.env[k] : (process.env[k] = v);
  }
});

test('fakeBin puts a runnable stub on PATH and nothing else is found', () => {
  const w = makeWorld();
  w.fakeBin('claude', 'console.log("fake " + process.argv.slice(2).join(" "))');
  const r = spawnSync('claude', ['mcp', 'get'], { encoding: 'utf8', env: w.env() });
  assert.equal(r.stdout.trim(), 'fake mcp get');
  assert.notEqual(spawnSync('codex', ['--version'], { env: w.env() }).status, 0);
});
