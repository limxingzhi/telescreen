# 📺 telescreen

A cute, opinionated dev environment in a container. One `docker run` and you get a fully-loaded workspace with all your favorite CLI tools.

![Running Crush in tmux](screenshots/screenshot1%20-%20running%20crush%20in%20tmux.png)

> Crush running inside tmux - just run `crush` and start chatting.

![Neovim in a scratch popup session](screenshots/screenshot2%20-%20running%20nvim%20in%20a%20scratch%20session.png)

> Neovim in a scratch popup session - `prefix+s` opens a scratch workspace on demand.

![Crush and lazygit side by side](screenshots/screenshot3%20-%20running%20crush%20and%20lazygit%20in%20panes.png)

> Crush and lazygit in split panes - `prefix+%` to split vertically, then run `lazygit` in the new pane.

![Four telescreen instances running four different projects side by side](screenshots/screenshot4%20-%20four%20telescreen%20instances%20side%20by%20side.jpg)

> Four isolated telescreen instances, running in parallel side by side — Crush writing a Raycast plugin via a skill, markserve serving telescreen's markdown docs over Tailscale, a webpage snapshot archive served over Tailscale, and n8n workflows authored via MCP — each with tmux inside.

## What's inside

| Tool | Why you'll love it |
|------|--------------------|
| **[Crush](https://github.com/charmbracelet/crush)** | An adorable AI coding assistant that lives in your terminal. Ask it to build, refactor, debug - it just does it. |
| **[starship](https://starship.rs)** | Pretty prompts, sensible defaults, and near-zero shell startup cost. |
| **Tailscale SSH** | Connect from anywhere on your tailnet with `ssh root@my-dev-env`. No SSH keys to manage, no ports to expose, no networking headaches. |
| **Neovim** | The latest release. Auto-fetches a config from a Gist on first start, or mount your own. |
| **tmux** | Persistent sessions with mouse support, vi copy mode, yank-to-clipboard, and a scratch popup. |
| **lazygit** | Git but make it fun. Staging, committing, rebasing, diffing - all from a gorgeous TUI. |
| **Node.js 26 + TypeScript** | `tsc`, `ts-node`, `tsx`, `eslint`, `http-server` and more. |
| **[Bun](https://bun.sh)** | Blazing-fast JavaScript runtime, package manager, bundler, and test runner. |
| **LSP support** | Crush ships with language servers for TypeScript and Bash. |
| **`ms`** | Serve any folder of markdown as a GitHub-styled site in your browser. Frontmatter, mermaid, and code highlighting included. |
| **`nvims`** | Resume a saved Neovim session: fzf-pick one of your layouts and jump straight back in. |
| **ripgrep, fd, fzf, jq** | The holy quaternity of "wait, that was fast." |
| **git** | Obviously. |

## Quick start

```sh
# Build
docker build -t dev-env .

# Run (persists your home directory across restarts)
docker run -it --rm -v dev-env-home:/root dev-env
```

That's it. You're in a zsh shell with everything ready to go.

## Git credentials (optional)

To `git push`/`pull` private repos, mount your SSH key and git config into the container:

```sh
docker run -it --rm \
  -v dev-env-home:/root \
  -v ~/.ssh:/root/.ssh:ro \
  -v ~/.gitconfig:/root/.gitconfig:ro \
  dev-env
```

- **`~/.ssh`** - your SSH key for authenticating with GitHub, GitLab, etc. Mounted read-only so the container can't modify it.
- **`~/.gitconfig`** - your name, email, and any git preferences. Without this, commits will use default/generic values.

Both are optional - the container works fine without them for local-only work.

## SSH from anywhere with Tailscale

No need to manage SSH keys, open ports, or worry about connectivity. Tailscale gives your container a stable identity on your private network and handles auth + encryption automatically.

```sh
docker run -it --rm \
  --cap-add=NET_ADMIN \
  --device /dev/net/tun \
  -v dev-env-home:/root \
  -v tailscale-state:/var/lib/tailscale \
  -e TS_AUTHKEY=tskey-auth-xxxxx \
  -e TS_HOSTNAME=my-dev-env \
  dev-env
```

> Without `--cap-add=NET_ADMIN --device /dev/net/tun`, Tailscale falls back to userspace networking (SSH only, no `ping`).

Then from any device on your tailnet:

```sh
ssh root@my-dev-env
```

State is persisted in the `tailscale-state` volume - omit `TS_AUTHKEY` on subsequent runs.

## Using Crush

Crush uses [DeepSeek](https://api.deepseek.com) directly (no gateway). Pass your
API key as a runtime env var:

```sh
docker run -it --rm -v dev-env-home:/root -e DEEPSEEK_API_KEY=your-key dev-env
```

`crush/crush.json` refers to the key as `$DEEPSEEK_API_KEY`, so Crush resolves it
from the environment on every start and never writes it to disk. Keep it out of
the image and out of a committed file; a shell alias or `direnv` is enough.

Then just run `crush` and start chatting.

### Long-turn notifications

Crush hooks in `/etc/crush/crush.json` watch `TurnStart`/`TurnEnd`. When a turn runs for 8 seconds or longer, `crush/notify/turn-notify.js` fires a desktop notification through OSC 9 (`ESC ] 9 ; message BEL`), which Ghostty renders natively as a Ghostty notification. The same sequence is pushed into the tmux session running Crush, so it also shows on the tmux status line, and the terminal running Ghostty sees it even when another pane is focused.

- Time is measured from `TurnStart`, so permission prompts are included. Time spent waiting for you to type is not.
- The hook writes the sequence to its own stdout, spools it under `~/.local/state/crush-notify/`, and writes it to the Crush pane's tty. On the next prompt in any shell, `drain.js` replays anything spooled for a pane you were not looking at.
- `touch ~/.local/state/crush-notify/disabled` silences it; the hook log lives next to it.
- Tune the threshold with `CRUSH_NOTIFY_THRESHOLD` (seconds) in `~/start.sh`.
- If your Ghostty setup needs it, Ghostty itself can also fire on command finish: set `notify-on-command-finish = always` or `unfocused` in the Ghostty config on the client machine.

Other terminals: kitty and WezTerm read OSC 9; macOS Terminal.app and iTerm2 do not. The OSC sequence is harmless to terminals that ignore it.

How the turn clock, the pid check, and the three delivery paths work: [docs/long-turn-notifications.md](docs/long-turn-notifications.md).

## Neovim config

On first start, the container fetches a config from a [GitHub Gist](https://gist.github.com/limxingzhi/fa3be5045caded9d4e09f2423dbfcec7). If the fetch fails, it falls back to a minimal default. Mount your own to override:

```sh
docker run -it --rm -v ./my-init.lua:/root/.config/nvim/init.lua dev-env
```

## Resuming Neovim sessions with `nvims`

The nvim config uses [toychest.nvim](https://github.com/limxingzhi/toychest.nvim), which saves the current layout with `:Sesw <name>` into `~/.vim_sessions` and restores it with `:Sesr <name>`. `nvims` brings those sessions to the shell: it lists them in fzf and opens the pick with `nvim -S`.

```sh
nvims              # pick a session and open it
nvims --list       # print the session names instead
nvims --dir ./s    # use another session directory
```

Inside the picker, `enter` opens the highlighted session and `ctrl-d` deletes it after a `y/N` confirmation, then stays in the list. Sessions live in `~/.vim_sessions` (override with `$NVIM_SESSIONS_DIR` or `--dir`); with none saved yet, `nvims` points you at `:Sesw`.

## Markdown preview with `ms`

`ms` serves any directory as a browsable markdown site with GitHub styling, syntax-highlighted code, task lists, emoji, and mermaid diagrams. YAML frontmatter is rendered as a table at the top of the page, and folders without an `index.md` fall back to a directory listing. Plain text files (`.txt`, `.log`, `.sh`) are served as `text/plain`, so the browser shows them inline instead of downloading them.

```sh
ms                    # serve the current directory on http://0.0.0.0:3456
ms 8080               # use a different port
ms 8080 127.0.0.1     # bind to localhost only
ms -hd                # include hidden files in directory listings
```

![Markdown docs served by ms](screenshots/screenshot5%20-%20serving%20markdown%20docs%20with%20ms.png)

> Serving telescreen's docs with `ms` over Tailscale - frontmatter becomes a table and mermaid diagrams render right in the browser.

## Runtime customization

Configs live in `/etc/` inside the image so they survive mounts on `/root`. For changes that don't need a rebuild, hook into your persistent home volume:

- `~/start.sh` — sourced as bash by the entrypoint once per container start (exports reach your shell). Good for starting services, setting env vars, or wiring up hosts.
- `~/.zshrc` — your own aliases, functions, and per-shell env (the baked template is only copied when the file is missing). An `.zshrc` still sourcing Oh My Zsh is migrated to the starship template once, with the original kept at `~/.zshrc.pre-starship`.
- Prompt config lives in `/etc/starship/starship.toml` (pointed at by `$STARSHIP_CONFIG`). A `~/.config/starship.toml` is ignored unless you unset `STARSHIP_CONFIG`.

```sh
docker run -it --rm -v ./start.sh:/root/start.sh -v dev-env-home:/root dev-env
```

### Cron schedules

Drop a standard crontab at `~/crontab` and it runs on every container start. The
entrypoint installs it as the root user's crontab and starts `cron` when the
file exists, so schedules survive restarts on your home volume.

```sh
# in ~/crontab
0 * * * * /usr/local/bin/ms /root/docs >/dev/null 2>&1
*/5 * * * * echo "ping" >> /root/cron.log 2>&1
```

Cron runs with a minimal `PATH`, so use absolute paths or set `PATH=` at the top
of your crontab. There is no syslog or MTA in the image, so redirect output or
it is discarded. The container's `TZ` applies to cron, matching the rest of the
shell.

## tmux

### Keybindings

| Shortcut | Action |
|----------|--------|
| `prefix + s` | Open a scratch popup session (toggle) |
| `prefix + e` | Open the scratch popup at 40% width, pinned to the right edge |
| `prefix + q` | Open the scratch popup at 40% width, pinned to the left edge |
| `prefix + h/j/k/l` | Navigate between panes (vi-style) |
| `prefix + [` | Enter vi copy mode (`v` to select, `y` to yank to clipboard) |
| `prefix + =` | Evenly split panes horizontally |
| `prefix + %` | Split pane vertically |
| `prefix + "` | Split pane horizontally |

### Scratch sessions

`prefix + s` opens a scratch tmux session in a popup - a throwaway workspace for quick experiments, running tests, editing notes, etc. `prefix + e` opens the same scratch session in a narrower popup (40% of the terminal width) pinned to the right edge with a one-cell margin, handy as a side panel that leaves the left 60% visible. `prefix + q` does the same on the left edge. (Note: `prefix + q` replaces the default pane-number display.) The scratch is tied to your current session (e.g. session `main` gets `scratch-main`), so it persists across popup toggles. A `*` appears in the status bar (before the hostname) when a scratch session exists. Inside a scratch session, `prefix + s`, `prefix + e`, and `prefix + q` detach from it (closing the popup) instead of nesting another popup.

### Session management with `tat`

The `tat <name>` function switches to a tmux session by name - creating it if it doesn't exist:

- Outside tmux: attaches or creates the session
- Inside tmux: switches clients or creates + switches

Sessions with numeric names are auto-renumbered when created, closed, or renamed.

### Agent-ready sessions with `trun`

`trun <name>` does what `tat` does, but a new session is created with two windows already running:

- Window 1: `crush --continue -y` (resumes the most recent session in yolo mode)
- Window 2: `lazygit`

```sh
trun my-project
```

If the session already exists, `trun` attaches or switches to it just like `tat`.

Each window drops you into a shell when the app exits, so quitting `crush` or `lazygit` leaves the window open.

## Workflows

### Vibe coding with AI review

The core loop: Crush builds the code, lazygit reviews the changes, nvim steps in for manual edits - all inside tmux.

1. Clone a repo and open it in a tmux session: `tat my-project`
2. Run `crush` and describe what you want built
3. Split a pane (`prefix + %`) and run `lazygit` to review diffs, stage, and commit
4. Open `nvim` when you need to hand-edit something, or use the scratch popup (`prefix + s`) for quick notes
5. Long-running side jobs get their own lane: `prefix + e` pops the scratch session in at 40% width on the right edge. Run the dev server and `tailscale serve` there while nvim stays in the background, and close the popup again with `prefix + e`

![Neovim in the background with the dev server and tailscale serve in a right-side popup](screenshots/screenshot6%20-%20dev%20server%20and%20tailscale%20serve%20in%20a%20popup%20while%20nvim%20runs.png)

> Neovim in the background, dev server and `tailscale serve` in the right-edge popup - `prefix + e` tucks a long-running side job into the right 40% of the screen, so it never steals the main task.

### Disposable package maintenance

No local copies of repos on your machine. Clone into the container, do the work, push, destroy the container.

```sh
docker run -it --rm \
  -v dev-env-home:/root \
  -v ~/.ssh:/root/.ssh:ro \
  -v ~/.gitconfig:/root/.gitconfig:ro \
  ghcr.io/limxingzhi/telescreen:latest
```

Clone the package, bump versions, publish, then `docker rm` and it's like you were never there. Home volume persists your shell history and tool configs - not the repos.

### LeetCode practice

Split a pane: nvim on the left for writing solutions, `npx tsx solution.ts` on the right to run them.

```
prefix + %    ← split vertically
nvim          ← left pane
npx tsx foo   ← right pane
```

## docker-compose

```yaml
services:
  workspace:
    image: ghcr.io/limxingzhi/telescreen:latest
    container_name: workspace
    cap_add:
      - NET_ADMIN
    devices:
      - /dev/net/tun:/dev/net/tun
    volumes:
      - dev-home:/root
      - ~/.ssh:/root/.ssh:ro
      - ~/.gitconfig:/root/.gitconfig:ro
      - tailscale-state:/var/lib/tailscale
    environment:
      - TS_AUTHKEY=tskey-auth-keygoeshere
      - TS_HOSTNAME=my-dev-env
      - DEEPSEEK_API_KEY=your-deepseek-api-key

volumes:
  dev-home:
  tailscale-state:
```

Omit `cap_add` and `devices` to fall back to userspace networking (SSH only, no `ping`).

## Handy aliases

Built into every shell:

| Alias | Command |
|-------|---------|
| `n` | `npm` |
| `nr` | `npm run` |
| `tat <name>` | Switch to or create a tmux session by name |
| `trun <name>` | Like `tat`, but a new session opens yolo-mode `crush` and `lazygit` windows |

## Environment Variables

| Variable | Description |
|----------|-------------|
| `TS_AUTHKEY` | Tailscale auth key. Required on first run; optional after that if state is persisted. |
| `TS_HOSTNAME` | Hostname for the Tailscale node (e.g. `my-dev-env` → SSH via `ssh root@my-dev-env`) |
| `DEEPSEEK_API_KEY` | DeepSeek API key for Crush, expanded from `$DEEPSEEK_API_KEY` in `crush.json`. Required for AI features. Get one at [platform.deepseek.com](https://platform.deepseek.com). |

Any variable passed this way is also visible in Tailscale SSH sessions: sshd
starts them with a clean environment, so `/etc/zsh/zshenv` imports the missing
values from PID 1 at shell startup.

## Multi-architecture

Images are built for **linux/amd64** and **linux/arm64** and published to GHCR on every push to `main`.

## Notes

- Designed to be disposable - safe to rebuild anytime
- Two volumes: `/root` (workspace + configs), `/var/lib/tailscale` (Tailscale state)
- Tailscale uses **tun mode** when `/dev/net/tun` is available (requires `--cap-add=NET_ADMIN --device /dev/net/tun`). Falls back to userspace networking otherwise. Netfilter is disabled in tun mode for container compatibility.
- Tailscale SSH requires an [ACL policy](https://login.tailscale.com/admin/acls) allowing SSH access
- Image tags: `latest` + date-based (`YYYY.MM.DD`)
