import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { makeWorld } from './harness.mjs';

test('setup with flags saves config and the repos found one level deep', () => {
  const w = makeWorld();
  const a = w.makeRepo('alpha');
  const b = w.makeRepo('beta');
  const r = w.setup();
  assert.equal(r.code, 0, r.stderr);
  const cfg = w.readConfig();
  assert.equal(cfg.projectsFolder, w.projects);
  assert.equal(cfg.groveRoot, w.root);
  assert.deepEqual([...cfg.repos].sort(), [a, b].sort());
});

test('setup --json prints one object with version 1', () => {
  const w = makeWorld();
  const a = w.makeRepo('alpha');
  const r = w.run(['setup', '--projects', w.projects, '--root', w.root, '--json', '--no-shell', '--no-skill', '--no-mcp']);
  assert.equal(r.code, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.version, 1);
  assert.deepEqual(out.repos, [a]);
});

test('setup ignores folders that are not main checkouts', () => {
  const w = makeWorld();
  const a = w.makeRepo('alpha');
  w.addWorktree(a, 'feat', join(w.projects, 'alpha-feat'));
  w.run(['setup', '--projects', w.projects, '--root', w.root, '--no-shell', '--no-skill', '--no-mcp']);
  assert.deepEqual(w.readConfig().repos, [a]);
});

test('setup without flags exits 1 with an error', () => {
  const w = makeWorld();
  const r = w.run(['setup', '--no-shell', '--no-skill', '--no-mcp']);
  assert.equal(r.code, 1);
  assert.match(r.stderr, /--projects/);
});

test('setup with a missing projects folder exits 1 as JSON in --json mode', () => {
  const w = makeWorld();
  const r = w.run(['setup', '--projects', join(w.base, 'nope'), '--root', w.root, '--json', '--no-shell', '--no-skill', '--no-mcp']);
  assert.equal(r.code, 1);
  const out = JSON.parse(r.stdout);
  assert.equal(out.version, 1);
  assert.equal(typeof out.code, 'string');
  assert.equal(typeof out.message, 'string');
});
