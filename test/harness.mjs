import { spawnSync, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, realpathSync, writeFileSync, readFileSync, existsSync, symlinkSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { childEnv } from './env.mjs';

const BIN = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'cli.js');

// Resolved once from the real PATH; the tests' own PATH holds only symlinks to these two.
const which = (name) => {
  for (const d of (process.env.PATH ?? '').split(':')) {
    const f = join(d, name);
    if (d && existsSync(f)) return realpathSync(f);
  }
  throw new Error(`${name} not found on PATH`);
};
const GIT = which('git');

const git = (world, cwd, ...args) =>
  execFileSync(GIT, args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...childEnv(world),
      GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t',
      GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t',
    },
  }).trim();

export const SKIP_INTEGRATIONS = ['--no-shell', '--no-skill', '--no-mcp'];

// A temp world: projects folder, grove root, bare origin folder, config path.
export function makeWorld() {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'grove-test-')));
  const world = {
    base,
    projects: join(base, 'projects'),
    root: join(base, 'projects', '.grove'),
    origins: join(base, 'origins'),
    config: join(base, 'config', 'config.json'),
    home: join(base, 'home'),
    bin: join(base, 'bin'),
    // The env for any process a test spawns: temp HOME, PATH of git and node only.
    env: (extra = {}) => childEnv(world, extra),
    // Put an executable named `name` on PATH. `source` is a Node script body; argv starts at
    // process.argv[2]. Returns its path.
    fakeBin(name, source) {
      const file = join(world.bin, name);
      writeFileSync(file, `#!${process.execPath}\n${source}\n`);
      chmodSync(file, 0o755);
      return file;
    },
    git: (cwd, ...args) => git(world, cwd, ...args),
    // Clone-style repo with a bare origin; returns the main checkout path.
    makeRepo(name, dir = world.projects) {
      mkdirSync(dir, { recursive: true });
      mkdirSync(world.origins, { recursive: true });
      const bare = join(world.origins, `${name}.git`);
      world.git(world.origins, 'init', '--bare', '-b', 'main', bare);
      const repo = join(dir, name);
      mkdirSync(repo);
      world.git(repo, 'init', '-q', '-b', 'main');
      world.git(repo, 'remote', 'add', 'origin', bare);
      writeFileSync(join(repo, 'README.md'), name);
      world.git(repo, 'add', '.');
      world.git(repo, 'commit', '-q', '-m', 'init');
      world.git(repo, 'push', '-q', '-u', 'origin', 'main');
      return repo;
    },
    // Add a worktree for a new branch; returns its path.
    addWorktree(repo, branch, where) {
      world.git(repo, 'worktree', 'add', '-q', '-b', branch, where);
      return where;
    },
    readConfig: () => JSON.parse(readFileSync(world.config, 'utf8')),
    // Edit the saved config in place (for user overrides).
    updateConfig(fn) {
      const cfg = JSON.parse(readFileSync(world.config, 'utf8'));
      writeFileSync(world.config, JSON.stringify(fn(cfg) ?? cfg, null, 2));
    },
    configExists: () => existsSync(world.config),
    // Run the built binary. Returns { code, stdout, stderr }.
    run(args, opts = {}) {
      // `os` poses as another platform: a preload sets process.platform inside the child. grove has no
      // public switch for it.
      const pose = opts.os ? ['--import', `data:text/javascript,Object.defineProperty(process,'platform',{value:'${opts.os}'})`] : [];
      const r = spawnSync(process.execPath, [...pose, BIN, ...args], {
        cwd: opts.cwd ?? base,
        encoding: 'utf8',
        input: opts.input ?? '',
        env: world.env({ GROVE_CONFIG: world.config, ...opts.env }),
      });
      return { code: r.status, stdout: r.stdout, stderr: r.stderr };
    },
    // Folders only: every integration is skipped, so no test touches an rc file by accident.
    setup() {
      return world.run(['setup', '--projects', world.projects, '--root', world.root, ...SKIP_INTEGRATIONS]);
    },
  };
  mkdirSync(world.projects, { recursive: true });
  mkdirSync(world.home, { recursive: true });
  mkdirSync(world.bin, { recursive: true });
  symlinkSync(GIT, join(world.bin, 'git'));
  symlinkSync(process.execPath, join(world.bin, 'node'));
  return world;
}

// Two repos (alpha, beta). Each spec: [repo, branch, folder name under the grove root].
export function fixture(specs = {}) {
  const w = makeWorld();
  const repos = { a: w.makeRepo('alpha'), b: w.makeRepo('beta') };
  const names = { a: 'alpha', b: 'beta' };
  const wt = {};
  for (const [key, [r, branch, folder]] of Object.entries(specs)) {
    wt[key] = w.addWorktree(repos[r], branch, join(w.root, names[r], folder ?? branch.replace(/\//g, '_')));
  }
  w.setup();
  return { w, a: repos.a, b: repos.b, wt };
}
