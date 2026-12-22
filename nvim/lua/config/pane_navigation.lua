local M = {}

-- Inside nested tmux, vim-tmux-navigator still owns the editor edge.
M.use_rex = vim.fn.empty(vim.env.REX_BLOCK) == 0 and vim.fn.empty(vim.env.TMUX) == 1
local directions = { h = "left", j = "down", k = "up", l = "right" }
local tmux_flags = { h = "-L", j = "-D", k = "-U", l = "-R" }

function M.focus_pane(key)
  if M.use_rex then
    local result = vim.system({ "rex", "focus", "-s", vim.env.REX_BLOCK, directions[key] }, { text = true }):wait()
    if result.code ~= 0 then
      vim.notify(result.stderr, vim.log.levels.ERROR)
    end
  else
    vim.fn.jobstart({ "tmux", "select-pane", tmux_flags[key] }, { detach = true })
  end
end

local function move_window(key)
  local win = vim.api.nvim_get_current_win()
  -- The explorer list floats over a sidebar split. Moving outward from the
  -- float with :wincmd can jump back into the file on the opposite side.
  local anchor = vim.w.snacks_layout and vim.api.nvim_win_get_config(win).win
  local sidebar = anchor and vim.w[anchor].snacks_win
  if sidebar and sidebar.position == directions[key] then
    local neighbor = vim.api.nvim_win_call(anchor, function()
      return vim.fn.win_getid(vim.fn.winnr(key))
    end)
    if neighbor == anchor then
      return false
    end
    vim.api.nvim_set_current_win(neighbor)
  else
    vim.cmd.wincmd(key)
  end
  return vim.api.nvim_get_current_win() ~= win
end

-- Keep the plugin's normal mappings (including netrw); extend its four
-- directional commands after the plugin has defined them.
function M.setup_rex()
  for key, direction in pairs(directions) do
    local command = "TmuxNavigate" .. direction:gsub("^%l", string.upper)
    vim.api.nvim_create_user_command(command, function()
      if not move_window(key) then
        M.focus_pane(key)
      end
    end, {})

    local lhs = "<C-" .. key .. ">"
    vim.keymap.set("t", lhs, function()
      -- The fzf plugin sets the filetype; plain `:terminal fzf` doesn't.
      local program = vim.api.nvim_buf_get_name(0):match("//%d+:(%S+)")
      if vim.bo.filetype == "fzf" or (program and vim.fs.basename(program) == "fzf") then
        return lhs
      end
      if vim.b.snacks_terminal and vim.api.nvim_win_get_config(0).relative ~= "" then
        return lhs
      end
      return "<Cmd>" .. command .. "<CR>"
    end, { expr = true, silent = true })
  end
end

return M
