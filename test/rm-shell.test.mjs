import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fixture } from './harness.mjs';
import { runShell, shellInstalled } from './shell-harness.mjs';

const specs = { one: ['a', 'feat-one'] };

for (const sh of ['zsh', 'bash']) {
  const t = shellInstalled(sh) ? test : test.skip;
  const init = `eval "$(grove init ${sh})"`;

  t(`${sh}: rm from inside the removed worktree moves the shell to the main checkout`, () => {
    const { w, a, wt } = fixture(specs);
    const r = runShell(w, sh, `${init}; grove rm feat-one; echo "code=$?"; pwd`, { cwd: wt.one });
    assert.match(r.stdout, new RegExp(`code=0\\n${a}\\n$`));
    assert.ok(!existsSync(wt.one));
  });

  t(`${sh}: rm from a subfolder of the removed worktree also moves to the main checkout`, () => {
    const { w, a, wt } = fixture(specs);
    const sub = join(wt.one, 'sub');
    mkdirSync(sub, { recursive: true });
    const r = runShell(w, sh, `${init}; grove rm feat-one --force; pwd`, { cwd: sub });
    assert.ok(r.stdout.endsWith(`${a}\n`), r.stdout + r.stderr);
  });

  t(`${sh}: rm of another worktree leaves the shell where it is`, () => {
    const { w } = fixture(specs);
    const r = runShell(w, sh, `${init}; grove rm feat-one; pwd`);
    assert.equal(r.stdout.split('\n').at(-2), w.base);
  });

  t(`${sh}: a refused rm leaves the shell inside the worktree`, () => {
    const { w, wt } = fixture(specs);
    writeFileSync(join(wt.one, 'new.txt'), 'x');
    const r = runShell(w, sh, `${init}; grove rm feat-one; echo "code=$?"; pwd`, { cwd: wt.one });
    assert.equal(r.stdout, `code=1\n${wt.one}\n`);
  });
}
