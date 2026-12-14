#!/bin/bash
# Send the selection on stdin to the host clipboard.
#
# tmux drops OSC 52 from a pane whose only client is a popup or another nested
# tmux, because that client's output is parsed without a pane. Loading the
# buffer into each attached client with -w writes the sequence straight to the
# outer terminal instead of relying on the clipboard broadcast.
set -uo pipefail

tmp=$(mktemp) || exit 1
trap 'rm -f "$tmp"' EXIT
cat > "$tmp" || exit 1

# Keep the tmux paste buffer in sync so tmux paste and nvim's tmux provider see
# the same text, even when no client is attached.
tmux load-buffer -b clipboard "$tmp" 2>/dev/null || true

while IFS= read -r client; do
  [ -n "$client" ] || continue
  tmux load-buffer -w -t "$client" -b clipboard "$tmp" 2>/dev/null || true
done < <(tmux list-clients -F '#{client_tty}' 2>/dev/null)
