#!/usr/bin/env bash
set -euo pipefail

ZSHRC=/root/.zshrc
NVIM_CONFIG_DIR="$HOME/.config/nvim"
NVIM_CONFIG="$NVIM_CONFIG_DIR/init.lua"
TMUX_CONFIG="$HOME/.tmux.conf"
TS_STATE_DIR=/var/lib/tailscale
TS_SOCKET=/var/run/tailscale/tailscaled.sock

# Set timezone if TZ is provided
if [ -n "${TZ:-}" ]; then
    ln -snf /usr/share/zoneinfo/"$TZ" /etc/localtime
    echo "$TZ" > /etc/timezone
fi

# Link lazygit config, replacing an empty file left behind by older images
LG_CONFIG="$HOME/.config/lazygit/config.yml"
mkdir -p "$HOME/.config/lazygit"
if [ -L "$LG_CONFIG" ] && [ ! -e "$LG_CONFIG" ]; then
    rm -f "$LG_CONFIG"
elif [ -f "$LG_CONFIG" ] && [ ! -L "$LG_CONFIG" ] && [ ! -s "$LG_CONFIG" ]; then
    rm -f "$LG_CONFIG"
fi
if [ ! -e "$LG_CONFIG" ]; then
    ln -s /etc/lazygit/config.yml "$LG_CONFIG"
fi

# Bootstrap .zshrc if missing, or migrate one left over from the Oh My Zsh image
# (it sources $ZSH/oh-my-zsh.sh, which no longer exists, and errors every shell)
if [ ! -f "$ZSHRC" ]; then
  cp /etc/zsh/zshrc "$ZSHRC"
elif grep -q 'oh-my-zsh\.sh' "$ZSHRC"; then
  cp "$ZSHRC" "$ZSHRC.pre-starship"
  cp /etc/zsh/zshrc "$ZSHRC"
  echo "migrated ~/.zshrc to the starship template (old one saved at ~/.zshrc.pre-starship)"
fi

# Pre-starship `.zshrc` copies predate the notification drain hook; add it once
if grep -q 'starship init' "$ZSHRC" && ! grep -q 'precmd_crush_notify' "$ZSHRC"; then
    cat >> "$ZSHRC" <<'DRAIN'

# Long Crush turns spool an OSC 9 notification; replay it at the next prompt in
# whichever pane you are looking at (tmux cannot inject escapes into a program)
if [[ -o interactive && -z "${CRUSH_NOTIFY_NO_DRAIN:-}" ]]; then
  precmd_crush_notify() { /etc/crush/notify/drain.js 2>/dev/null }
  precmd_functions+=(precmd_crush_notify)
fi
DRAIN
fi

# Warn instead of silently falling back to a default prompt when starship or
# its config is missing (e.g. a stale image or a volume masking /etc/starship)
if ! command -v starship >/dev/null 2>&1; then
    echo "warn: starship not found, shell will fall back to the default prompt" >&2
elif [ ! -f "${STARSHIP_CONFIG:-/etc/starship/starship.toml}" ]; then
    echo "warn: prompt config ${STARSHIP_CONFIG:-/etc/starship/starship.toml} missing, starship will use its defaults" >&2
fi

# Link tmux config if not present
if [ ! -f "$TMUX_CONFIG" ]; then
    ln -s /etc/tmux/tmux.conf "$TMUX_CONFIG"
# Older config copies predate the passthrough setting the notification hook needs
elif ! grep -q 'allow-passthrough' "$TMUX_CONFIG" 2>/dev/null; then
    printf '\n# Let the Crush notification hook write OSC 9 to the terminal\nset -g allow-passthrough on\n' >> "$TMUX_CONFIG"
fi

# Copy tmux plugins if not present
if [ ! -d /root/.tmux/plugins/tpm ]; then
    mkdir -p /root/.tmux/plugins
    cp -r /opt/tmux-plugins/tpm /root/.tmux/plugins/tpm
    cp -r /opt/tmux-plugins/tmux-yank /root/.tmux/plugins/tmux-yank 2>/dev/null || true
fi

# Ensure Crush config exists in default data path (prevents first-run override)
# Crush keeps its own copy under the data dir, which wins over the baked config.
# Only seed it when missing: Crush writes runtime settings (provider keys,
# recent models) back into this file, so replacing it would drop those.
CRUSH_COPY="$HOME/.local/share/crush/crush.json"
mkdir -p "$(dirname "$CRUSH_COPY")"
if [ ! -s "$CRUSH_COPY" ]; then
    cp /etc/crush/crush.json "$CRUSH_COPY"
else
    # Homes created before an LSP change keep the stale entry (the data-dir copy
    # wins over the baked config). Re-sync the LSPs so a pulled image takes
    # effect without dropping the runtime state Crush writes back into the file.
    node /etc/crush/sync-crush-lsp.js /etc/crush/crush.json "$CRUSH_COPY"
fi

# Start Tailscale if auth key is provided
if [ -n "${TS_AUTHKEY:-}" ]; then
    echo "Starting Tailscale..."
    mkdir -p "$TS_STATE_DIR"
    rm -f "$TS_SOCKET"

    if [ -c /dev/net/tun ]; then
        echo "Starting Tailscale (tun mode)..."
        tailscaled --state="$TS_STATE_DIR/tailscaled.state" \
            --socket="$TS_SOCKET" &>/tmp/tailscaled.log &
    else
        echo "Starting Tailscale (userspace mode)..."
        tailscaled --tun=userspace-networking \
            --state="$TS_STATE_DIR/tailscaled.state" \
            --socket="$TS_SOCKET" &>/tmp/tailscaled.log &
    fi

    # Wait for socket to be ready
    for i in $(seq 1 30); do
        if [ -S "$TS_SOCKET" ]; then
            break
        fi
        sleep 0.5
    done

    if [ ! -S "$TS_SOCKET" ]; then
        echo "ERROR: tailscaled failed to start"
        cat /tmp/tailscaled.log
        exit 1
    fi

    # Build tailscale up args
    TS_ARGS=""
    if [ -n "${TS_HOSTNAME:-}" ]; then
        TS_ARGS="$TS_ARGS --hostname=$TS_HOSTNAME"
    fi
    if [ -c /dev/net/tun ]; then
        TS_ARGS="$TS_ARGS --netfilter-mode=off"
    fi

    echo "Running tailscale up..."
    if ! timeout 30 tailscale up --authkey="$TS_AUTHKEY" $TS_ARGS --ssh --accept-risk=lose-ssh; then
        echo "WARNING: tailscale up failed or timed out"
        echo "tailscaled logs:"
        cat /tmp/tailscaled.log
    else
        if [ -c /dev/net/tun ]; then
            echo "Tailscale connected (tun mode, SSH enabled)"
        else
            echo "Tailscale connected (userspace mode, SSH enabled)"
        fi
    fi
fi


mkdir -p "$NVIM_CONFIG_DIR"
if [ ! -f "$NVIM_CONFIG" ]; then
    cp /etc/nvim/init.lua "$NVIM_CONFIG"
fi

# The clipboard provider is image integration, not user config: refresh it on
# every start so homes created by older images pick up clipboard fixes.
mkdir -p "$NVIM_CONFIG_DIR/plugin"
cp /etc/nvim/plugin/clipboard.lua "$NVIM_CONFIG_DIR/plugin/clipboard.lua"

# Cron: install ~/crontab and start the daemon when the user defines schedules
if [ -f "$HOME/crontab" ]; then
    if crontab "$HOME/crontab"; then
        cron
    else
        echo "warn: ~/crontab failed to install; cron not started" >&2
    fi
fi

# Runtime init hook: source ~/start.sh when present (runs as bash once per container start)
if [ -f "$HOME/start.sh" ]; then
    echo "Running $HOME/start.sh"
    . "$HOME/start.sh" || echo "WARNING: $HOME/start.sh exited non-zero"
fi

# If stdin is a tty, exec into the shell. Otherwise just keep the container alive.
if [ -t 0 ]; then
    exec "$@"
else
    exec "$@" <&0 &
    wait
fi
