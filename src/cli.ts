#!/usr/bin/env node
// CLI adapter: parses argv, calls the core, formats output, sets the exit code.
import { parseArgs } from 'node:util';
import { configPath } from './core/config.js';
import { GroveError } from './core/errors.js';
import { findPath, scan, setup } from './core/grove.js';
import { mainCheckout } from './core/root.js';
import { initScript } from './shell.js';

// Exit codes: 0 success, 1 error, 2 many matches (later ticket), 3 no match.
const EXIT: Record<string, number> = { no_match: 3 };

const env = { configPath: configPath() };

interface Output {
  data: object;
  text: string;
}

function run(argv: string[]): Output {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: { projects: { type: 'string' }, root: { type: 'string' }, json: { type: 'boolean' }, print: { type: 'boolean' } },
  });
  const [command, arg] = positionals;
  switch (command) {
    case 'setup': {
      const r = setup(env, values);
      return { data: r, text: `Saved config to ${r.configPath}\nFound ${r.repos.length} repos` };
    }
    case 'scan': {
      const r = scan(env);
      return { data: r, text: `Found ${r.repos.length} repos` };
    }
    case 'path': {
      const r = findPath(env, arg);
      return { data: r, text: r.path };
    }
    case 'init':
      return { data: {}, text: initScript(arg) };
    case 'root': {
      // Prints the path and never jumps; the shell function does the cd (ADR 0003).
      const r = mainCheckout(env, process.cwd());
      return { data: r, text: r.path };
    }
    default: {
      // A bare query: print the match path for the shell function to jump to.
      if (!command) throw new GroveError('usage', 'Usage: grove <query>');
      const r = findPath(env, command);
      return { data: r, text: r.path };
    }
  }
}

const json = process.argv.includes('--json');
try {
  const out = run(process.argv.slice(2));
  console.log(json ? JSON.stringify({ version: 1, ...out.data }) : out.text);
} catch (e) {
  const err = e instanceof GroveError ? e : new GroveError('usage', (e as Error).message);
  if (json) console.log(JSON.stringify({ version: 1, code: err.code, message: err.message }));
  else console.error(`grove: ${err.message}`);
  process.exitCode = EXIT[err.code] ?? 1;
}
