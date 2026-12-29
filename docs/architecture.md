# Architecture

The image is a Debian dev box (`node:26-bookworm`) built from a single
`Dockerfile`. Everything you can configure lives under `/etc/`, so a volume
mounted on `/root` cannot shadow it. `entrypoint.sh` runs as root on every start
and wires those files into the persistent home before handing off to zsh.

```
Dockerfile
  ├─ entrypoint.sh          → Runtime orchestrator (runs as root)
  │    ├─ sets TZ
  │    ├─ bootstraps .zshrc → copies /etc/zsh/zshrc (migrates pre-starship copies)
  │    ├─ symlinks tmux.conf → /etc/tmux/tmux.conf
  │    ├─ symlinks lazygit config → /etc/lazygit/config.yml (replaces empty/stale file)
  │    ├─ copies plugins    → /opt/tmux-plugins/ → ~/.tmux/plugins/
  │    ├─ fetches nvim config from Gist (fallback /etc/nvim/init.lua)
  │    ├─ starts tailscaled if TS_AUTHKEY set
  │    ├─ installs ~/crontab and starts cron (when the file exists)
  │    ├─ seeds ~/.local/share/crush/crush.json and strips baked LSP entries
  │    ├─ appends aliases (idempotent)
  │    ├─ sources ~/start.sh if present (runtime init hook)
  │    └─ exec "$@" (zsh)
  │
  ├─ crush/
  │    ├─ crush.json         → /etc/crush/crush.json (provider, $DEEPSEEK_API_KEY, LSPs,
  │    │                       default-disabled skills, TurnStart/TurnEnd notification hooks)
  │    ├─ sync-crush-lsp.js  → /etc/crush/sync-crush-lsp.js (strips baked LSPs from
  │    │                       the data-dir copy on every start)
  │    ├─ AGENTS.md          → /etc/crush/AGENTS.md (global prefs loaded via context_paths)
  │    └─ notify/            → /etc/crush/notify/ (turn-notify.js, drain.js)
  ├─ lazygit/
  │    └─ config.yml         → /etc/lazygit/config.yml (gruvbox-material theme)
  ├─ init.zsh               → Shell env (EDITOR, aliases, tat/trun fns)
  ├─ zshrc                  → Custom .zshrc template (starship prompt + sources init.zsh)
  ├─ container-env.zsh      → /etc/zsh/container-env.zsh (docker env for SSH shells)
  ├─ starship.toml          → /etc/starship/starship.toml (prompt config, $STARSHIP_CONFIG)
  ├─ nvim/plugin/clipboard.lua → Clipboard provider (refreshed to ~/.config/nvim/plugin/ every start)
  ├─ scripts/
  │    ├─ ms               → /usr/local/bin/ms (markdown preview server)
  │    ├─ nvims            → /usr/local/bin/nvims (fzf picker for saved Neovim sessions in ~/.vim_sessions)
  │    └─ xdg-open         → /usr/local/bin/xdg-open (sends a URL to the host clipboard
  │                          over SSH; x-www-browser and www-browser symlink to it)
  ├─ tmux/
  │    ├─ tmux.conf         → /etc/tmux/tmux.conf (mouse, vi copy, yank, popup, renumber)
  │    ├─ popup.sh          → Scratch popup (prefix+s; prefix+e right / q left, narrow)
  │    ├─ clipboard.sh      → Send a selection to every attached client's clipboard
  │    ├─ session-status.sh → Status-right: * before hostname if scratch exists
  │    └─ renumber-sess.sh  → Renumber numeric sessions
  ├─ skills/                → Container skills, assets baked into the image at /etc/agents/skills/
  ├─ .agents/skills/        → Repo skills (auto-discovered by Crush and other tools)
  ├─ skills-lock.json       → vercel-labs/skills manifest (skill sources + hashes)
  ├─ docs/                  → Design notes (not copied into the image)
  └─ .github/workflows/publish.yml → Multi-arch GHCR publish
```

## The `/etc` rule

Files baked into the image sit in `/etc/...`; files the user owns sit in
`/root`. That split is what makes `-v dev-env-home:/root` work: the container
still finds its configs with an empty or foreign home.

| Concern | Where it lives | How it reaches the user |
|---------|----------------|-------------------------|
| Shell startup | `/etc/zsh/zshrc` | copied to `~/.zshrc` only when missing |
| Shell env and aliases | `/etc/zsh/init.zsh` | sourced by `~/.zshrc` |
| Docker env vars in SSH sessions | `/etc/zsh/container-env.zsh` | sourced from `/etc/zsh/zshenv` by every zsh |
| tmux | `/etc/tmux/tmux.conf` | symlinked every start |
| Neovim clipboard provider | `/etc/nvim/plugin/clipboard.lua` | copied to `~/.config/nvim/plugin/` every start |
| lazygit | `/etc/lazygit/config.yml` | symlinked, replacing empty/stale files |
| Crush | `/etc/crush/crush.json` | built-in system config path |
| Crush global prefs | `/etc/crush/AGENTS.md` | `context_paths` in `crush.json` |
| Agent skills | `/etc/agents/skills/` | `CRUSH_SKILLS_DIR` env var |
| Provider API key | `DEEPSEEK_API_KEY` | `docker run -e` env var, expanded from `$DEEPSEEK_API_KEY` in `crush.json` |
| tmux plugins | `/opt/tmux-plugins/` | copied to `~/.tmux/plugins/` |

`sshd` builds a clean environment for each SSH login, so variables supplied with
`docker run -e` or compose `environment:`/`env_file:` do not reach those shells,
or the tmux and Crush processes they start. `/etc/zsh/zshenv` sources
`container-env.zsh`, which copies any value the shell does not already define
out of PID 1's environment. Values the SSH session already has (`TERM`, `PATH`,
`HOME`, and so on) are left alone.

## Runtime customization

Two escape hatches need no rebuild:

- `~/start.sh` is sourced as bash by the entrypoint on every start. Put
  environment setup here (`export CRUSH_NOTIFY_THRESHOLD=60`, extra aliases,
  tool installs).
- `~/crontab` is installed as the root user's crontab on every start, and the
  entrypoint starts `cron` when the file exists. Jobs run with a minimal
  environment, so use absolute paths or set `PATH` in the crontab; redirect
  output since there is no syslog or MTA.
- `~/.zshrc` can be edited directly. The baked template is only copied when the
  file is missing, so edits persist across containers on a volume, and
  `entrypoint.sh` only appends to it when a known-older copy is detected.

## Publishing

`.github/workflows/publish.yml` builds `linux/amd64` + `linux/arm64` with
buildx and pushes to `ghcr.io` on every push to `main` or `dev` (and on manual
dispatch), with `no-cache: true`.

| Branch | Tags |
|--------|------|
| `main` | `latest`, `YYYY.MM.DD` |
| any other | `{branch}`, `{branch}-YYYY.MM.DD` |

A second push on the same day overwrites that day's date tag.
