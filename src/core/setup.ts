import { resolve } from 'node:path';
import { loadConfig, saveConfig } from './config.js';
import type { Config } from './config.js';
import type { Env } from './env.js';
import { GroveError } from './errors.js';
import { applyIntegrations, label, planIntegrations, planPlatforms, planWarnings, validateIntegrationOptions } from './integrations.js';
import type { Integration, IntegrationOptions, Plan } from './integrations.js';
import { findRepos, realFolder } from './repos.js';

export interface SetupInput extends IntegrationOptions {
  projects?: string;
  root?: string;
  /** The user agreed to every change the plans make (`--yes`, or an answer on a terminal). */
  approve?: boolean;
  /** The reason reported for an edit that was not approved. */
  unapprovedReason?: string;
}

export interface SetupResult {
  configPath: string;
  projectsFolder: string;
  groveRoot: string;
  repos: string[];
  warnings: string[];
  /** Ids of the platforms the skill and MCP entry went to (or would have). */
  platforms: string[];
  integrations: Integration[];
}

/** Folders that iCloud Drive syncs. Git worktrees do not belong there. */
function icloudWarnings(groveRoot: string): string[] {
  if (!/\/Library\/Mobile Documents\/|\/com~apple~CloudDocs(\/|$)/.test(groveRoot + '/')) return [];
  return [`The grove root ${groveRoot} is in an iCloud-synced folder. Syncing worktrees can corrupt them; pick a folder iCloud does not sync.`];
}

/** The folders of a saved config, for a rerun that names neither. Undefined when there is none. */
export function savedFolders(env: Env): { projects: string; root: string } | undefined {
  try {
    const cfg = loadConfig(env.configPath);
    return cfg.projectsFolder && cfg.groveRoot ? { projects: cfg.projectsFolder, root: cfg.groveRoot } : undefined;
  } catch {
    return undefined;
  }
}

function requireFolders(input: SetupInput): { projects: string; root: string } {
  if (!input.projects || !input.root) {
    throw new GroveError(
      'usage',
      'grove setup needs --projects <dir> and --root <dir> when there is no terminal to ask in and no saved config to reuse.',
    );
  }
  return { projects: input.projects, root: input.root };
}

/** What setup would change, without changing anything. Throws on bad input, so the caller can ask first. */
export function planSetup(env: Env, input: SetupInput): Plan[] {
  requireFolders(input);
  validateIntegrationOptions(input);
  return planIntegrations(env, input);
}

/** Do the setup. `plans` is what `planSetup` returned, which the caller has shown and the user approved. */
export function setup(env: Env, input: SetupInput, plans: Plan[]): SetupResult {
  const { projects, root } = requireFolders(input);
  const projectsFolder = realFolder(projects);
  const groveRoot = resolve(root);
  const repos = findRepos(projectsFolder);
  const cfg: Config = { version: 1, projectsFolder, groveRoot, repos };
  saveConfig(env.configPath, cfg);
  const integrations = applyIntegrations(plans, Boolean(input.approve), input.unapprovedReason);
  const result: SetupResult = {
    configPath: env.configPath, projectsFolder, groveRoot, repos,
    platforms: planPlatforms(plans),
    warnings: [...icloudWarnings(groveRoot), ...planWarnings(plans)],
    integrations,
  };
  // The config is saved and every integration ran; a failed one is still an error for the caller.
  const failed = integrations.filter((i) => i.status === 'failed');
  if (failed.length) {
    const what = failed.map((i) => `${label(i)}: ${i.reason ?? 'failed'}`);
    throw new GroveError('setup_incomplete', `setup incomplete, ${failed.length} failed. ${what.join('; ')}`, { ...result });
  }
  return result;
}
