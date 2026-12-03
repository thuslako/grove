import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BIN = join(ROOT, 'dist', 'cli.js');
const pkgVersion = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;

const cli = (args) => spawnSync(process.execPath, [BIN, ...args], { encoding: 'utf8' });

test('--version and -v print the package version and exit 0', () => {
  for (const flag of ['--version', '-v']) {
    const r = cli([flag]);
    assert.equal(r.status, 0, flag);
    assert.equal(r.stdout.trim(), pkgVersion);
  }
});

test('--version --json prints a versioned object', () => {
  const r = cli(['--version', '--json']);
  assert.equal(r.status, 0);
  assert.deepEqual(JSON.parse(r.stdout), { version: 1, grove: pkgVersion });
});

test('the npm tarball holds the build and the skill, and no sources', () => {
  // --ignore-scripts: the suite has just built dist/. pack --dry-run makes no network call.
  const out = execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { cwd: ROOT, encoding: 'utf8' });
  const files = JSON.parse(out)[0].files.map((f) => f.path);
  assert.ok(files.includes('dist/cli.js'), 'dist/cli.js');
  assert.ok(files.includes('skills/grove/SKILL.md'), 'skills/grove/SKILL.md');
  for (const f of ['package.json', 'README.md', 'LICENSE']) assert.ok(files.includes(f), f);
  const stray = files.filter((f) => /^(src|test|docs)\//.test(f));
  assert.deepEqual(stray, []);
});
