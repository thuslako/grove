import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { makeWorld, fixture } from './harness.mjs';
import { runShell, shellInstalled } from './shell-harness.mjs';

const TTY = { GROVE_FORCE_TTY: '1' };

test('setup in person mode asks for projects folder and grove root', () => {
  const w = makeWorld();
  const a = w.makeRepo('alpha');
  const root = join(w.base, 'my-root');
  const r = w.run(['setup', '--no-shell', '--no-skill', '--no-mcp'], { env: TTY, input: `${w.projects}\n${root}\n` });
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stderr, /projects folder/i);
  assert.match(r.stderr, /grove root/i);
  const cfg = w.readConfig();
  assert.equal(cfg.projectsFolder, w.projects);
  assert.equal(cfg.groveRoot, root);
  assert.deepEqual(cfg.repos, [a]);
});

test('setup in person mode: empty root answer defaults to <projects>/.grove', () => {
  const w = makeWorld();
  const r = w.run(['setup', '--no-shell', '--no-skill', '--no-mcp'], { env: TTY, input: `${w.projects}\n\n` });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(w.readConfig().groveRoot, join(w.projects, '.grove'));
  assert.ok(r.stderr.includes(join(w.projects, '.grove')), 'default is shown in the prompt');
});

test('setup in person mode: no projects folder answer cancels without saving', () => {
  const w = makeWorld();
  const r = w.run(['setup', '--no-shell', '--no-skill', '--no-mcp'], { env: TTY, input: '' });
  assert.equal(r.code, 1);
  assert.equal(w.configExists(), false);
});

test('setup with no TTY and no flags fails at once with a clear message', () => {
  const w = makeWorld();
  const r = w.run(['setup', '--no-shell', '--no-skill', '--no-mcp'], { input: `${w.projects}\n${w.root}\n` });
  assert.equal(r.code, 1);
  assert.match(r.stderr, /--projects/);
  assert.match(r.stderr, /--root/);
  assert.match(r.stderr, /terminal/i);
  assert.equal(w.configExists(), false);
});

const icloud = (w) => join(w.base, 'Library', 'Mobile Documents', 'com~apple~CloudDocs', 'grove');

test('setup warns when the grove root is in an iCloud-synced folder', () => {
  const w = makeWorld();
  const r = w.run(['setup', '--projects', w.projects, '--root', icloud(w), '--no-shell', '--no-skill', '--no-mcp']);
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stderr, /icloud/i);
});

test('setup does not warn for a plain folder', () => {
  const w = makeWorld();
  assert.doesNotMatch(w.setup().stderr, /icloud/i);
});

test('setup --json carries the iCloud warning inside the JSON only', () => {
  const w = makeWorld();
  const r = w.run(['setup', '--projects', w.projects, '--root', icloud(w), '--json', '--no-shell', '--no-skill', '--no-mcp']);
  const out = JSON.parse(r.stdout);
  assert.equal(out.warnings.length, 1);
  assert.match(out.warnings[0], /icloud/i);
  assert.equal(r.stderr, '');
});

for (const sh of ['zsh', 'bash']) {
  const pair = () => fixture({ x: ['a', 'work-234-x'], y: ['b', 'work-234-y'] });

  test(`${sh} function: pick list on stderr, choice jumps`, { skip: !shellInstalled(sh) }, () => {
    const { w, wt } = pair();
    const r = runShell(w, sh, `eval "$(grove init ${sh})"; export GROVE_FORCE_TTY=1; grove work-234 <<< 2; pwd`);
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stderr, /work-234-x/);
    assert.ok([wt.x, wt.y].includes(r.stdout.trim()), r.stdout);
  });

  test(`${sh} function: bare grove picks from all and jumps`, { skip: !shellInstalled(sh) }, () => {
    const { w, wt } = pair();
    const r = runShell(w, sh, `eval "$(grove init ${sh})"; export GROVE_FORCE_TTY=1; grove <<< 4; pwd`);
    assert.equal(r.code, 0, r.stderr);
    assert.ok(r.stdout.trim().length > 0 && r.stdout.trim() !== w.base, r.stdout);
    assert.ok(r.stdout.trim().startsWith('/'));
  });

  test(`${sh} function: bare grove without a person lists and stays`, { skip: !shellInstalled(sh) }, () => {
    const { w, wt } = pair();
    const r = runShell(w, sh, `eval "$(grove init ${sh})"; grove </dev/null; echo "rc=$?"; pwd`);
    assert.match(r.stdout, /rc=0/);
    assert.ok(r.stdout.includes(wt.x), 'list shows worktrees');
    assert.ok(r.stdout.trim().endsWith(w.base));
  });

  test(`${sh} function: cancelling keeps the folder and the exit code`, { skip: !shellInstalled(sh) }, () => {
    const { w } = pair();
    const r = runShell(w, sh, `eval "$(grove init ${sh})"; export GROVE_FORCE_TTY=1; grove work-234 <<< ""; echo "rc=$?"; pwd`);
    assert.match(r.stdout, /rc=1/);
    assert.ok(r.stdout.trim().endsWith(w.base), r.stdout);
  });
}
