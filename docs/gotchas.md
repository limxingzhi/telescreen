# Gotchas

Things that cost time once and will cost it again.

## Networking and Tailscale

- `tailscaled` auto-detects `/dev/net/tun`: tun mode when available, userspace
  networking otherwise.
- In tun mode it runs with `--netfilter-mode=off`, because container kernels
  often lack nftables support.
- Tailscale SSH needs an ACL policy in the admin console; without it the daemon
  is up but connections are refused.
- State lives in the `tailscale-state` volume. Omit `TS_AUTHKEY` after the first
  run when that volume persists.

## Terminal and tmux

- `LANG=C.UTF-8` is set in the image. Without it tmux turns multibyte handling
  off (`client_utf8=0`) and Nerd Font icons break inside tmux while still
  rendering outside it.
- There is no xclip/xsel in the image; copies reach the host through OSC 52,
  which the terminal must support.
- tmux drops OSC 52 from a pane whose client is a popup (or another nested
  tmux): the popup parser has no pane to attach the clipboard to. `copy-command`
  and `@override_copy_command` therefore run `/etc/tmux/clipboard.sh`, which
  loads the buffer and pushes it to every attached client with
  `load-buffer -w`. The nvim provider calls the same script. The outer client
  still has to be a real terminal that understands OSC 52.
- tmux plugins are pre-installed at build time (TPM + tmux-yank) and linked on
  first start.
- tmux drops escape sequences it does not recognize (OSC 9 among them). Anything
  written into a pane or sent with `send-keys` never reaches the terminal
  unless `allow-passthrough on` is set and the sequence is wrapped in
  DCS passthrough. `display-message` banners are also unreliable for this: they
  render in some setups and silently vanish in others.
- Scratch sessions (`scratch-*`) are persistent: closing the popup does not kill
  them.

## Opening links over SSH

There is no display in the container, so there is nothing for `xdg-open` to
launch. Crush opens URLs through `github.com/pkg/browser`, which on Linux looks
for `xdg-open`, `x-www-browser`, then `www-browser`; without a shim it errors
`exec: "xdg-open...": executable file not found in $PATH`. The image ships
`scripts/xdg-open` as all three names. It puts the URL on the host clipboard
via OSC 52 (the same `tmux load-buffer -w` path `tmux/clipboard.sh` uses) and
echoes the URL, so pasting into the local browser is the "open" step. No
standard terminal escape sequence opens a URL programmatically; OSC 8 renders a
clickable link but still needs a click, and Ghostty has no auto-open sequence.

## Environment over SSH

- Docker env vars (`-e`, compose `environment:`/`env_file:`) belong to PID 1 and
  are not inherited by sshd. SSH shells and everything they start (tmux, Crush)
  see only the SSH session environment, so `/etc/zsh/zshenv` imports the missing
  values from `/proc/1/environ` via `container-env.zsh`.
- An existing tmux server keeps the environment it was created with. Restart it
  (`tmux kill-server`) after the container environment changes.
- Crush materializes the provider key as a literal in
  `~/.local/share/crush/crush.json`, so it keeps working when the env var is
  invisible; that saved key wins over `DEEPSEEK_API_KEY` on later starts.

## Cron

- `~/crontab` is installed and `cron` started only at container start (the
  entrypoint reads the file once). Editing schedules needs a restart, or run
  `crontab ~/crontab && cron` by hand.
- Cron runs with a minimal `PATH` and none of the container's env vars. Use
  absolute paths, or set `PATH` and other variables at the top of the crontab.
- There is no syslog or MTA, so job output and mail are discarded unless each
  entry redirects to a file (`>> /root/cron.log 2>&1`).
- `crontab` fails on a syntax error, and the entrypoint then skips starting
  `cron` (with a warning), so one malformed line stops every schedule until it
  is fixed.

## Build

- No `.dockerignore`: the full build context (including `screenshots/`) is sent
  on every build. The workflow also builds with `no-cache: true`, so every push
  re-runs every layer.
- Same-day pushes overwrite the `YYYY.MM.DD` tag.
- `STARSHIP_VERSION` is pinned in the `Dockerfile`; starship ships static musl
  tarballs, so both architectures install the same way.
- The Neovim Gist URL is hardcoded in `entrypoint.sh`.
- `releases/download/...` URLs intermittently answer `504` from GitHub's CDN
  and are rate-limited anonymously. Builds do not authenticate to GitHub, so
  every download uses `--retry 5 --retry-all-errors` (Neovim also sets
  `--retry-delay 5`) to ride out transient failures.

## Crush config

- Crush loads `/etc/crush/crush.json` on its own as the Linux system config.
  Do not point `CRUSH_GLOBAL_CONFIG` at that file: Crush treats the variable as
  a directory, appends `crush.json`, then fails trying to open
  `/etc/crush/crush.json/crush.json`.
- Crush loads `/etc/crush/crush.json` and `~/.local/share/crush/crush.json`
  together and merges them, and JSON arrays concatenate. Defining a baked LSP
  in both files duplicates its `args`, for example `--lsp --stdio --lsp
  --stdio`, which makes `tsc` exit with `flag provided but not defined: -lsp`.
  The entrypoint seeds the data-dir copy from the baked config when it is
  missing, then runs `crush/sync-crush-lsp.js` on every start to delete every
  LSP name the baked config defines. Baked LSPs live only in
  `/etc/crush/crush.json`; user-added LSPs stay in the data-dir copy, and the
  runtime state Crush writes there (provider keys, recent models) is preserved.
- TypeScript 7 no longer ships the JS compiler API (`tsserver`), so
  `typescript-language-server` and `ts-node` fail against it. Neither is
  installed: the image uses the native LSP (`tsc --lsp --stdio`) and scripts run
  with `node` or `tsx`.

## Crush session titles

- Crush titles a session with a small-model call budgeted for 40 tokens, but
  reasoning models spend those tokens on hidden reasoning and return empty
  text. The retry with the large model fails the same way, both attempts log
  `Title generation hit token limit`, and the session stays `Untitled Session`.
  No config key changes the budget.
- The way out is to set `can_reason: true` on the provider model in
  `crush.json`; Crush then uses the model's `default_max_tokens` for title
  generation instead of 40. Both DeepSeek models carry the flag for this
  reason. Verify a fresh session is titled and `logs/crush.log` has no
  `hit token limit` lines.

## Crush notifications

Details in [long-turn-notifications.md](long-turn-notifications.md).

- The hook measures a turn from `TurnStart` to `TurnEnd`: permission prompts
  count, time waiting on the user does not.
- Abandoned-turn detection samples `/proc`, so the hook assumes Linux (the image
  is).
- `TurnEnd` does not fire when the provider errors; only `StopFailure` does. The
  stale start record is cleaned up by the next run.
- OSC 9 is a desktop notification in Ghostty, kitty and WezTerm; Terminal.app
  and iTerm2 ignore it.
- Terminals that do not decode OSC 9 do not swallow it either: the xterm
  sequence parser prints the body (`Crush finished (2m51s): <message>`) as
  plain text in the pane and only repaints over it at the next prompt, which
  looks like the notification took over the session. The hook therefore skips
  only terms that say they cannot render it (`dumb`), not every term missing
  from a short allowlist: inside the container `TERM` is what tmux and ssh
  report (`xterm-256color`, `tmux-256color`), so an allowlist matched nothing
  and silently disabled every delivery path.
- Clients listed by `list-clients` can close before the detached write runs. A
  combined multi-client script then exits 2, and tmux prints the script and
  `returned 2` into the pane instead of notifying, so each client gets its own
  write ending in `; true`.
- The `options.notifications` value in `crush.json` is Crush's own and has no
  effect on this hook; the hook never reads it. Mute with
  `touch ~/.local/state/crush-notify/disabled` or `CRUSH_NOTIFY_NO_DRAIN=1`, or
  read what was skipped in `~/.local/state/crush-notify/hook.log`.
