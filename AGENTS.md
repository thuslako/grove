# grove

A CLI that finds, jumps between and makes git worktrees across many repos, for people and agents.

## Agent skills

### Issue tracker

Linear, team AllTrk, project grove. See `docs/agents/issue-tracker.md`.

### Domain docs

Single-context. See `docs/agents/domain.md`.

Releasing: docs/RELEASING.md

### Risk

- autonomy: ask        # ask | medium
- auto-push: off        # off | branch | default-branch
- host: github
- protected-paths: .github/workflows/**, package.json, .env*
- extra-factors: none

### Checks

- source: both          # lint + typecheck locally, then wait for CI
- lint: none
- typecheck: npx tsc --noEmit
- unit: npm test
- e2e: none             # npm test already runs the built CLI end to end
- smoke: npm pack --dry-run
