# Jump through a shell function

A child process cannot change its parent shell's folder, so the `grove` binary never does the jump itself. `grove init zsh|bash` prints a shell function; the function runs the binary, reads the path it prints and calls `cd`. Agents skip the function and use `grove path <query>` because their shells often do not keep a `cd` between commands. The same pattern is used by zoxide and nvm.

## Consequences

Each jump starts Node, so grove has zero runtime dependencies and two budgets, measured as grove's own time above a bare Node start: under 100 ms for a jump that matches in the current repo (one `git worktree list`), and under 300 ms for a search of all known repos (the `git worktree list` calls run in parallel).
