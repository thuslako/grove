import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeWorld } from './harness.mjs';
import { fakeCodex } from './fake-codex.mjs';
import { fakeClaude } from './fake-claude.mjs';

const SHIPPED = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'grove', 'SKILL.md'), 'utf8');
const flags = (w, ...more) => ['setup', '--projects', w.projects, '--root', w.root, '--no-shell', '--json', ...more];
const entry = (r, name, platform) =>
  JSON.parse(r.stdout).integrations.find((i) => i.name === name && i.platform === platform);
const MCP_ADD = ['mcp', 'add', 'grove', '--', 'grove', 'mcp'];

test('codex on PATH: the skill goes to ~/.agents/skills/grove (made when missing) and mcp is added', () => {
  const w = makeWorld();
  const c = fakeCodex(w);
  const r = w.run(flags(w));
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).platforms, ['codex']);
  assert.deepEqual(entry(r, 'skill', 'codex'), {
    name: 'skill', platform: 'codex', status: 'added', target: join(w.home, '.agents', 'skills', 'grove'),
  });
  assert.equal(readFileSync(join(w.home, '.agents', 'skills', 'grove', 'SKILL.md'), 'utf8'), SHIPPED);
  assert.equal(entry(r, 'mcp', 'codex').status, 'added');
  assert.deepEqual(c.calls().filter((a) => a[1] === 'add'), [MCP_ADD]);
  assert.deepEqual(c.registry().grove, { command: 'grove', args: ['mcp'] });
});

test('a rerun is idempotent: skill and mcp are present and add runs once', () => {
  const w = makeWorld();
  const c = fakeCodex(w);
  w.run(flags(w));
  const again = w.run(flags(w));
  assert.equal(again.code, 0, again.stderr);
  assert.equal(entry(again, 'skill', 'codex').status, 'present');
  assert.equal(entry(again, 'mcp', 'codex').status, 'present');
  assert.equal(c.calls().filter((a) => a[1] === 'add').length, 1);
});

test('mcp registered with another command: a warning, never overwritten', () => {
  const w = makeWorld();
  const c = fakeCodex(w, { mcp: { command: 'npx', args: ['grove-old'] } });
  const r = w.run(flags(w));
  assert.equal(r.code, 0, r.stderr);
  assert.equal(entry(r, 'mcp', 'codex').status, 'present');
  assert.ok(JSON.parse(r.stdout).warnings.some((x) => /mcp/i.test(x) && /npx grove-old/.test(x)));
  assert.equal(c.calls().some((a) => a[1] === 'add'), false);
  assert.equal(c.registry().grove.command, 'npx');
});

test('CODEX_HOME set but missing: mcp fails and grove does not create it', () => {
  const w = makeWorld();
  const c = fakeCodex(w);
  const home = join(w.base, 'nope');
  const r = w.run(flags(w), { env: { CODEX_HOME: home } });
  assert.equal(r.code, 1);
  assert.equal(entry(r, 'mcp', 'codex').status, 'failed');
  assert.match(entry(r, 'mcp', 'codex').reason, /CODEX_HOME/);
  assert.equal(existsSync(home), false);
  assert.equal(c.calls().some((a) => a[1] === 'add'), false);
  assert.equal(entry(r, 'skill', 'codex').status, 'added');
});

test('CODEX_HOME set and present: mcp is added', () => {
  const w = makeWorld();
  fakeCodex(w);
  const home = join(w.base, 'codex-home');
  mkdirSync(home);
  const r = w.run(flags(w), { env: { CODEX_HOME: home } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(entry(r, 'mcp', 'codex').status, 'added');
});

test('--platform claude,codex wires both', () => {
  const w = makeWorld();
  fakeClaude(w);
  fakeCodex(w);
  const r = w.run(flags(w, '--platform', 'claude,codex'));
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).platforms, ['claude', 'codex']);
  for (const p of ['claude', 'codex']) {
    assert.equal(entry(r, 'skill', p).status, 'added');
    assert.equal(entry(r, 'mcp', p).status, 'added');
  }
});
