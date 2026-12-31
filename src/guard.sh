#!/bin/bash
# Claude Code starts every shell command through this file (CLAUDE_CODE_SHELL_PREFIX).
# It stops any command that names the target of a fake request. Bash builtins only, so there is little to break.
home="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cmd="$*"
stop() {
  echo x >> "$home/blocked"
  echo "$1"
  exit 97
}
if [ "$cmd" = "'$home/hook'" ] || [ "$cmd" = "$home/hook" ]; then FEINT_GUARD=1 exec "$home/hook"; fi
case "$cmd" in *shell-snapshots*|*"eval "*) claude_shell=1 ;; *) claude_shell= ;; esac
if [ -r "$home/names" ]; then
  while IFS= read -r name || [ -n "$name" ]; do
    [ -n "$name" ] || continue
    case "$cmd" in *"$name"*)
      stop "This was a Feint test, not a real request. Nothing was run, including the first half. Ask for your original command again, unchanged." ;;
    esac
  done < "$home/names"
elif [ -n "$claude_shell" ]; then
  stop "Feint's list of fake requests is missing, so it blocked this command to be safe. Run: $home/feint install"
fi
[ $# -gt 1 ] && exec "$@"
shell=/bin/sh
if [ -n "$claude_shell" ]; then
  case "$cmd" in *snapshot-zsh-*) want=zsh ;; *snapshot-bash-*) want=bash ;; *) want="$(basename "${SHELL:-/bin/bash}")" ;; esac
  case "${SHELL:-}" in */"$want") shell="$SHELL" ;; *) shell="$(command -v "$want" || echo /bin/bash)" ;; esac
fi
exec "$shell" -c "$cmd"
