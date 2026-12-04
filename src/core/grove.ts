// The public core surface, for adapters only (CLI, MCP); core modules import each other directly.
// CLI and MCP adapters import from here (and from the action modules
// create, remove, steps, root); each job lives in its own module behind it.
export type { Env } from './env.js';
export type { Worktree } from './worktree.js';
export { planSetup, savedFolders, setup } from './setup.js';
export { validateIntegrationOptions } from './integrations.js';
export type { Integration } from './integrations.js';
export type { SetupInput, SetupResult } from './setup.js';
export { scan } from './scan.js';
export type { ScanResult } from './scan.js';
export { findPath } from './search.js';
export type { SearchOptions } from './search.js';
export { listAll } from './list.js';
