import { GroveError } from '../errors.js';
import { claude } from './claude.js';
import { codex } from './codex.js';
import type { Platform } from './types.js';

export type { Platform } from './types.js';

/** Every platform grove knows. To add one, write its file and add one line here. */
export const PLATFORMS: Platform[] = [claude, codex];

/** Parse `--platform claude,codex`. An unknown id is a usage error. */
export function parsePlatforms(value: string): Platform[] {
  const ids = value.split(',').map((s) => s.trim()).filter(Boolean);
  const unknown = ids.filter((id) => !PLATFORMS.some((p) => p.id === id));
  if (unknown.length || !ids.length) {
    throw new GroveError('usage', `--platform: unknown platform ${unknown.join(', ') || '(none given)'}. Known: ${PLATFORMS.map((p) => p.id).join(', ')}.`);
  }
  return [...new Set(ids)].map((id) => PLATFORMS.find((p) => p.id === id)!);
}
