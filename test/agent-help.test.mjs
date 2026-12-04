import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWorld } from './harness.mjs';

const w = makeWorld();
const help = () => w.run(['agent-help']);
const helpJson = () => JSON.parse(w.run(['agent-help', '--json']).stdout);

test('agent-help prints the facts an agent needs', () => {
  const r = help();
  assert.equal(r.code, 0, r.stderr);
  for (const s of ['exit 0', 'exit 1', 'exit 2', 'exit 3', '"version": 1', 'cd "$(grove path', 'grove mcp']) {
    assert.ok(r.stdout.includes(s), `missing: ${s}`);
  }
  assert.match(r.stdout, /never prompt/i);
});

test('agent-help --json carries the same facts as data', () => {
  const r = w.run(['agent-help', '--json']);
  assert.equal(r.code, 0, r.stderr);
  const d = JSON.parse(r.stdout);
  assert.equal(d.version, 1);
  assert.deepEqual(d.exitCodes.map((e) => e.code), [0, 1, 2, 3]);
  assert.ok(d.commands.length > 5);
  assert.ok(d.pattern.includes('grove path'));
});

test('every command named in agent-help exists', () => {
  const names = helpJson().commands.map((c) => c.name);
  for (const name of ['path', 'ls', 'create', 'rm', 'root', 'mcp']) assert.ok(names.includes(name), name);
  for (const name of names) {
    const r = w.run([name, '--help']);
    assert.equal(r.code, 0, `${name} --help: ${r.stderr}`);
  }
});

test('help uses the glossary term Jump, not "Move into"', () => {
  assert.match(help().stdout, /Jump to a worktree/);
  assert.doesNotMatch(help().stdout, /move into/i);
});

test('every error code in agent-help is a code the CLI can print, including internal', () => {
  const codes = helpJson().json.errorCodes;
  assert.ok(codes.includes('internal') && codes.includes('git_failed') && codes.includes('step_failed') && codes.includes('setup_incomplete') && codes.includes('integration_failed'));
});

test('every `grove <word>` in the text help is a listed command', () => {
  const names = new Set(helpJson().commands.map((c) => c.name));
  const used = [...help().stdout.matchAll(/\bgrove ([a-z][a-z-]*)/g)].map((m) => m[1]);
  assert.ok(used.length > 5);
  for (const u of used) assert.ok(names.has(u), `agent-help names unknown command: ${u}`);
});
