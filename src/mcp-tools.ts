// MCP tool table: thin wrappers over the core (core functions). No search logic here.
import { createWorktree } from './core/create.js';
import { GroveError } from './core/errors.js';
import { Env, FoundWorktree, findPath, listAll } from './core/grove.js';
import { removeWorktree } from './core/remove.js';
import { mainCheckout } from './core/root.js';

/** Wrong argument shape. The server turns this into JSON-RPC error -32602. */
export class BadParams extends Error {}

export interface ToolResult {
  /** Same shape as a `--json` result: `version: 1`, plus `code` and `message` on errors. */
  data: Record<string, unknown>;
  isError: boolean;
}

export interface Tool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  run(env: Env, args: Record<string, unknown>): ToolResult | Promise<ToolResult>;
}

function str(args: Record<string, unknown>, key: string, required = false): string | undefined {
  const v = args[key];
  if (v === undefined || v === null) {
    if (required) throw new BadParams(`"${key}" is required.`);
    return undefined;
  }
  if (typeof v !== 'string' || (required && !v)) throw new BadParams(`"${key}" must be a${required ? ' non-empty' : ''} string.`);
  return v;
}

function bool(args: Record<string, unknown>, key: string): boolean | undefined {
  const v = args[key];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'boolean') throw new BadParams(`"${key}" must be a boolean.`);
  return v;
}

const ok = (data: object): ToolResult => ({ data: { version: 1, ...data }, isError: false });

/** Core errors become error results (same shape as CLI `--json` errors) so the model can retry. */
export function errorResult(e: unknown): ToolResult {
  if (e instanceof GroveError) {
    return { data: { version: 1, code: e.code, message: e.message, ...e.data }, isError: true };
  }
  return { data: { version: 1, code: 'error', message: (e as Error).message }, isError: true };
}

const repoProp = {
  type: 'string',
  description: 'Limit to this repo: a path inside it.',
};

export const tools: Tool[] = [
  {
    name: 'find_worktree',
    description:
      'Find the one worktree that matches a query (branch or folder name, ticket key like work-234 or 234). ' +
      'Returns its path. On several equal matches or none, returns an error result; many_matches lists them.',
    inputSchema: {
      type: 'object',
      properties: { query: { type: 'string', description: 'Text to match.' }, repo: repoProp },
      required: ['query'],
      additionalProperties: false,
    },
    async run(env, args) {
      const query = str(args, 'query', true)!;
      return ok({ worktree: await findPath(env, query, { repo: str(args, 'repo') }) });
    },
  },
  {
    name: 'list_worktrees',
    description:
      'List worktrees of all known repos, or only those matching a query, best match first. ' +
      'No match for a query is an error result.',
    inputSchema: {
      type: 'object',
      properties: { query: { type: 'string', description: 'Text to match. Omit to list all.' }, repo: repoProp },
      additionalProperties: false,
    },
    async run(env, args) {
      const worktrees: FoundWorktree[] = await listAll(env, str(args, 'query'), { repo: str(args, 'repo') });
      return ok({ worktrees });
    },
  },
  {
    name: 'main_checkout',
    description:
      'Path of the main checkout of the repo that holds a folder. ' +
      'Outside a repo, returns the projects folder with inRepo false. Default folder: the server folder.',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'A folder inside the repo.' },
        repo: { type: 'string', description: 'Same as path; path wins if both are given.' },
      },
      additionalProperties: false,
    },
    async run(env, args) {
      const from = str(args, 'path') ?? str(args, 'repo') ?? env.cwd;
      return ok(await mainCheckout(env, from));
    },
  },
  {
    name: 'create_worktree',
    description:
      'Make a worktree for a ticket or branch name (same as grove create), or return the one that already exists. ' +
      'Runs the repo setup steps (copy, run) for a new worktree. Returns path, branch, repo, created (false if it existed) and steps. ' +
      'A failed setup step is an error result with code step_failed; the worktree is kept.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Ticket key or branch name, like work-234.' },
        repo: { type: 'string', description: 'A path inside the repo. Default: the server folder.' },
        no_fetch: { type: 'boolean', description: 'Skip git fetch first.' },
      },
      required: ['name'],
      additionalProperties: false,
    },
    async run(env, args) {
      const name = str(args, 'name', true)!;
      const noFetch = bool(args, 'no_fetch');
      return ok({ ...(await createWorktree(env, name, { repo: str(args, 'repo'), fetch: !noFetch })) });
    },
  },
  {
    name: 'remove_worktree',
    description:
      'Remove one worktree that matches a query (same rules as grove rm). Refuses a main checkout, and a worktree with ' +
      'uncommitted changes unless force is true. delete_branch deletes the branch only if it is merged. ' +
      'Several matches or none: error result.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Text to match.' },
        repo: repoProp,
        force: { type: 'boolean', description: 'Remove even with uncommitted changes.' },
        delete_branch: { type: 'boolean', description: 'Also delete the branch if merged.' },
      },
      required: ['query'],
      additionalProperties: false,
    },
    async run(env, args) {
      const query = str(args, 'query', true)!;
      const opts = { repo: str(args, 'repo'), force: bool(args, 'force'), deleteBranch: bool(args, 'delete_branch') };
      return ok({ ...(await removeWorktree(env, query, opts)) });
    },
  },
];
