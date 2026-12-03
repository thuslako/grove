// Remove a worktree. All safety rules live here so every adapter (CLI, MCP) shares them.
import { GroveError } from './errors.js';
import type { Env } from './env.js';
import { findPath } from './search.js';
import type { SearchOptions } from './search.js';
import { isMainCheckout } from './worktree.js';
import type { Worktree } from './worktree.js';
import { git, gitOk, listWorktrees } from './git.js';

export interface RemoveOptions extends SearchOptions {
  /** Remove even with uncommitted or untracked changes. Never removes a main checkout. */
  force?: boolean;
  /** Delete the branch too, but only when it is merged into the default branch. */
  deleteBranch?: boolean;
}

export interface RemoveResult {
  removed: Worktree;
  branchDeleted: boolean;
  /** Why the branch was kept when `deleteBranch` was asked; else null. */
  note: string | null;
}

/** Default branch: `origin/HEAD`, else a local `main` or `master`, else the main checkout's branch. */
async function defaultBranch(repo: string): Promise<string | undefined> {
  try {
    return (await git(repo, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'])).replace(/^origin\//, '');
  } catch {
    /* origin/HEAD not set */
  }
  for (const b of ['main', 'master']) if (await gitOk(repo, ['rev-parse', '--verify', '-q', `refs/heads/${b}`])) return b;
  return (await listWorktrees(repo))[0].branch ?? undefined;
}

export async function removeWorktree(env: Env, query: string | undefined, opts: RemoveOptions = {}): Promise<RemoveResult> {
  if (!query) throw new GroveError('usage', 'grove rm needs a query.');
  const found = await findPath(env, query, { repo: opts.repo });
  const { path, branch, repo } = found;
  if (isMainCheckout(repo, path)) {
    throw new GroveError('main_checkout', `${path} is a main checkout. grove never removes it.`);
  }
  if (!opts.force && (await git(path, ['status', '--porcelain'])) !== '') {
    throw new GroveError('dirty', `${path} has uncommitted or untracked changes. Use --force to remove it.`);
  }
  await git(repo, ['worktree', 'remove', ...(opts.force ? ['--force'] : []), path]);
  const result: RemoveResult = { removed: found, branchDeleted: false, note: null };
  if (!opts.deleteBranch) return result;
  if (!branch) {
    result.note = 'No branch to delete: the worktree was detached.';
    return result;
  }
  const base = await defaultBranch(repo);
  if (!base || branch === base || !(await gitOk(repo, ['merge-base', '--is-ancestor', branch, base]))) {
    result.note = `Branch ${branch} kept: not merged into ${base ?? 'the default branch'}.`;
    return result;
  }
  try {
    await git(repo, ['branch', '-d', branch]);
    result.branchDeleted = true;
  } catch {
    // The worktree is already gone. `-d` checks HEAD, not the default branch, so git may refuse.
    result.note = `Branch ${branch} kept: git does not see it as merged into the checked-out branch of ${repo}.`;
  }
  return result;
}
