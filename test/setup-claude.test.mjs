import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeWorld } from './harness.mjs';
import { fakeClaude } from './fake-claude.mjs';

const SHIPPED = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'grove', 'SKILL.md'), 'utf8');
const flags = (w, ...more) => ['setup', '--projects', w.projects, '--root', w.root, '--no-shell', '--json', ...more];
const skillFile = (w) => join(w.home, '.claude', 'skills', 'grove', 'SKILL.md');
const entry = (r, name, platform) =>
  JSON.parse(r.stdout).integrations.find((i) => i.name === name && i.platform === platform);
const MCP_ADD = ['mcp', 'add', '--scope', 'user', 'grove', '--', 'grove', 'mcp'];

test('claude on PATH: the skill is copied to ~/.claude/skills/grove and reported added', () => {
  const w = makeWorld();
  fakeClaude(w);
  const r = w.run(flags(w));
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).platforms, ['claude']);
  assert.deepEqual(entry(r, 'skill', 'claude'), {
    name: 'skill', platform: 'claude', status: 'added', target: join(w.home, '.claude', 'skills', 'grove'),
  });
  assert.equal(readFileSync(skillFile(w), 'utf8'), SHIPPED);
});

test('a skill copy that differs is overwritten and reported updated; an identical one is present', () => {
  const w = makeWorld();
  fakeClaude(w);
  mkdirSync(dirname(skillFile(w)), { recursive: true });
  writeFileSync(skillFile(w), 'old');
  assert.equal(entry(w.run(flags(w)), 'skill', 'claude').status, 'updated');
  assert.equal(readFileSync(skillFile(w), 'utf8'), SHIPPED);
  assert.equal(entry(w.run(flags(w)), 'skill', 'claude').status, 'present');
});

test('mcp absent: runs claude mcp add --scope user and reports added; a rerun adds nothing', () => {
  const w = makeWorld();
  const c = fakeClaude(w);
  const r = w.run(flags(w));
  assert.equal(entry(r, 'mcp', 'claude').status, 'added');
  assert.deepEqual(c.registry().grove, { command: 'grove', args: ['mcp'], scope: 'user' });
  assert.deepEqual(c.calls().filter((a) => a[1] === 'add'), [MCP_ADD]);
  const again = w.run(flags(w));
  assert.equal(again.code, 0, again.stderr);
  assert.equal(entry(again, 'mcp', 'claude').status, 'present');
  assert.equal(c.calls().filter((a) => a[1] === 'add').length, 1);
  assert.equal(entry(again, 'skill', 'claude').status, 'present');
});

test('mcp registered with another command: a warning, never overwritten', () => {
  const w = makeWorld();
  const c = fakeClaude(w, { mcp: { command: 'npx', args: ['grove-old'], scope: 'user' } });
  const r = w.run(flags(w));
  assert.equal(r.code, 0, r.stderr);
  assert.equal(entry(r, 'mcp', 'claude').status, 'present');
  assert.ok(JSON.parse(r.stdout).warnings.some((x) => /mcp/i.test(x) && /npx/.test(x)));
  assert.equal(c.calls().some((a) => a[1] === 'add'), false);
  assert.equal(c.registry().grove.command, 'npx');
});

test('no platform detected: skill and mcp are skipped with one reason each, exit 0, nothing copied', () => {
  const w = makeWorld();
  const r = w.run(flags(w));
  assert.equal(r.code, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.deepEqual(out.platforms, []);
  for (const name of ['skill', 'mcp']) {
    const e = out.integrations.find((i) => i.name === name);
    assert.equal(e.status, 'skipped');
    assert.match(e.reason, /no agent platform found \(claude, codex\)/);
  }
  assert.equal(existsSync(join(w.home, '.claude')), false);
});

test('--platform with an unknown id is a usage error before any work', () => {
  const w = makeWorld();
  const r = w.run(flags(w, '--platform', 'claude,vim'));
  assert.equal(r.code, 1);
  const out = JSON.parse(r.stdout);
  assert.equal(out.code, 'usage');
  assert.match(out.message, /vim/);
  assert.equal(w.configExists(), false);
});

test('--platform claude overrides detection: the skill is copied, mcp fails when claude is missing', () => {
  const w = makeWorld();
  const r = w.run(flags(w, '--platform', 'claude'));
  assert.deepEqual(JSON.parse(r.stdout).platforms, ['claude']);
  assert.equal(entry(r, 'skill', 'claude').status, 'added');
  assert.equal(entry(r, 'mcp', 'claude').status, 'failed');
  assert.equal(r.code, 1);
});

test('--no-skill and --no-mcp skip their integration and touch nothing', () => {
  const w = makeWorld();
  const c = fakeClaude(w);
  const r = w.run(flags(w, '--no-skill', '--no-mcp'));
  assert.equal(r.code, 0, r.stderr);
  assert.equal(entry(r, 'skill', 'claude').status, 'skipped');
  assert.equal(entry(r, 'mcp', 'claude').status, 'skipped');
  assert.match(entry(r, 'skill', 'claude').reason, /--no-skill/);
  assert.equal(existsSync(join(w.home, '.claude')), false);
  assert.deepEqual(c.calls(), []);
});

test('mcp add failing is a failed integration with the claude stderr, exit 1', () => {
  const w = makeWorld();
  w.fakeBin('claude', `if (process.argv[3] === 'get') process.exit(1);
console.error('boom'); process.exit(1);`);
  const r = w.run(flags(w));
  assert.equal(r.code, 1);
  assert.match(entry(r, 'mcp', 'claude').reason, /boom/);
  assert.equal(entry(r, 'skill', 'claude').status, 'added');
});

test('CLAUDE_CONFIG_DIR moves the skills folder (verified against claude 2.1.332)', () => {
  const w = makeWorld();
  fakeClaude(w);
  const dir = join(w.base, 'cfg');
  const r = w.run(flags(w), { env: { CLAUDE_CONFIG_DIR: dir } });
  assert.equal(entry(r, 'skill', 'claude').target, join(dir, 'skills', 'grove'));
  assert.equal(readFileSync(join(dir, 'skills', 'grove', 'SKILL.md'), 'utf8'), SHIPPED);
  assert.equal(existsSync(join(w.home, '.claude')), false);
});

test('text output lists each integration with its platform', () => {
  const w = makeWorld();
  fakeClaude(w);
  const r = w.run(['setup', '--projects', w.projects, '--root', w.root, '--no-shell']);
  assert.match(r.stdout, /skill \(claude\): added/);
  assert.match(r.stdout, /mcp \(claude\): added/);
});

// Partial failure (ALL-52): one failed integration does not stop the rest; exit 1, setup_incomplete.
test('one failed and one ok integration: json has code setup_incomplete, the full result, config saved', () => {
  const w = makeWorld();
  w.fakeBin('claude', `if (process.argv[3] === 'get') process.exit(1);
console.error('boom'); process.exit(1);`);
  const r = w.run(flags(w));
  assert.equal(r.code, 1);
  const j = JSON.parse(r.stdout);
  assert.equal(j.version, 1);
  assert.equal(j.code, 'setup_incomplete');
  assert.match(j.message, /mcp \(claude\)/);
  assert.match(j.message, /boom/);
  assert.equal(j.integrations.find((i) => i.name === 'skill').status, 'added');
  const f = j.integrations.find((i) => i.status === 'failed');
  assert.match(f.reason, /boom/);
  assert.deepEqual(j.platforms, ['claude']);
  assert.ok(j.configPath && j.repos);
  assert.ok(existsSync(j.configPath));
});

test('text mode: the failed integration is printed once with its reason; the others still print', () => {
  const w = makeWorld();
  w.fakeBin('claude', `if (process.argv[3] === 'get') process.exit(1);
console.error('boom'); process.exit(1);`);
  const r = w.run(['setup', '--projects', w.projects, '--root', w.root, '--no-shell']);
  assert.equal(r.code, 1);
  const all = r.stdout + r.stderr;
  assert.equal(all.match(/boom/g).length, 1);
  assert.match(r.stdout, /skill \(claude\): added/);
  assert.match(r.stdout, /Saved config/);
});

test('all integrations ok exits 0 with no code; a skipped integration is not a failure', () => {
  const w = makeWorld();
  fakeClaude(w);
  const ok = w.run(flags(w));
  assert.equal(ok.code, 0, ok.stderr);
  assert.equal(JSON.parse(ok.stdout).code, undefined);
  const skipped = w.run(flags(w, '--no-mcp'));
  assert.equal(skipped.code, 0, skipped.stderr);
  assert.equal(JSON.parse(skipped.stdout).integrations.find((i) => i.name === 'mcp').status, 'skipped');
});
