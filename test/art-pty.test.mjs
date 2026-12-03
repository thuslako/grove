import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { closeSync, existsSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeWorld } from './harness.mjs';
import { childEnv } from './env.mjs';

// A real pty from the macOS `script` tool (a system tool, not a dependency).
// Skipped where it is missing or has other flags.
const BIN = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'cli.js');
const hasScript = process.platform === 'darwin' && existsSync('/usr/bin/script');
const strip = (s) => s.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');

// Run `grove setup` on a pty with `keys` waiting on stdin from the start. `script` wants real
// files on its stdio (a socket fails), so stdin and the output are files. It sends an
// end-of-file character when stdin ends; that counts as a key too.
function setupInPty(w, keys) {
  const env = childEnv({ GROVE_CONFIG: w.config, CI: '', GROVE_NO_ART: '', GROVE_FORCE_TTY: '', NO_COLOR: '1' });
  const args = ['-q', '/dev/null', process.execPath, BIN, 'setup', '--projects', w.projects, '--root', w.root];
  const keyFile = join(w.base, 'keys');
  const outFile = join(w.base, 'out');
  writeFileSync(keyFile, keys);
  const inFd = openSync(keyFile, 'r');
  const outFd = openSync(outFile, 'w');
  try {
    const r = spawnSync('/usr/bin/script', args, { stdio: [inFd, outFd, outFd], env, timeout: 15000 });
    return { code: r.status, out: readFileSync(outFile, 'utf8') };
  } finally {
    closeSync(inFd);
    closeSync(outFd);
  }
}
const redraws = (out) => (out.match(/\x1b\[6A/g) ?? []).length;

(hasScript ? test : test.skip)('pty: any key skips to the final frame', () => {
  const r = setupInPty(makeWorld(), 'q');
  assert.equal(r.code, 0, r.out);
  assert.equal(redraws(r.out), 1, 'one redraw: first frame, then the final frame');
  assert.ok(strip(r.out).includes('~~~~|~~~~  grove'), 'final frame shown');
});
