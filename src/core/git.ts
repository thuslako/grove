// The one place that runs git. Always async, so no caller blocks the event loop (MCP stays responsive).
import { execFile } from 'node:child_process';
import { GroveError } from './errors.js';

export interface GitWorktree {
  path: string;
  /** Short branch name, or null for a detached HEAD. */
  branch: string | null;
}

/** Run git in `cwd`; resolves to trimmed stdout. A failure is a `git_failed` GroveError with git's own text. */
export function git(cwd: string, args: string[]): Promise<string> {
  return new Promise((ok, fail) => {
    execFile('git', ['-C', cwd, ...args], { encoding: 'utf8' }, (e, out, err) => {
      if (!e) return ok(out.trim());
      fail(new GroveError('git_failed', `git ${args.join(' ')} failed in ${cwd}: ${(err || e.message).trim()}`));
    });
  });
}

/** True when git exits 0. */
export async function gitOk(cwd: string, args: string[]): Promise<boolean> {
  try {
    await git(cwd, args);
    return true;
  } catch {
    return false;
  }
}

function parse(out: string): GitWorktree[] {
  return out
    .split('\n\n')
    .filter((block) => block.trim())
    .map((block) => {
      const lines = block.split('\n');
      const path = lines.find((l) => l.startsWith('worktree '))!.slice('worktree '.length);
      const ref = lines.find((l) => l.startsWith('branch '))?.slice('branch '.length) ?? null;
      return { path, branch: ref ? ref.replace(/^refs\/heads\//, '') : null };
    });
}

/** Ask git for a repo's worktrees (ADR 0001). The first entry is the main checkout. Callers can run many in parallel. */
export async function listWorktrees(repo: string): Promise<GitWorktree[]> {
  return parse(await git(repo, ['worktree', 'list', '--porcelain']));
}
