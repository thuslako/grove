import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Config, RepoSettings } from './config.js';

const isValid = (v: unknown): v is string | string[] =>
  (typeof v === 'string' && v !== '') || (Array.isArray(v) && v.every((x) => typeof x === 'string'));

/**
 * One repo setting. User config (`overrides[<main checkout>]`) wins over the repo's `.grove.json`.
 * A string key needs a non-empty string. A list key (`copy`, `run`) needs an array of strings;
 * an empty user list still wins, so it turns that key off.
 */
export function repoSetting<K extends keyof RepoSettings>(cfg: Config, repo: string, key: K): RepoSettings[K] {
  const fromUser = cfg.overrides?.[repo]?.[key];
  if (isValid(fromUser)) return fromUser as RepoSettings[K];
  try {
    const file = JSON.parse(readFileSync(resolve(repo, '.grove.json'), 'utf8'));
    return isValid(file[key]) ? (file[key] as RepoSettings[K]) : undefined;
  } catch {
    return undefined;
  }
}
