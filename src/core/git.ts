import { execFile, execFileSync } from 'node:child_process';
import { GroveError } from './errors.js';

export interface Worktree {
  path: string;
  /** Short branch name, or null for a detached HEAD. */
  branch: string | null;
}

const ARGS = (repo: string) => ['-C', repo, 'worktree', 'list', '--porcelain'];

function parse(out: string): Worktree[] {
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

const failed = (repo: string, e: Error) =>
  new GroveError('git_failed', `git worktree list failed in ${repo}: ${e.message}`);

/** Ask git for a repo's worktrees (ADR 0001). The first entry is the main checkout. */
export function listWorktrees(repo: string): Worktree[] {
  try {
    return parse(execFileSync('git', ARGS(repo), { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
  } catch (e) {
    throw failed(repo, e as Error);
  }
}

/** Same as `listWorktrees`, without blocking: callers can run many in parallel. */
export function listWorktreesAsync(repo: string): Promise<Worktree[]> {
  return new Promise((ok, fail) => {
    execFile('git', ARGS(repo), { encoding: 'utf8' }, (e, out) => {
      if (e) return fail(failed(repo, e));
      ok(parse(out));
    });
  });
}
