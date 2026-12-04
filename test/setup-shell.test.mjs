import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeWorld } from './harness.mjs';

const LINE = 'eval "$(grove init zsh)"';
const TTY = { GROVE_FORCE_TTY: '1' };
const flags = (w) => ['setup', '--projects', w.projects, '--root', w.root, '--no-skill', '--no-mcp'];
const rc = (w, name) => join(w.home, name);
const read = (w, name) => readFileSync(rc(w, name), 'utf8');
const count = (text, re) => (text.match(re) ?? []).length;
const shellEntry = (r) => JSON.parse(r.stdout).integrations.find((i) => i.name === 'shell');

test('--yes adds the init line to ~/.zshrc, creating it, and reports it in --json', () => {
  const w = makeWorld();
  const r = w.run([...flags(w), '--yes', '--json']);
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(shellEntry(r), { name: 'shell', status: 'added', target: rc(w, '.zshrc') });
  assert.ok(read(w, '.zshrc').includes(LINE));
});

test('a rerun leaves the rc file alone and reports present', () => {
  const w = makeWorld();
  w.run([...flags(w), '--yes']);
  const before = read(w, '.zshrc');
  const r = w.run([...flags(w), '--yes', '--json']);
  assert.equal(shellEntry(r).status, 'present');
  assert.equal(read(w, '.zshrc'), before);
});

test('the line is never added twice, in any form the user wrote it', () => {
  for (const form of [
    'eval "$(grove init zsh)"', 'eval $(grove init zsh)', 'source <(grove init zsh)',
    '  eval "$(gv init zsh)"  # jump', 'eval "$(grove init bash)"', 'eval "$(/opt/x/bin/grove init zsh)"',
  ]) {
    const w = makeWorld();
    writeFileSync(rc(w, '.zshrc'), `export A=1\n${form}\n`);
    const r = w.run([...flags(w), '--yes', '--json']);
    assert.equal(shellEntry(r).status, 'present', form);
    assert.equal(read(w, '.zshrc'), `export A=1\n${form}\n`, form);
  }
});

test('a commented-out init line does not count', () => {
  const w = makeWorld();
  writeFileSync(rc(w, '.zshrc'), `# ${LINE}\n`);
  const r = w.run([...flags(w), '--yes', '--json']);
  assert.equal(shellEntry(r).status, 'added');
  assert.equal(count(read(w, '.zshrc'), /^eval/gm), 1);
});

test('the rc file keeps its content and the line starts on its own line', () => {
  const w = makeWorld();
  writeFileSync(rc(w, '.zshrc'), 'export A=1');
  w.run([...flags(w), '--yes']);
  const text = read(w, '.zshrc');
  assert.ok(text.startsWith('export A=1\n'));
  assert.ok(text.split('\n').includes(LINE));
});

test('SHELL=bash writes ~/.bashrc with the bash line', () => {
  const w = makeWorld();
  const r = w.run([...flags(w), '--yes', '--json'], { env: { SHELL: '/usr/bin/bash' } });
  assert.equal(shellEntry(r).target, rc(w, '.bashrc'));
  assert.ok(read(w, '.bashrc').includes('eval "$(grove init bash)"'));
  assert.equal(existsSync(rc(w, '.zshrc')), false);
});

test('--shell overrides $SHELL', () => {
  const w = makeWorld();
  const r = w.run([...flags(w), '--yes', '--shell', 'bash', '--json'], { env: { SHELL: '/bin/zsh' } });
  assert.equal(shellEntry(r).target, rc(w, '.bashrc'));
});

test('--shell with another value is a usage error and changes nothing', () => {
  const w = makeWorld();
  const r = w.run([...flags(w), '--yes', '--shell', 'fish', '--json']);
  assert.equal(r.code, 1);
  assert.equal(JSON.parse(r.stdout).code, 'usage');
  assert.equal(w.configExists(), false);
});

test('an unsupported login shell is skipped with a reason that names --shell', () => {
  const w = makeWorld();
  const r = w.run([...flags(w), '--yes', '--json'], { env: { SHELL: '/usr/bin/fish' } });
  assert.equal(r.code, 0, r.stderr);
  const e = shellEntry(r);
  assert.equal(e.status, 'skipped');
  assert.match(e.reason, /--shell/);
});

test('--no-shell skips the shell and touches no rc file', () => {
  const w = makeWorld();
  const r = w.run([...flags(w), '--yes', '--no-shell', '--json']);
  assert.equal(shellEntry(r).status, 'skipped');
  assert.equal(existsSync(rc(w, '.zshrc')), false);
});

test('no TTY and no --yes: saves the config, skips the shell with "needs --yes", exits 0', () => {
  const w = makeWorld();
  const r = w.run([...flags(w), '--json']);
  assert.equal(r.code, 0, r.stderr);
  assert.equal(shellEntry(r).status, 'skipped');
  assert.equal(shellEntry(r).reason, 'needs --yes');
  assert.equal(existsSync(rc(w, '.zshrc')), false);
  assert.equal(w.configExists(), true);
});

test('no TTY and no --yes: stderr hints at --yes in text mode', () => {
  const w = makeWorld();
  const r = w.run(flags(w));
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stderr, /--yes/);
});

test('ZDOTDIR set: zsh writes $ZDOTDIR/.zshrc and not ~/.zshrc', () => {
  const w = makeWorld();
  const z = join(w.base, 'zdot');
  mkdirSync(z);
  const r = w.run([...flags(w), '--yes', '--json'], { env: { ZDOTDIR: z } });
  assert.equal(shellEntry(r).target, join(z, '.zshrc'));
  assert.ok(readFileSync(join(z, '.zshrc'), 'utf8').includes(LINE));
  assert.equal(existsSync(rc(w, '.zshrc')), false);
});

test('ZDOTDIR set: the duplicate check reads $ZDOTDIR/.zshrc, and a ~/.zshrc line does not count', () => {
  const w = makeWorld();
  const z = join(w.base, 'zdot');
  mkdirSync(z);
  writeFileSync(join(z, '.zshrc'), LINE + '\n');
  assert.equal(shellEntry(w.run([...flags(w), '--yes', '--json'], { env: { ZDOTDIR: z } })).status, 'present');
  const w2 = makeWorld();
  mkdirSync(join(w2.base, 'zdot'));
  writeFileSync(rc(w2, '.zshrc'), LINE + '\n');
  assert.equal(shellEntry(w2.run([...flags(w2), '--yes', '--json'], { env: { ZDOTDIR: join(w2.base, 'zdot') } })).status, 'added');
});

test('ZDOTDIR does not affect bash', () => {
  const w = makeWorld();
  const r = w.run([...flags(w), '--yes', '--shell', 'bash', '--json'], { env: { ZDOTDIR: join(w.base, 'zdot') } });
  assert.equal(shellEntry(r).target, rc(w, '.bashrc'));
});

test('no TTY and no --yes reports present when the line is already there', () => {
  const w = makeWorld();
  writeFileSync(rc(w, '.zshrc'), LINE + '\n');
  assert.equal(shellEntry(w.run([...flags(w), '--json'])).status, 'present');
});

test('on a terminal grove asks first; yes adds the line', () => {
  const w = makeWorld();
  const r = w.run(flags(w), { env: TTY, input: 'y\n' });
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stderr, /~\/\.zshrc|\.zshrc/);
  assert.ok(read(w, '.zshrc').includes(LINE));
});

test('on a terminal, no leaves the rc file alone but still saves the config', () => {
  const w = makeWorld();
  const r = w.run(flags(w), { env: TTY, input: 'n\n' });
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /shell: skipped/);
  assert.equal(existsSync(rc(w, '.zshrc')), false);
  assert.equal(w.configExists(), true);
});

test('on a terminal, no answer at all counts as no', () => {
  const w = makeWorld();
  const r = w.run(flags(w), { env: TTY, input: '' });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(existsSync(rc(w, '.zshrc')), false);
});

test('text output tells the user what happened and what to do next', () => {
  const w = makeWorld();
  const added = w.run([...flags(w), '--yes']);
  assert.match(added.stdout, /shell.*added.*\.zshrc/i);
  const w2 = makeWorld();
  const skipped = w2.run([...flags(w2), '--no-shell']);
  assert.match(skipped.stdout, /eval "\$\(grove init zsh\)"/);
});

test('an rc file grove cannot write is a failed integration and exit 1, config kept', () => {
  const w = makeWorld();
  mkdirSync(rc(w, '.zshrc'));
  const r = w.run([...flags(w), '--yes', '--json']);
  assert.equal(r.code, 1);
  const e = shellEntry(r);
  assert.equal(e.status, 'failed');
  assert.equal(typeof e.reason, 'string');
  assert.equal(w.configExists(), true);
});

test('macOS: bash warns when ~/.bash_profile does not source ~/.bashrc', () => {
  const w = makeWorld();
  writeFileSync(rc(w, '.bash_profile'), 'export A=1\n');
  const r = w.run([...flags(w), '--yes', '--shell', 'bash', '--json'], { env: { GROVE_OS: 'darwin' } });
  assert.equal(r.code, 0, r.stderr);
  assert.ok(JSON.parse(r.stdout).warnings.some((x) => /bash_profile/.test(x) && /bashrc/.test(x)));
});

test('macOS: the warning also fires when ~/.bash_profile is missing', () => {
  const w = makeWorld();
  const r = w.run([...flags(w), '--yes', '--shell', 'bash', '--json'], { env: { GROVE_OS: 'darwin' } });
  assert.ok(JSON.parse(r.stdout).warnings.some((x) => /bash_profile/.test(x)));
});

test('macOS: no warning when ~/.bash_profile sources ~/.bashrc', () => {
  const w = makeWorld();
  writeFileSync(rc(w, '.bash_profile'), '[ -f ~/.bashrc ] && . ~/.bashrc\n');
  const r = w.run([...flags(w), '--yes', '--shell', 'bash', '--json'], { env: { GROVE_OS: 'darwin' } });
  assert.deepEqual(JSON.parse(r.stdout).warnings, []);
});

test('no bash_profile warning on Linux or for zsh', () => {
  const w = makeWorld();
  const linux = w.run([...flags(w), '--yes', '--shell', 'bash', '--json'], { env: { GROVE_OS: 'linux' } });
  assert.deepEqual(JSON.parse(linux.stdout).warnings, []);
  const zsh = w.run([...flags(w), '--yes', '--json'], { env: { GROVE_OS: 'darwin' } });
  assert.deepEqual(JSON.parse(zsh.stdout).warnings, []);
});

test('a rerun without --projects and --root reuses the saved config', () => {
  const w = makeWorld();
  const a = w.makeRepo('alpha');
  w.setup();
  const b = w.makeRepo('beta');
  const r = w.run(['setup', '--yes', '--no-skill', '--no-mcp', '--json']);
  assert.equal(r.code, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.projectsFolder, w.projects);
  assert.equal(out.groveRoot, w.root);
  assert.deepEqual([...out.repos].sort(), [a, b].sort());
});

test('a rerun with --projects given does not reuse the saved root', () => {
  const w = makeWorld();
  w.setup();
  const r = w.run(['setup', '--projects', w.projects, '--no-shell', '--no-skill', '--no-mcp']);
  assert.equal(r.code, 1);
  assert.match(r.stderr, /--root/);
});

test('with no saved config and no flags, setup still asks for both', () => {
  const w = makeWorld();
  const r = w.run(['setup', '--yes', '--no-skill', '--no-mcp']);
  assert.equal(r.code, 1);
  assert.match(r.stderr, /--projects/);
});

test('on a terminal, a rerun with no flags asks only about integrations', () => {
  const w = makeWorld();
  w.setup();
  const r = w.run(['setup', '--no-skill', '--no-mcp'], { env: TTY, input: 'y\n' });
  assert.equal(r.code, 0, r.stderr);
  assert.doesNotMatch(r.stderr, /projects folder/i);
  assert.ok(read(w, '.zshrc').includes(LINE));
});
