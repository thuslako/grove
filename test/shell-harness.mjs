import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const BIN = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'cli.js');

// The sandbox PATH holds only git and node, so find the shell on the real PATH.
const realShell = (sh) => {
  for (const d of (process.env.PATH ?? '').split(':')) if (d && existsSync(join(d, sh))) return join(d, sh);
  return sh;
};

export const shellInstalled = (sh) => spawnSync(sh, ['-c', 'true']).status === 0;

// Run `script` in a real shell where `grove` is the built binary on PATH.
export function runShell(world, sh, script, opts = {}) {
  const bin = join(world.base, 'bin');
  mkdirSync(bin, { recursive: true });
  const shim = join(bin, 'grove');
  writeFileSync(shim, `#!/bin/sh\nexec "${process.execPath}" "${BIN}" "$@"\n`);
  chmodSync(shim, 0o755);
  const r = spawnSync(realShell(sh), ['-c', script], {
    cwd: opts.cwd ?? world.base,
    encoding: 'utf8',
    env: world.env({ GROVE_CONFIG: world.config }),
  });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}
