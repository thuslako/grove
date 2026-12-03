import { existsSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { GroveError } from './errors.js';

export function realOrSame(p: string): string {
  try {
    return realpathSync(p);
  } catch {
    return p;
  }
}

export function realFolder(path: string): string {
  const abs = resolve(path);
  try {
    if (!statSync(abs).isDirectory()) throw new Error();
    return realpathSync(abs);
  } catch {
    throw new GroveError('not_a_folder', `Not a folder: ${abs}`);
  }
}

/** Main checkouts one level deep: `.git` is a folder. A `.git` file marks a linked worktree. */
export function findRepos(projectsFolder: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(projectsFolder, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = join(projectsFolder, entry.name);
    const dotGit = join(dir, '.git');
    if (existsSync(dotGit) && statSync(dotGit).isDirectory()) found.push(realpathSync(dir));
  }
  return found.sort();
}
