import { spawn } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { childEnv } from './env.mjs';

const BIN = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'cli.js');

export const MODERN = '2026-07-28';
export const meta = {
  _meta: {
    'io.modelcontextprotocol/protocolVersion': MODERN,
    'io.modelcontextprotocol/clientCapabilities': {},
  },
};

// Start `grove mcp`. send() writes one JSON line; request() waits for the reply by id.
export function startMcp(world, opts = {}) {
  const child = spawn(process.execPath, [BIN, 'mcp'], {
    cwd: opts.cwd ?? world.base,
    env: childEnv({ GROVE_CONFIG: world.config }),
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const lines = []; // every stdout line, parsed (a non-JSON line throws in the test)
  const waiting = new Map();
  let buf = '';
  let stderr = '';
  child.stderr.on('data', (d) => (stderr += d));
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      const msg = JSON.parse(line);
      lines.push(msg);
      waiting.get(msg.id)?.(msg);
    }
  });
  const exited = new Promise((res) => child.on('close', (code) => res(code)));
  let nextId = 1;
  const mcp = {
    lines,
    stderr: () => stderr,
    send: (msg) => child.stdin.write(JSON.stringify(msg) + '\n'),
    sendRaw: (text) => child.stdin.write(text + '\n'),
    request(method, params, id = nextId++) {
      const p = new Promise((res, rej) => {
        const t = setTimeout(() => rej(new Error(`no reply to ${method}`)), 10000);
        waiting.set(id, (m) => { clearTimeout(t); res(m); });
      });
      mcp.send({ jsonrpc: '2.0', id, method, params });
      return p;
    },
    // Modern style: no handshake, _meta on every request.
    modern: (method, params = {}) => mcp.request(method, { ...params, ...meta }),
    // Legacy style: initialize first, then the initialized notification.
    async handshake(version = '2025-11-25') {
      const r = await mcp.request('initialize', {
        protocolVersion: version, capabilities: {}, clientInfo: { name: 'test', version: '0' },
      });
      mcp.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
      return r;
    },
    // Close stdin; resolves with the exit code.
    close() { child.stdin.end(); return exited; },
    kill() { child.kill(); },
  };
  return mcp;
}
