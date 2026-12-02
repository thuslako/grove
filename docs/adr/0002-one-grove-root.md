# One grove root for all worktrees

Every worktree that grove makes goes in `<grove root>/<repo>/<name>`, set at `grove setup` (default `<projects folder>/.grove`). We rejected sibling folders (`alltrk.worktrees/`) because they add one folder per repo to the projects folder and are left behind when a repo moves. One root gives agents and cleanup a single place to look. Two repos with the same folder name get the owner added (`acme-api`).
