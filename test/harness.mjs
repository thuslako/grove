import { spawnSync, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, realpathSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const BIN = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'cli.js');

const git = (cwd, ...args) =>
  execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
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
    configExists: () => existsSync(world.config),
    // Run the built binary. Returns { code, stdout, stderr }.
    run(args, opts = {}) {
      const r = spawnSync(process.execPath, [BIN, ...args], {
        cwd: opts.cwd ?? base,
        encoding: 'utf8',
        input: opts.input ?? '',
        env: { ...process.env, GROVE_CONFIG: world.config, ...opts.env },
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
