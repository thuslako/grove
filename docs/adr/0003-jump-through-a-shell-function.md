# Jump through a shell function

A child process cannot change its parent shell's folder, so the `grove` binary never does the jump itself. `grove init zsh|bash` prints a shell function; the function runs the binary, reads the path it prints and calls `cd`. Agents skip the function and use `grove path <query>` because their shells often do not keep a `cd` between commands. The same pattern is used by zoxide and nvm.

## Consequences

Each jump starts Node, so grove has zero runtime dependencies and a 100 ms budget per jump.
