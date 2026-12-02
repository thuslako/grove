# Contributing

- `npm install` once, then `npm test`. It builds (`tsc` to `dist/`) and runs every test with `node:test`.
- Tests are black-box. They run the built binary (`dist/cli.js`) as a child process against temp git repos, a temp projects folder, a temp grove root and a temp config (`GROVE_CONFIG`). They never import internal modules. Shared helpers are in `test/harness.mjs`.
- Shape: `src/core/` returns data and throws typed `GroveError`s. It never prints and never exits. `src/cli.ts` is the adapter: it formats output and sets exit codes. Later adapters (MCP) sit beside the CLI on the same core.
- Zero runtime dependencies. Dev dependencies only.
