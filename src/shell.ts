// Shell function text for `grove init` (ADR 0003). The binary never changes folder;
// the function reads one path from stdout and calls cd.
import { COMMANDS } from './commands.js';
import { GroveError } from './core/errors.js';

// Subcommands that never jump (from the command table). Anything else is a query.
const PASS_THROUGH = [...COMMANDS.filter((c) => c.passThrough).map((c) => c.name), '-*'].join('|');

export function initScript(shell: string | undefined): string {
  if (shell !== 'zsh' && shell !== 'bash') {
    throw new GroveError('usage', 'grove init needs a shell: zsh or bash.');
  }
  return `grove() {
  local out a main t=\${GROVE_FORCE_TTY:-}
  case "$1" in
    rm)
      # Removing the worktree we stand in: find the main checkout first, move there after.
      main=$(command grove root --print 2>/dev/null)
      command grove "$@" || return $?
      [ -d "$PWD" ] || { [ -n "$main" ] && cd -- "$main"; }
      return 0 ;;
    ${PASS_THROUGH}) command grove "$@"; return $? ;;
    root)
      for a in "$@"; do
        case "$a" in --print|--json) command grove "$@"; return $? ;; esac
      done ;;
  esac
  for a in "$@"; do
    case "$a" in --json) command grove "$@"; return $? ;; esac
  done
  # stdout is captured below, so tell the binary whether a person is at the terminal.
  [ -t 0 ] && [ -t 1 ] && t=1
  # No query and no person: the binary lists, so do not jump.
  [ -z "$1" ] && [ -z "$t" ] && { command grove; return $?; }
  out=$(GROVE_FORCE_TTY=$t command grove "$@") || return $?
  [ -n "$out" ] && cd -- "$out"
}
gv() { grove "$@"; }`;
}
