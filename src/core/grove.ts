import { basename, dirname, resolve } from 'node:path';
import { Config, loadConfig, saveConfig } from './config.js';
import { GroveError } from './errors.js';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { listWorktrees, listWorktreesAsync, Worktree } from './git.js';
import { rankWorktree } from './match.js';
import { findRepos, realFolder } from './repos.js';

export interface Env {
  configPath: string;
  /** The caller's folder, used to find the current repo. */
  cwd: string;
}

export interface SetupInput {
  projects?: string;
  root?: string;
}

export interface SetupResult {
  configPath: string;
  projectsFolder: string;
  groveRoot: string;
  repos: string[];
  warnings: string[];
}

/** Folders that iCloud Drive syncs. Git worktrees do not belong there. */
function icloudWarnings(groveRoot: string): string[] {
  if (!/\/Library\/Mobile Documents\/|\/com~apple~CloudDocs(\/|$)/.test(groveRoot + '/')) return [];
  return [`The grove root ${groveRoot} is in an iCloud-synced folder. Syncing worktrees can corrupt them; pick a folder iCloud does not sync.`];
}

export function setup(env: Env, input: SetupInput): SetupResult {
  if (!input.projects || !input.root) {
    throw new GroveError(
      'usage',
      'grove setup needs --projects <dir> and --root <dir> when there is no terminal to ask in.',
    );
  }
  const projectsFolder = realFolder(input.projects);
  const groveRoot = resolve(input.root);
  const repos = findRepos(projectsFolder);
  const cfg: Config = { version: 1, projectsFolder, groveRoot, repos };
  saveConfig(env.configPath, cfg);
  return { configPath: env.configPath, projectsFolder, groveRoot, repos, warnings: icloudWarnings(groveRoot) };
}

export interface ScanResult {
  repos: string[];
}

/** Rescan the projects folder. Repos added by path (outside it) are kept. */
export function scan(env: Env): ScanResult {
  const cfg = loadConfig(env.configPath);
  const added = cfg.repos.filter((r) => dirname(r) !== cfg.projectsFolder);
  const repos = [...findRepos(cfg.projectsFolder), ...added];
  saveConfig(env.configPath, { ...cfg, repos });
  return { repos };
}

export interface FoundWorktree {
  path: string;
  /** Null for a detached HEAD. */
  branch: string | null;
  /** Main checkout path of the repo. */
  repo: string;
}

export interface SearchOptions {
  /** Limit to this repo (a path). It is added to the known repos. */
  repo?: string;
}

interface Hit extends FoundWorktree {
  rank: number;
}

function realOrSame(p: string): string {
  try {
    return realpathSync(p);
  } catch {
    return p;
  }
}

/** Main checkout of the git repo at `folder`, or undefined outside a repo. */
export function mainCheckoutOf(folder: string): string | undefined {
  try {
    return realOrSame(listWorktrees(folder)[0].path);
  } catch {
    return undefined;
  }
}

/** `--repo`: resolve to a main checkout and add it to the known repos. */
export function addRepo(env: Env, cfg: Config, path: string): string {
  const main = mainCheckoutOf(realFolder(resolve(env.cwd, path)));
  if (!main) throw new GroveError('git_failed', `Not a git repo: ${path}`);
  if (!cfg.repos.includes(main)) {
    cfg.repos = [...cfg.repos, main];
    saveConfig(env.configPath, cfg);
  }
  return main;
}

/** User config wins over the repo's `.grove.json`. */
function ticketPrefix(cfg: Config, repo: string): string | undefined {
  const fromUser = cfg.overrides?.[repo]?.ticketPrefix;
  if (fromUser) return fromUser;
  try {
    const file = JSON.parse(readFileSync(resolve(repo, '.grove.json'), 'utf8'));
    return typeof file.ticketPrefix === 'string' && file.ticketPrefix ? file.ticketPrefix : undefined;
  } catch {
    return undefined;
  }
}

function rankHits(cfg: Config, repo: string, trees: Worktree[], query: string): Hit[] {
  const prefix = ticketPrefix(cfg, repo);
  const q = prefix && /^\d+$/.test(query) ? `${prefix}-${query}` : query;
  const hits: Hit[] = [];
  for (const w of trees) {
    const names = w.branch ? [w.branch, basename(w.path)] : [basename(w.path)];
    const rank = rankWorktree(names, q);
    if (rank !== null) hits.push({ path: w.path, branch: w.branch, repo, rank });
  }
  return hits;
}

/** One `git worktree list` per repo, all in parallel. */
async function matchesIn(cfg: Config, repos: string[], query: string): Promise<Hit[]> {
  const live = repos.filter((r) => existsSync(r));
  const lists = await Promise.all(live.map((r) => listWorktreesAsync(r)));
  return live.flatMap((r, i) => rankHits(cfg, r, lists[i], query)).sort((a, b) => a.rank - b.rank);
}

/** Search order: `--repo` only; else the current repo, then all known repos; outside a repo, all. */
async function search(env: Env, cfg: Config, query: string, only?: string): Promise<Hit[]> {
  if (only) return matchesIn(cfg, [only], query);
  // One git call for the current repo: its list also names the main checkout.
  let trees: Worktree[] | undefined;
  try {
    trees = await listWorktreesAsync(env.cwd);
  } catch {
    /* outside a repo */
  }
  const current = trees && realOrSame(trees[0].path);
  if (trees && current && cfg.repos.includes(current)) {
    const here = rankHits(cfg, current, trees, query).sort((a, b) => a.rank - b.rank);
    if (here.length) return here;
  }
  return matchesIn(cfg, cfg.repos, query);
}

/** Matches in rank order. No match: one rescan, then a `no_match` error. */
async function findMatches(env: Env, query: string, opts: SearchOptions): Promise<Hit[]> {
  let cfg = loadConfig(env.configPath);
  const only = opts.repo ? addRepo(env, cfg, opts.repo) : undefined;
  let hits = await search(env, cfg, query, only);
  if (!hits.length) {
    scan(env);
    cfg = loadConfig(env.configPath);
    hits = await search(env, cfg, query, only);
  }
  if (!hits.length) throw new GroveError('no_match', `No worktree matches "${query}".`);
  return hits;
}

const plain = ({ path, branch, repo }: Hit): FoundWorktree => ({ path, branch, repo });

/** The one best match for `query`. A tie on the best rank is `many_matches`. */
export async function findPath(env: Env, query: string | undefined, opts: SearchOptions = {}): Promise<FoundWorktree> {
  if (!query) throw new GroveError('usage', 'grove path needs a query.');
  const hits = await findMatches(env, query, opts);
  const best = hits.filter((h) => h.rank === hits[0].rank).map(plain);
  if (best.length > 1) {
    throw new GroveError('many_matches', `${best.length} worktrees match "${query}".`, { matches: best });
  }
  return best[0];
}

/** All worktrees (no query) or all matches in rank order (query). Never jumps. */
export async function listAll(env: Env, query: string | undefined, opts: SearchOptions = {}): Promise<FoundWorktree[]> {
  if (query) return (await findMatches(env, query, opts)).map(plain);
  const cfg = loadConfig(env.configPath);
  const repos = opts.repo ? [addRepo(env, cfg, opts.repo)] : cfg.repos;
  const live = repos.filter((r) => existsSync(r));
  const lists = await Promise.all(live.map((r) => listWorktreesAsync(r)));
  return live.flatMap((repo, i) => lists[i].map((w) => ({ path: w.path, branch: w.branch, repo })));
}
