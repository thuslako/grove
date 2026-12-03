import { spawnSync, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, realpathSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { childEnv } from './env.mjs';

const BIN = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'cli.js');

const git = (cwd, ...args) =>
  execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...childEnv(),
      GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t',
      GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t',
    },
  }).trim();

// A temp world: projects folder, grove root, bare origin folder, config path.
export function makeWorld() {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'grove-test-')));
  const world = {
    base,
    projects: join(base, 'projects'),
    root: join(base, 'projects', '.grove'),
    origins: join(base, 'origins'),
    config: join(base, 'config', 'config.json'),
    git: (cwd, ...args) => git(cwd, ...args),
    // Clone-style repo with a bare origin; returns the main checkout path.
    makeRepo(name, dir = world.projects) {
      mkdirSync(dir, { recursive: true });
      mkdirSync(world.origins, { recursive: true });
      const bare = join(world.origins, `${name}.git`);
      git(world.origins, 'init', '--bare', '-b', 'main', bare);
      const repo = join(dir, name);
      mkdirSync(repo);
      git(repo, 'init', '-q', '-b', 'main');
      git(repo, 'remote', 'add', 'origin', bare);
      writeFileSync(join(repo, 'README.md'), name);
      git(repo, 'add', '.');
      git(repo, 'commit', '-q', '-m', 'init');
      git(repo, 'push', '-q', '-u', 'origin', 'main');
      return repo;
    },
    // Add a worktree for a new branch; returns its path.
    addWorktree(repo, branch, where) {
      git(repo, 'worktree', 'add', '-q', '-b', branch, where);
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
      const r = spawnSync(process.execPath, [BIN, ...args], {
        cwd: opts.cwd ?? base,
        encoding: 'utf8',
        input: opts.input ?? '',
        env: childEnv({ GROVE_CONFIG: world.config, ...opts.env }),
      });
      return { code: r.status, stdout: r.stdout, stderr: r.stderr };
    },
    setup() {
      return world.run(['setup', '--projects', world.projects, '--root', world.root]);
    },
  };
  mkdirSync(world.projects, { recursive: true });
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
