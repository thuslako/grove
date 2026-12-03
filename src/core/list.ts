import { loadConfig } from './config.js';
import type { Env } from './env.js';
import { listWorktreesIn } from './git.js';
import { addRepo } from './scan.js';
import { findAll } from './search.js';
import type { SearchOptions } from './search.js';
import type { Worktree } from './worktree.js';

/** All worktrees (no query) or all matches in rank order (query). Never jumps. */
export async function listAll(env: Env, query: string | undefined, opts: SearchOptions = {}): Promise<Worktree[]> {
  if (query) return findAll(env, query, opts);
  const cfg = loadConfig(env.configPath);
  const repos = opts.repo ? [await addRepo(env, cfg, opts.repo)] : cfg.repos;
  const lists = await listWorktreesIn(repos);
  return lists.flatMap(({ repo, trees }) => trees.map((w) => ({ path: w.path, branch: w.branch, repo })));
}
