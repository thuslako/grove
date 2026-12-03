// Setup steps (GLOSSARY): files to copy and commands to run in a worktree. Shared by
// `create`, `setup-run` and later the MCP create tool. Never writes to stdout.
import { spawn } from 'node:child_process';
import { copyFile, lstat, mkdir, readdir, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, join, sep } from 'node:path';
import { loadConfig } from './config.js';
import type { Config } from './config.js';
import { GroveError } from './errors.js';
import type { Env } from './env.js';
import { findPath } from './search.js';
import { isMainCheckout } from './worktree.js';
import type { Worktree } from './worktree.js';
import { repoSetting } from './settings.js';

export type StepResult =
  | { type: 'copy'; pattern: string; ok: true; files: string[] }
  | { type: 'run'; command: string; ok: boolean; exitCode: number | null };

/** The worktree to set up (path), in its repo's main checkout (repo). */
export interface StepContext extends Worktree {
  cfg: Config;
  /** Narrowed from `string | null`: steps only run in a worktree on a named branch. */
  branch: string;
}

/** Glob to regex. `**` crosses folders, `*` and `?` stay inside one name. Dotfiles match. */
function globToRegex(glob: string): RegExp {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        i++;
        if (glob[i + 1] === '/') { i++; re += '(?:.*/)?'; } else re += '.*';
      } else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}

/** Every regular file under `dir` as a `/` path relative to it. Skips `.git` and symlinks. */
async function walk(dir: string, rel = ''): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(join(dir, rel), { withFileTypes: true })) {
    if (e.name === '.git' || e.isSymbolicLink()) continue;
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...(await walk(dir, r)));
    else if (e.isFile()) out.push(r);
  }
  return out;
}

/** A pattern is safe when it stays under the main checkout and never names `.git`. */
function safePattern(p: string): boolean {
  if (isAbsolute(p) || /^[a-zA-Z]:/.test(p)) return false;
  return !p.split(/[\\/]/).some((seg) => seg === '..' || seg === '.git');
}

async function copyStep(repo: string, path: string, pattern: string, all: () => Promise<string[]>): Promise<StepResult> {
  const files: string[] = [];
  if (safePattern(pattern)) {
    const re = globToRegex(pattern.replace(/\\/g, '/').replace(/^\.\//, ''));
    const realRepo = await realpath(repo);
    for (const rel of (await all()).filter((f) => re.test(f))) {
      const from = join(repo, rel);
      // Belt and braces: the real source must sit inside the main checkout.
      if (!(await realpath(from)).startsWith(realRepo + sep) || (await lstat(from)).isSymbolicLink()) continue;
      const to = join(path, rel);
      await mkdir(dirname(to), { recursive: true });
      await copyFile(from, to);
      files.push(rel);
    }
  }
  return { type: 'copy', pattern, ok: true, files };
}

function runStep(path: string, command: string): Promise<StepResult> {
  // fd 2 for both: command output never reaches stdout (it carries the path, or MCP JSON-RPC).
  return new Promise((done) => {
    const child = spawn(command, { shell: true, cwd: path, stdio: ['ignore', 2, 2] });
    const finish = (exitCode: number | null) => done({ type: 'run', command, ok: exitCode === 0, exitCode });
    child.on('error', () => finish(null));
    child.on('close', finish);
  });
}

/** Run `copy` then `run` for a worktree. Stops at the first failed step with a `step_failed` error. */
export async function runSteps(ctx: StepContext): Promise<StepResult[]> {
  const copy = repoSetting(ctx.cfg, ctx.repo, 'copy') ?? [];
  const run = repoSetting(ctx.cfg, ctx.repo, 'run') ?? [];
  const results: StepResult[] = [];
  let files: Promise<string[]> | undefined;
  const all = () => (files ??= walk(ctx.repo));
  const fail = (what: string, why: string): never => {
    throw new GroveError('step_failed', `Setup step failed: ${what} (${why}). Worktree kept at ${ctx.path}`, {
      path: ctx.path, branch: ctx.branch, repo: ctx.repo, steps: results,
    });
  };
  for (const pattern of copy) {
    try {
      results.push(await copyStep(ctx.repo, ctx.path, pattern, all));
    } catch (e) {
      fail(`copy "${pattern}"`, (e as Error).message);
    }
  }
  for (const command of run) {
    const r = await runStep(ctx.path, command);
    results.push(r);
    if (!r.ok) fail(`run "${command}"`, r.type === 'run' && r.exitCode !== null ? `exit ${r.exitCode}` : 'killed by signal');
  }
  return results;
}

export interface SetupRunResult extends Worktree {
  steps: StepResult[];
}

/** Rerun the setup steps on an existing worktree found by `query`. Never on a main checkout. */
export async function setupRun(env: Env, query: string | undefined, opts: { repo?: string } = {}): Promise<SetupRunResult> {
  if (!query) throw new GroveError('usage', 'Usage: grove setup-run <query> [--repo <path>]');
  const found = await findPath(env, query, opts);
  if (isMainCheckout(found.repo, found.path)) {
    throw new GroveError('main_checkout', `${found.path} is a main checkout. Setup steps run only in other worktrees.`);
  }
  const cfg = loadConfig(env.configPath);
  const steps = await runSteps({ cfg, repo: found.repo, path: found.path, branch: found.branch ?? '' });
  return { ...found, steps };
}
