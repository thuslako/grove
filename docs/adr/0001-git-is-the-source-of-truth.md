# Git is the source of truth for worktrees

grove asks git (`git worktree list --porcelain`) for each known repo and does not walk the folders under the grove root. A folder walk is faster, but it misses worktrees that other tools make (for example Claude Code's `.claude/worktrees/`) and it finds stale folders that git has already pruned. grove keeps only a list of known repos; git owns the list of worktrees.
