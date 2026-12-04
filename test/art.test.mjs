import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWorld, fixture } from './harness.mjs';

// Clean art env: CI and GROVE_NO_ART empty count as unset.
const ART = { GROVE_FORCE_TTY: '1', CI: '', GROVE_NO_ART: '', NO_COLOR: '1' };
const strip = (s) => s.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
const FINAL = [
  '        ,@@@,',
  '     ,@@\\@@/@@,',
  '    @@@@\\|/@@@@',
  "     '@@@|@@@'",
  '         |',
  '     ~~~~|~~~~  grove',
].join('\n');

const setupArgs = (w) => ['setup', '--projects', w.projects, '--root', w.root, '--no-shell', '--no-skill', '--no-mcp'];

test('setup in person mode ends on the final tree frame, on stderr', () => {
  const w = makeWorld();
  const r = w.run(setupArgs(w), { env: ART });
  assert.equal(r.code, 0, r.stderr);
  assert.ok(strip(r.stderr).includes(FINAL), r.stderr);
  assert.ok(!strip(r.stdout).includes('@@@'), 'no art on stdout');
});

test('setup grows the tree in four frames, seed to full tree', () => {
  const w = makeWorld();
  const r = w.run(setupArgs(w), { env: ART });
  // Each frame redraw starts with a cursor-up code; four frames = three redraws.
  assert.equal((r.stderr.match(/\x1b\[6A/g) ?? []).length, 3);
  const first = strip(r.stderr).split('\n').slice(0, 6).join('\n');
  assert.ok(!first.includes('@'), 'first frame is a seed, no leaves');
});

test('setup animation takes under 500 ms in total', () => {
  const w = makeWorld();
  const t0 = Date.now();
  const r = w.run(setupArgs(w), { env: ART });
  const ms = Date.now() - t0;
  assert.equal(r.code, 0, r.stderr);
  assert.ok(ms < 500, `took ${ms} ms`);
});

test('art uses colour unless NO_COLOR is set', () => {
  const w = makeWorld();
  const plain = w.run(setupArgs(w), { env: ART });
  assert.ok(!/\x1b\[3\dm/.test(plain.stderr), 'NO_COLOR: no colour codes');
  const w2 = makeWorld();
  const col = w2.run(setupArgs(w2), { env: { ...ART, NO_COLOR: '' } });
  assert.ok(/\x1b\[3\dm/.test(col.stderr), 'colour codes present');
});

test('no art without a TTY', () => {
  const w = makeWorld();
  const r = w.run(setupArgs(w), { env: { CI: '', GROVE_NO_ART: '', GROVE_FORCE_TTY: '' } });
  assert.equal(r.code, 0, r.stderr);
  assert.ok(!r.stderr.includes('@@@'));
});

test('no art with --json', () => {
  const w = makeWorld();
  const r = w.run([...setupArgs(w), '--json'], { env: ART });
  assert.equal(r.code, 0, r.stderr);
  assert.ok(!r.stderr.includes('@@@') && !r.stdout.includes('@@@'));
});

test('no art with CI=1', () => {
  const w = makeWorld();
  const r = w.run(setupArgs(w), { env: { ...ART, CI: '1' } });
  assert.ok(!r.stderr.includes('@@@'));
});

test('no art with GROVE_NO_ART=1', () => {
  const w = makeWorld();
  const r = w.run(setupArgs(w), { env: { ...ART, GROVE_NO_ART: '1' } });
  assert.ok(!r.stderr.includes('@@@'));
});

const many = () => fixture({ a: ['a', 'feat/one'], b: ['b', 'feat/two'] });

test('pick list is headed by a static leaf and the title', () => {
  const { w } = many();
  const r = w.run(['feat'], { env: ART, input: '1\n' });
  assert.equal(r.code, 0, r.stderr);
  const err = strip(r.stderr);
  assert.match(err.split('\n')[0], /,@@@,\s+grove/);
  assert.ok(err.indexOf('grove') < err.indexOf('1)'));
  assert.ok(!err.includes('~~~~'), 'static: not the full tree');
});

test('pick list has no art with CI=1 or GROVE_NO_ART=1', () => {
  const { w } = many();
  for (const extra of [{ CI: '1' }, { GROVE_NO_ART: '1' }]) {
    const r = w.run(['feat'], { env: { ...ART, ...extra }, input: '1\n' });
    assert.ok(!r.stderr.includes('@@@'), JSON.stringify(extra));
  }
});

test('no art on path, ls, create, rm, scan or a plain jump', () => {
  const { w } = fixture({ a: ['a', 'feat/one'], b: ['b', 'feat/two'] });
  const runs = [
    ['path', 'one'], ['ls'], ['scan'], ['one'],
    ['create', 'new-1', '--repo', 'alpha', '--no-fetch'],
    ['rm', 'two'],
  ];
  for (const args of runs) {
    const r = w.run(args, { env: ART });
    assert.ok(!(r.stderr + r.stdout).includes('@@@'), args.join(' '));
  }
});
