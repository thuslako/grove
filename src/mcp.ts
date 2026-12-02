// MCP adapter: newline-delimited JSON-RPC on stdio. Loaded only by `grove mcp`.
// Stdout carries protocol messages only; logs go to stderr. Serves both protocol eras
// (see docs/research/mcp-server.md).
import { createInterface } from 'node:readline';
import type { Env } from './core/grove.js';
import { BadParams, Tool, errorResult, tools } from './mcp-tools.js';

const MODERN = '2026-07-28';
const LEGACY = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const VERSION_KEY = 'io.modelcontextprotocol/protocolVersion';
const CAPS_KEY = 'io.modelcontextprotocol/clientCapabilities';
const SERVER_INFO = { name: 'grove', version: '0.0.0' };

type Json = Record<string, unknown>;

/** A JSON-RPC error reply. */
class RpcError extends Error {
  constructor(readonly code: number, message: string, readonly data?: unknown) {
    super(message);
  }
}

const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

export function serve(env: Env): Promise<void> {
  let legacy = false; // set by `initialize`

  const write = (msg: Json): void => void process.stdout.write(JSON.stringify(msg) + '\n');

  async function callTool(params: Json, era: 'modern' | 'legacy'): Promise<Json> {
    const tool: Tool | undefined = tools.find((t) => t.name === params.name);
    if (!tool) throw new RpcError(-32602, `Unknown tool: ${String(params.name)}`);
    const args = params.arguments ?? {};
    if (!isObject(args)) throw new RpcError(-32602, '"arguments" must be an object.');
    let result;
    try {
      result = await tool.run(env, args);
    } catch (e) {
      if (e instanceof BadParams) throw new RpcError(-32602, e.message);
      result = errorResult(e);
    }
    return {
      ...(era === 'modern' ? { resultType: 'complete' } : {}),
      content: [{ type: 'text', text: JSON.stringify(result.data) }],
      structuredContent: result.data,
      ...(result.isError ? { isError: true } : {}),
    };
  }

  async function handle(method: string, params: Json): Promise<Json> {
    if (method === 'initialize') {
      legacy = true;
      const asked = params.protocolVersion;
      return {
        protocolVersion: typeof asked === 'string' && LEGACY.includes(asked) ? asked : LEGACY[0],
        capabilities: { tools: {} },
        serverInfo: SERVER_INFO,
      };
    }
    if (method === 'ping') return {};
    // Era: a request with modern _meta is modern; after `initialize` the rest are legacy.
    const meta = params._meta;
    const modern = isObject(meta) && VERSION_KEY in meta;
    if (modern) {
      if (meta[VERSION_KEY] !== MODERN) {
        throw new RpcError(-32022, 'Unsupported protocol version.', { supported: [MODERN], requested: meta[VERSION_KEY] });
      }
      if (!isObject(meta[CAPS_KEY])) throw new RpcError(-32602, `_meta needs ${CAPS_KEY}.`);
    } else if (!legacy) {
      throw new RpcError(-32602, `Request needs _meta with ${VERSION_KEY} and ${CAPS_KEY}, or an initialize first.`);
    }
    const era = modern ? 'modern' : 'legacy';
    const tag = modern ? { resultType: 'complete' } : {};
    switch (method) {
      case 'server/discover':
        return {
          ...tag,
          supportedVersions: [MODERN],
          capabilities: { tools: {} },
          _meta: { 'io.modelcontextprotocol/serverInfo': SERVER_INFO },
        };
      case 'tools/list':
        return {
          ...tag,
          tools: tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
        };
      case 'tools/call':
        return callTool(params, era);
      default:
        throw new RpcError(-32601, `Method not found: ${method}`);
    }
  }

  async function onLine(line: string): Promise<void> {
    let msg: unknown;
    try {
      msg = JSON.parse(line);
    } catch {
      return write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
    }
    if (!isObject(msg) || typeof msg.method !== 'string') {
      return write({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } });
    }
    const isRequest = 'id' in msg;
    try {
      if (!isObject(msg.params ?? {})) throw new RpcError(-32602, '"params" must be an object.');
      const result = await handle(msg.method, (msg.params ?? {}) as Json);
      if (isRequest) write({ jsonrpc: '2.0', id: msg.id, result });
    } catch (e) {
      // Notifications never get a reply, not even an error.
      if (!isRequest) return;
      if (e instanceof RpcError) {
        write({ jsonrpc: '2.0', id: msg.id, error: { code: e.code, message: e.message, ...(e.data ? { data: e.data } : {}) } });
      } else {
        console.error(`grove mcp: ${(e as Error).message}`);
        write({ jsonrpc: '2.0', id: msg.id, error: { code: -32603, message: 'Internal error' } });
      }
    }
  }

  // Each line runs on its own, so a slow tool does not block the next line. Exit when stdin closes.
  const pending = new Set<Promise<void>>();
  const rl = createInterface({ input: process.stdin });
  rl.on('line', (line) => {
    if (!line.trim()) return;
    const p = onLine(line).finally(() => pending.delete(p));
    pending.add(p);
  });
  return new Promise((done) => rl.on('close', () => void Promise.all(pending).then(() => done())));
}
