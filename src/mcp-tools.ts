// MCP tool table: thin wrappers over the core (findPath, listAll, mainCheckout). No search logic here.
// ALL-45: add create_worktree and remove_worktree to `tools` below; nothing else needs to change.
import { GroveError } from './core/errors.js';
import { Env, FoundWorktree, findPath, listAll } from './core/grove.js';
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
    run(env, args) {
      const from = str(args, 'path') ?? str(args, 'repo') ?? env.cwd;
      return ok(mainCheckout(env, from));
    },
  },
];
