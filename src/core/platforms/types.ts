import type { Env } from '../env.js';

export type McpState = 'absent' | 'present' | 'different';

/** An agent client that grove setup can wire the skill and the MCP entry into. */
export interface Platform {
  /** The id `--platform` takes, for example `claude`. */
  id: string;
  /** Shown in messages, for example `Claude Code`. */
  label: string;
  /** True when the platform's binary is on PATH. Nothing is spawned. */
  detect(env: Env): boolean;
  /** The folder that receives a copy of the agent skill. */
  skillDir(env: Env): string;
  /** Whether `grove` is registered for the user as an MCP server, and whether it runs `grove mcp`. */
  mcpState(env: Env): { state: McpState; found?: string };
  /**
   * Registers `grove mcp` for the user. Says `present` when the platform reports it already exists.
   * Throws a GroveError whose message is the CLI's stderr.
   */
  addMcp(env: Env): 'added' | 'present';
}
