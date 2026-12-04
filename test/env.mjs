// The environment for processes the tests spawn, built from a world (see harness.mjs).
// - HOME is `base/home`, and PATH is `base/bin` alone: symlinks to git and node, so a
//   developer's real claude or codex is never found. Tests add fakes with `world.fakeBin`.
// - CLAUDE_CONFIG_DIR, CODEX_HOME and ZDOTDIR are dropped; a test passes one in `extra` on purpose.
// - `node --test` on a real terminal sets FORCE_COLOR for its children; passed on, it makes node
//   warn that NO_COLOR is ignored on stderr. Drop it so a terminal run behaves like CI.
export function childEnv(world, extra = {}) {
  const { FORCE_COLOR, CLAUDE_CONFIG_DIR, CODEX_HOME, ZDOTDIR, ...rest } = process.env;
  return {
    ...rest,
    HOME: world.home,
    USERPROFILE: world.home,
    SHELL: '/bin/zsh',
    PATH: world.bin,
    ...extra,
  };
}
