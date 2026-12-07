-- lazy.nvim
local use_rex = require("config.pane_navigation").use_rex

return {
  "folke/snacks.nvim",
  opts = {
    explorer = {
      git_ignored = true, -- Show Git-ignored files
      respect_gitignore = false, -- Don't let Git hide files
    },
    picker = {
      git_ignored = true, -- Show Git-ignored files
      respect_gitignore = false, -- Don't let Git hide files
      win = {
        input = {
          keys = {
            ["<c-y>"] = { "preview_scroll_up", mode = { "i", "n" } },
          },
        },
      },
    },
    terminal = {
      win = {
        height = 0.3,
        -- Use the Rex-aware terminal maps, including when Snacks reopens a split.
        keys = use_rex and { nav_h = false, nav_j = false, nav_k = false, nav_l = false } or nil,
      },
    },
    lazygit = {
      win = {
        style = "float",
        height = 0.9,
        width = 0.9,
      },
    },
    scratch = {
      ft = "markdown",
    },
  },
}
