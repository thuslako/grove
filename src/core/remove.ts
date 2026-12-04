// Remove worktrees. All safety rules live here so every adapter (CLI, MCP) shares them.
import { loadConfig } from './config.js';
import { GroveError, toGroveError } from './errors.js';
import type { ErrorCode } from './errors.js';
import type { Env } from './env.js';
import { findPath } from './search.js';
import type { SearchOptions } from './search.js';
import { isMainCheckout } from './worktree.js';
import type { Worktree } from './worktree.js';
import { git, gitOk, listWorktrees, mainCheckoutOf } from './git.js';
import { addRepo } from './scan.js';

export interface RemoveOptions extends SearchOptions {
  /** Remove even with uncommitted or untracked changes. Never removes a main checkout. */
  force?: boolean;
  /** Delete the branch too, but only when it is merged into the default branch. */
  deleteBranch?: boolean;
  /** Run every check and report what would be removed, but remove nothing. */
  dryRun?: boolean;
}

export interface RemoveResult {
  removed: Worktree;
  branchDeleted: boolean;
  /** Why the branch was kept when `deleteBranch` was asked; else null. */
  note: string | null;
}

/** Default branch: `origin/HEAD`, else a local `main` or `master`. Otherwise unknown (undefined): nothing counts as merged. */
async function defaultBranch(repo: string): Promise<string | undefined> {
  try {
    return (await git(repo, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'])).replace(/^origin\//, '');
  } catch {
    /* origin/HEAD not set */
  }
  for (const b of ['main', 'master']) if (await gitOk(repo, ['rev-parse', '--verify', '-q', `refs/heads/${b}`])) return b;
  return undefined;
}

const firstLine = (e: unknown) => (e instanceof Error ? e.message : String(e)).split('\n')[0].trim();

/**
 * What the branch reflog says: `fresh` when it holds only the creation entry (plus `reset` moves, which add no
 * commit), `commits` when it records anything else (a commit, a merge, a fast-forward), `none` when there is no reflog.
 */
async function reflogState(repo: string, branch: string): Promise<'fresh' | 'commits' | 'none'> {
  try {
    const entries = (await git(repo, ['reflog', 'show', '--format=%gs', `refs/heads/${branch}`])).split('\n').filter(Boolean);
    if (entries.length === 0) return 'none';
    return entries.every((e) => e.startsWith('branch: Created') || e.startsWith('reset:')) ? 'fresh' : 'commits';
  } catch {
    return 'none';
  }
}

/**
 * "Merged" means the branch tip is an ancestor of the default branch `base`: the local one, or its
 * last-fetched `origin/` twin (the local one may be behind). HEAD of the main checkout plays no part.
 * `fresh` is true for a branch with no commits of its own. With a reflog, the reflog decides: only the creation
 * entry means fresh, recorded commits mean not fresh, even when the tip equals the default tip (fast-forwarded).
 * Without a reflog, a tip equal to the local default branch's tip is fresh.
 */
async function mergedState(repo: string, branch: string, base: string | undefined): Promise<{ merged: boolean; fresh: boolean }> {
  const no = { merged: false, fresh: false };
  if (!base || branch === base) return no;
  const tip = async (ref: string) => (await gitOk(repo, ['rev-parse', '--verify', '-q', ref])) ? git(repo, ['rev-parse', ref]) : undefined;
  const branchTip = await tip(`refs/heads/${branch}`);
  if (!branchTip) return no;
  const log = await reflogState(repo, branch);
  const fresh = log === 'none' ? branchTip === (await tip(`refs/heads/${base}`)) : log === 'fresh';
  for (const ref of [`refs/heads/${base}`, `refs/remotes/origin/${base}`]) {
    if (!(await tip(ref))) continue;
    if (await gitOk(repo, ['merge-base', '--is-ancestor', branchTip, ref])) return { merged: true, fresh };
  }
  return no;
}

async function removeFound(found: Worktree, opts: RemoveOptions): Promise<RemoveResult> {
  const { path, branch, repo } = found;
  if (isMainCheckout(repo, path)) {
    throw new GroveError('main_checkout', `${path} is a main checkout. grove never removes it.`);
  }
  if (!opts.force && (await git(path, ['status', '--porcelain'])) !== '') {
    throw new GroveError('dirty', `${path} has uncommitted or untracked changes. Use --force to remove it.`);
  }
  const result: RemoveResult = { removed: found, branchDeleted: false, note: null };
  if (opts.dryRun) return result;
  await git(repo, ['worktree', 'remove', ...(opts.force ? ['--force'] : []), path]);
  if (!opts.deleteBranch) return result;
  if (!branch) {
    result.note = 'No branch to delete: the worktree was detached.';
    return result;
  }
  const base = await defaultBranch(repo);
  if (!(await mergedState(repo, branch, base)).merged) {
    result.note = `Branch ${branch} kept: not merged into ${base ?? 'the default branch'}.`;
    return result;
  }
  // `-d` would compare with HEAD; the check above already proved the tip is in the default branch.
  try {
    await git(repo, ['branch', '-D', branch]);
    result.branchDeleted = true;
  } catch (e) {
    result.note = `Branch ${branch} kept: ${firstLine(e)}`;
  }
  return result;
}

export async function removeWorktree(env: Env, query: string | undefined, opts: RemoveOptions = {}): Promise<RemoveResult> {
  if (!query) throw new GroveError('usage', 'grove rm needs a query.');
  return removeFound(await findPath(env, query, { repo: opts.repo }), opts);
}

/** A worktree found for a query, ready to remove. */
interface Resolved {
  query: string;
  found: Worktree;
}

export interface RemovedItem extends Worktree {
  /** The query that found it (a worktree path for `--merged`). */
  query: string;
  branchDeleted: boolean;
  note: string | null;
}

export interface FailedItem {
  query: string;
  code: ErrorCode;
  message: string;
  /** Set for `many_matches`. */
  matches?: Worktree[];
}

/** The result of removing many worktrees. */
export interface RemoveManyResult {
  /** True when nothing was removed because a query did not resolve to exactly one worktree. */
  aborted: boolean;
  /** True when nothing was removed on purpose: `removed` lists what would go. */
  dryRun: boolean;
  removed: RemovedItem[];
  failed: FailedItem[];
}

const failure = (query: string, e: unknown): FailedItem => {
  const err = toGroveError(e);
  const matches = err.data?.matches as Worktree[] | undefined;
  return { query, code: err.code, message: err.message, ...(matches && { matches }) };
};

const item = (query: string, r: RemoveResult): RemovedItem => ({ query, ...r.removed, branchDeleted: r.branchDeleted, note: r.note });

/** Remove each worktree in `rows`. A refusal (dirty, main checkout) is reported and does not stop the others. */
async function removeAll(rows: Resolved[], opts: RemoveOptions): Promise<RemoveManyResult> {
  const result: RemoveManyResult = { aborted: false, dryRun: Boolean(opts.dryRun), removed: [], failed: [] };
  for (const { query, found } of rows) {
    try {
      result.removed.push(item(query, await removeFound(found, opts)));
    } catch (e) {
      result.failed.push(failure(query, e));
    }
  }
  return result;
}

/**
 * Remove the worktree each query finds. Every query is resolved first; if any is `no_match` or
 * `many_matches`, nothing is removed and every such problem is reported (`aborted`).
 */
export async function removeMany(env: Env, queries: string[], opts: RemoveOptions = {}): Promise<RemoveManyResult> {
  if (!queries.length) throw new GroveError('usage', 'grove rm needs a query.');
  const rows: Resolved[] = [];
  const failed: FailedItem[] = [];
  for (const query of queries) {
    try {
      const found = await findPath(env, query, { repo: opts.repo });
      if (!rows.some((r) => r.found.path === found.path)) rows.push({ query, found });
    } catch (e) {
      failed.push(failure(query, e));
    }
  }
  if (failed.length) return { aborted: true, dryRun: Boolean(opts.dryRun), removed: [], failed };
  return removeAll(rows, opts);
}

export interface RemoveMergedOptions extends RemoveOptions {
  /** Really remove. Without it (or with `dryRun`) `removeMerged` only lists. */
  yes?: boolean;
}

/** Repos in scope: `--repo`; else the current repo; outside a repo, every known repo. */
async function reposInScope(env: Env, repo?: string): Promise<string[]> {
  const cfg = loadConfig(env.configPath);
  if (repo) return [await addRepo(env, cfg, repo)];
  const here = await mainCheckoutOf(env.cwd);
  return here ? [here] : cfg.repos;
}

/**
 * Remove every linked worktree whose branch is merged into its repo's default branch and whose
 * working tree is clean. Never a main checkout, a detached worktree or the default branch itself.
 * Skips a fresh branch (it never got a commit of its own; see `mergedState`) and dirty worktrees: skipped, not failed.
 * Removes only with `yes`; otherwise (or with `dryRun`) it lists what would go.
 */
export async function removeMerged(env: Env, opts: RemoveMergedOptions = {}): Promise<RemoveManyResult> {
  const rows: Resolved[] = [];
  for (const repo of await reposInScope(env, opts.repo)) {
    const base = await defaultBranch(repo);
    for (const w of (await listWorktrees(repo)).slice(1)) {
      if (!w.branch || isMainCheckout(repo, w.path)) continue;
      const state = await mergedState(repo, w.branch, base);
      if (!state.merged || state.fresh) continue;
      if ((await git(w.path, ['status', '--porcelain'])) !== '') continue;
      rows.push({ query: w.path, found: { path: w.path, branch: w.branch, repo } });
    }
  }
  return removeAll(rows, { ...opts, force: false, dryRun: Boolean(opts.dryRun) || !opts.yes });
}
