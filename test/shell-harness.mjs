import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { childEnv } from './env.mjs';

const BIN = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'cli.js');

export const shellInstalled = (sh) => spawnSync(sh, ['-c', 'true']).status === 0;

// Run `script` in a real shell where `grove` is the built binary on PATH.
export function runShell(world, sh, script, opts = {}) {
  const bin = join(world.base, 'bin');
  mkdirSync(bin, { recursive: true });
  const shim = join(bin, 'grove');
  writeFileSync(shim, `#!/bin/sh\nexec "${process.execPath}" "${BIN}" "$@"\n`);
  chmodSync(shim, 0o755);
  const r = spawnSync(sh, ['-c', script], {
    cwd: opts.cwd ?? world.base,
    encoding: 'utf8',
    env: childEnv({ PATH: `${bin}:${process.env.PATH}`, GROVE_CONFIG: world.config }),
  });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}
