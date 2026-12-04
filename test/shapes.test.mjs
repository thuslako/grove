import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixture } from './harness.mjs';
import { startMcp } from './mcp-harness.mjs';

// The documented JSON shapes (agent-help --json) must match what the commands print.
const README = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'README.md'), 'utf8');

// Every key path in a value; arrays contribute the keys of all their items.
function keyPaths(v, prefix = '') {
  if (Array.isArray(v)) return v.flatMap((x) => keyPaths(x, prefix));
  if (v === null || typeof v !== 'object') return [];
  return Object.entries(v).flatMap(([k, x]) => [`${prefix}${k}`, ...keyPaths(x, `${prefix}${k}.`)]);
}
const top = (v) => Object.keys(v).sort();

function assertMatches(name, shapes, live) {
  const doc = shapes[name];
  assert.ok(doc, `no documented shape: ${name}`);
  assert.deepEqual(top(live), top(doc), `${name}: top-level keys differ`);
  const known = new Set(keyPaths(doc));
  for (const k of keyPaths(live)) assert.ok(known.has(k), `${name}: undocumented key ${k}`);
}

function world() {
  const f = fixture({ one: ['a', 'feat-one'], two: ['a', 'feat-two'] });
  writeFileSync(join(f.a, '.env'), 'X');
  writeFileSync(join(f.a, '.grove.json'), JSON.stringify({ copy: ['.env'], run: ['true'] }));
  const shapes = JSON.parse(f.w.run(['agent-help', '--json']).stdout).json.shapes;
  const j = (args, opts) => JSON.parse(f.w.run([...args, '--json'], opts).stdout);
  return { ...f, shapes, j };
}

test('documented JSON shapes match the live output of every command', () => {
  const { w, a, shapes, j } = world();
  assertMatches('path', shapes, j(['path', 'feat-one']));
  assertMatches('ls', shapes, j(['ls']));
  assertMatches('root', shapes, j(['root'], { cwd: a }));
  assertMatches('scan', shapes, j(['scan']));
  assertMatches('setup', shapes, j(['setup', '--projects', w.projects, '--root', w.root, '--no-shell', '--no-skill', '--no-mcp']));
  assertMatches('setupRun', shapes, j(['setup-run', 'feat-one']));
  assertMatches('create', shapes, j(['create', 'work-1', '--repo', a, '--no-fetch']));
  assertMatches('createExisting', shapes, j(['create', 'work-1', '--repo', a, '--no-fetch']));
  assertMatches('manyMatches', shapes, j(['path', 'feat']));
  assertMatches('rmMany', shapes, j(['rm', 'feat-two', 'nope']));
  assertMatches('rm', shapes, j(['rm', 'feat-two']));
  assertMatches('init', shapes, j(['init', 'zsh']));
  assertMatches('error', shapes, j(['path', 'zzz-none']));
});

test('the README lists the same shapes', () => {
  const { shapes } = world();
  for (const name of ['path', 'ls', 'create', 'createExisting', 'rm', 'rmMany', 'root', 'scan', 'setup', 'setupRun', 'init', 'error', 'manyMatches', 'mcpFindWorktree']) {
    assert.ok(README.includes(JSON.stringify(shapes[name])), `README misses the ${name} shape`);
  }
});

test('MCP find_worktree nests the worktree, as documented', async () => {
  const { w, shapes } = world();
  const mcp = startMcp(w);
  const r = await mcp.modern('tools/call', { name: 'find_worktree', arguments: { query: 'feat-one' } });
  await mcp.close();
  assertMatches('mcpFindWorktree', shapes, r.result.structuredContent);
  assert.deepEqual(Object.keys(r.result.structuredContent.worktree).sort(), ['branch', 'path', 'repo']);
});
