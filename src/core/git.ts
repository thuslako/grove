import { execFileSync } from 'node:child_process';
import { GroveError } from './errors.js';

export interface Worktree {
  path: string;
  /** Short branch name, or null for a detached HEAD. */
  branch: string | null;
}

/** Ask git for a repo's worktrees (ADR 0001). The first entry is the main checkout. */
export function listWorktrees(repo: string): Worktree[] {
  let out: string;
  try {
    out = execFileSync('git', ['-C', repo, 'worktree', 'list', '--porcelain'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (e) {
    throw new GroveError('git_failed', `git worktree list failed in ${repo}: ${(e as Error).message}`);
  }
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
