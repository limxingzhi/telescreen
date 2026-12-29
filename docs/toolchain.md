# Toolchain and script conventions

## What ships in the image

Base is `node:26-bookworm` with: neovim, tmux (+ TPM and tmux-yank), lazygit,
TypeScript, Bun, starship, Crush, and Tailscale for SSH. Neovim's config
is fetched from a Gist at first start (fallback: `/etc/nvim/init.lua`).

Three helper CLIs sit in `/usr/local/bin`: `ms` serves a folder of markdown over
HTTP, and `nvims` picks a saved Neovim session from `~/.vim_sessions` (the files
toychest.nvim manages) with fzf and opens it with `nvim -S`. `xdg-open` is the
image's browser opener: there is no display in the container, so it copies the
URL to the host clipboard over SSH (see
[gotchas.md](gotchas.md#opening-links-over-ssh)) instead of launching a browser.
`x-www-browser` and `www-browser` symlink to it.

Versions of the pinned tools (Neovim, lazygit, Crush, Tailscale,
starship, Bun) live as `ARG`s in the `Dockerfile`; check for upstream releases
with the `check-versions` skill.

## Build and run

| Action | Command |
|--------|---------|
| Build | `docker build -t telescreen .` |
| Run | `docker run -it --rm telescreen` |
| Persistent home | `docker run -it --rm -v dev-env-home:/root telescreen` |
| Timezone | `-e TZ=America/New_York` |
| Crush | `-e DEEPSEEK_API_KEY=your-key` |
| Multi-arch | `docker buildx build --platform linux/amd64,linux/arm64 -t telescreen .` |

Tailscale SSH needs three things that Docker cannot grant on its own:

```sh
docker run -it --rm \
  --cap-add=NET_ADMIN --device /dev/net/tun \
  -v tailscale-state:/var/lib/tailscale \
  -e TS_AUTHKEY=tskey-auth-xxx -e TS_HOSTNAME=my-dev-env \
  telescreen
```

plus an ACL policy in the Tailscale admin console allowing SSH.

## Testing

There is no lint step and no test framework. Verify changes with `docker build`
and, where the change is exercised by a test file, run it directly:

```sh
node --test scripts/test-crush-notify.js
```

Tests sit next to their script (`foo.js` + `foo.test.js`) and use `node --test`.

## Language rules

Prefer JavaScript for scripts. New scripts under `scripts/`, `crush/`, and
`.agents/skills/` are `.js` run with `node`; ESM is fine, and `check-versions.ts`
already runs via `tsx`, so existing `.ts` stays as is.

Shell stays for shell config (`zshrc`, `entrypoint.sh`, `init.zsh`,
`tmux/*.sh`), line-level glue such as a `precmd` hook calling a script, and
small CLIs that mostly orchestrate other tools (`scripts/nvims` wraps fzf and
nvim). Use JS when the script carries real logic or needs tests.

Do not add Python: the runtime already ships Node 26 and the repo has no Python
tooling.
