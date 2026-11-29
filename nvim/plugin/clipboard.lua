if vim.g.clipboard == nil then
  local osc52 = require('vim.ui.clipboard.osc52')
  local in_tmux = vim.env.TMUX ~= nil and vim.fn.executable('tmux') == 1
  local tmux_copy = '/etc/tmux/clipboard.sh'
  local use_tmux_copy = in_tmux and vim.fn.executable(tmux_copy) == 1

  -- Neovim only writes OSC 52 to the client that displays the pane. A pane in
  -- a popup (or behind another tmux) never reaches the terminal, so hand the
  -- text to tmux, which writes it to every attached client.
  local function copy(reg)
    local fallback = osc52.copy(reg)
    return function(lines)
      local ok = pcall(vim.fn.system, { tmux_copy }, table.concat(lines, '\n'))
      if not ok or vim.v.shell_error ~= 0 then
        fallback(lines)
      end
    end
  end

  vim.g.clipboard = {
    name = use_tmux_copy and 'tmux' or 'OSC 52',
    copy = use_tmux_copy and {
      ['+'] = copy('+'),
      ['*'] = copy('+'),
    } or {
      ['+'] = osc52.copy('+'),
      ['*'] = osc52.copy('+'),
    },
    paste = in_tmux and {
      ['+'] = { 'tmux', 'save-buffer', '-' },
      ['*'] = { 'tmux', 'save-buffer', '-' },
    } or {
      ['+'] = osc52.paste('+'),
      ['*'] = osc52.paste('*'),
    },
  }
end
