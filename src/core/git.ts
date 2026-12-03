// The one place that runs git. Always async, so no caller blocks the event loop (MCP stays responsive).
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { GroveError } from './errors.js';
import { realOrSame } from './repos.js';
import type { Worktree } from './worktree.js';

/** Git's raw entry: a Worktree before grove knows its repo. */
export type GitWorktree = Omit<Worktree, 'repo'>;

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

/** Main checkout of the git repo at `folder`, or undefined outside a repo. */
export async function mainCheckoutOf(folder: string): Promise<string | undefined> {
  try {
    return realOrSame((await listWorktrees(folder))[0].path);
  } catch {
    return undefined;
  }
}

/** One `git worktree list` per existing repo, all in parallel. */
export async function listWorktreesIn(repos: string[]): Promise<{ repo: string; trees: GitWorktree[] }[]> {
  const live = repos.filter((r) => existsSync(r));
  const lists = await Promise.all(live.map((r) => listWorktrees(r)));
  return live.map((repo, i) => ({ repo, trees: lists[i] }));
}
