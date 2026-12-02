// Remove a worktree. All safety rules live here so every adapter (CLI, MCP) shares them.
import { execFileSync } from 'node:child_process';
import { GroveError } from './errors.js';
import { findPath, FoundWorktree } from './grove.js';
import type { Env, SearchOptions } from './grove.js';
import { listWorktrees } from './git.js';

export interface RemoveOptions extends SearchOptions {
  /** Remove even with uncommitted or untracked changes. Never removes a main checkout. */
  force?: boolean;
  /** Delete the branch too, but only when it is merged into the default branch. */
  deleteBranch?: boolean;
}

export interface RemoveResult {
  removed: FoundWorktree;
  branchDeleted: boolean;
  /** Why the branch was kept when `deleteBranch` was asked; else null. */
  note: string | null;
}

function git(cwd: string, args: string[]): string {
  return execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function ok(cwd: string, args: string[]): boolean {
  try {
    git(cwd, args);
    return true;
  } catch {
    return false;
  }
}

/** Default branch: `origin/HEAD`, else a local `main` or `master`, else the main checkout's branch. */
function defaultBranch(repo: string): string | undefined {
  try {
    return git(repo, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']).replace(/^origin\//, '');
  } catch {
    /* origin/HEAD not set */
  }
  for (const b of ['main', 'master']) if (ok(repo, ['rev-parse', '--verify', '-q', `refs/heads/${b}`])) return b;
  return listWorktrees(repo)[0].branch ?? undefined;
}

export async function removeWorktree(env: Env, query: string | undefined, opts: RemoveOptions = {}): Promise<RemoveResult> {
  if (!query) throw new GroveError('usage', 'grove rm needs a query.');
  const found = await findPath(env, query, { repo: opts.repo });
  const { path, branch, repo } = found;
  if (listWorktrees(repo)[0].path === path) {
    throw new GroveError('main_checkout', `${path} is a main checkout. grove never removes it.`);
  }
  if (!opts.force && git(path, ['status', '--porcelain']) !== '') {
    throw new GroveError('dirty', `${path} has uncommitted or untracked changes. Use --force to remove it.`);
  }
  try {
    git(repo, ['worktree', 'remove', ...(opts.force ? ['--force'] : []), path]);
  } catch (e) {
    throw new GroveError('git_failed', `git worktree remove failed: ${(e as Error).message}`);
  }
  const result: RemoveResult = { removed: found, branchDeleted: false, note: null };
  if (!opts.deleteBranch) return result;
  if (!branch) {
    result.note = 'No branch to delete: the worktree was detached.';
    return result;
  }
  const base = defaultBranch(repo);
  if (!base || branch === base || !ok(repo, ['merge-base', '--is-ancestor', branch, base])) {
    result.note = `Branch ${branch} kept: not merged into ${base ?? 'the default branch'}.`;
    return result;
  }
  git(repo, ['branch', '-d', branch]);
  result.branchDeleted = true;
  return result;
}
