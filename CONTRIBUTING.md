# Contributing

- `npm install` once, then `npm test`. It builds (`tsc` to `dist/`) and runs every test with `node:test`.
- Tests are black-box. They run the built binary (`dist/cli.js`) as a child process against temp git repos, a temp projects folder, a temp grove root and a temp config (`GROVE_CONFIG`). They never import internal modules. Shared helpers are in `test/harness.mjs`. Every spawned process gets `world.env()`: a temp `HOME`, a `PATH` holding only symlinks to git and node, and no `CLAUDE_CONFIG_DIR`, `CODEX_HOME` or `ZDOTDIR`. Put a fake binary on that PATH with `world.fakeBin(name, nodeSource)`. Test steps may use shell builtins and `node`, not system tools like `touch` or `sleep`.
- Shape: `src/core/` returns data and throws typed `GroveError`s. It never prints and never exits. `src/cli.ts` is the adapter: it formats output and sets exit codes. Later adapters (MCP) sit beside the CLI on the same core.
- Zero runtime dependencies. Dev dependencies only.
