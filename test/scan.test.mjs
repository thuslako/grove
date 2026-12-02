import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWorld } from './harness.mjs';

test('scan saves repos cloned after setup', () => {
  const w = makeWorld();
  const a = w.makeRepo('alpha');
  w.setup();
  const b = w.makeRepo('beta');
  const r = w.run(['scan']);
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual([...w.readConfig().repos].sort(), [a, b].sort());
});

test('scan --json lists repos with version 1', () => {
  const w = makeWorld();
  const a = w.makeRepo('alpha');
  w.setup();
  const out = JSON.parse(w.run(['scan', '--json']).stdout);
  assert.equal(out.version, 1);
  assert.deepEqual(out.repos, [a]);
});

test('scan without a config exits 1 with a no_config JSON error', () => {
  const w = makeWorld();
  const r = w.run(['scan', '--json']);
  assert.equal(r.code, 1);
  assert.equal(JSON.parse(r.stdout).code, 'no_config');
});
