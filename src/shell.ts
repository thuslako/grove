// Shell function text for `grove init` (ADR 0003). The binary never changes folder;
// the function reads one path from stdout and calls cd.
import { GroveError } from './core/errors.js';

// Subcommands that never jump. Anything else is a query.
const PASS_THROUGH = 'init|setup|scan|path|ls|rm|mcp|agent-help|help|-*|""';

export function initScript(shell: string | undefined): string {
  if (shell !== 'zsh' && shell !== 'bash') {
    throw new GroveError('usage', 'grove init needs a shell: zsh or bash.');
  }
  return `grove() {
  local out a
  case "$1" in
    ${PASS_THROUGH}) command grove "$@"; return $? ;;
    root)
      for a in "$@"; do
        case "$a" in --print|--json) command grove "$@"; return $? ;; esac
      done ;;
  esac
  for a in "$@"; do
    case "$a" in --json) command grove "$@"; return $? ;; esac
  done
  out=$(command grove "$@") || return $?
  [ -n "$out" ] && cd -- "$out"
}
gv() { grove "$@"; }`;
}
