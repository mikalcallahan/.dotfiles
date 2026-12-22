-- tmux: prefix and configuration
rex.bind("ctrl+space>ctrl+space", "pane.send_key", { key = "ctrl+space" })
rex.bind("ctrl+space>q", "client.config.reload")

-- Sidebar
rex.bind("shift+up", "client.sidebar.toggle")
rex.bind("shift+down", "client.sidebar.toggle")

-- tmux: panes
rex.bind("ctrl+space>v", "pane.split", { direction = "right" })
rex.bind("ctrl+space>shift+v", "pane.split", { direction = "right" })
rex.bind("ctrl+space>h", "pane.split", { direction = "down" })
rex.bind("ctrl+space>shift+h", "pane.split", { direction = "down" })
rex.bind("ctrl+space>z", "pane.zoom")

-- Let Vim, fzf and nested tmux handle Ctrl+h/j/k/l themselves.
local navigation_programs = {
	vi = true,
	vim = true,
	nvim = true,
	lvim = true,
	view = true,
	fzf = true,
	tmux = true,
}
local function handles_navigation(name)
	name = (name or ""):lower():gsub("^%.", ""):gsub("%-wrapped$", "")
	name = name:gsub("^g", ""):gsub("diff$", "")
	return navigation_programs[name] or navigation_programs[(name:gsub("x$", ""))]
end

local function lazygit_has_editor(process)
	-- Lazygit runs its editor in its own foreground process group. Rex may
	-- report only the group leader, even while Neovim owns the terminal.
	if process.name ~= "lazygit" then return false end
	local group = rex.exec({ "ps", "-g", tostring(process.pid), "-o", "stat=,ucomm=" })
	if group and group.ok then
		for row in group.stdout:gmatch("[^\n]+") do
			local state, name = row:match("^%s*(%S+)%s+(.-)%s*$")
			if state and state:find("+", 1, true) and not state:match("^[TXZ]") and handles_navigation(name) then
				return true
			end
		end
	end
	return false
end

for key, direction in pairs({ h = "left", j = "down", k = "up", l = "right" }) do
	rex.bind("ctrl+" .. key, function(ctx)
		local process = rex.block.call("com.superlogical.terminal", "process", { block_id = ctx.block_id })
		if process then
			local foreground = process.foreground
			if foreground and (handles_navigation(foreground.name) or lazygit_has_editor(foreground)) then
				return false
			end
			for _, parent in ipairs(process.ancestors or {}) do
				if handles_navigation(parent.name) then
					return false
				end
			end
		end
		return rex.session.focus_direction({ direction = direction }) ~= nil
	end)
end

rex.bind("ctrl+alt+h", "pane.focus", { direction = "left" })
rex.bind("ctrl+alt+l", "pane.focus", { direction = "right" })
rex.bind("ctrl+alt+k", "pane.focus", { direction = "up" })
rex.bind("ctrl+alt+j", "pane.focus", { direction = "down" })
rex.bind("ctrl+alt+left", "pane.resize", { amount = 5, direction = "left" })
rex.bind("ctrl+alt+right", "pane.resize", { amount = 5, direction = "right" })
rex.bind("ctrl+alt+up", "pane.resize", { amount = 5, direction = "up" })
rex.bind("ctrl+alt+down", "pane.resize", { amount = 5, direction = "down" })
rex.bind("ctrl+space>k", "pane.close")
rex.bind("ctrl+pagedown", "pane.close")
rex.bind("ctrl+alt+pagedown", "pane.close")
rex.bind("ctrl+alt+delete", "pane.close")

-- tmux: tabs
rex.bind("ctrl+space>r", "client.tab.rename")
rex.bind("ctrl+space>c", "client.tab.new")
rex.bind("ctrl+space>x", "client.tab.close")
rex.bind("shift+left", "client.tab.previous")
rex.bind("shift+right", "client.tab.next")
rex.bind("alt+1", "client.tab.goto", { index = 1 })
rex.bind("alt+2", "client.tab.goto", { index = 2 })
rex.bind("alt+3", "client.tab.goto", { index = 3 })
rex.bind("alt+4", "client.tab.goto", { index = 4 })
rex.bind("alt+5", "client.tab.goto", { index = 5 })
rex.bind("alt+6", "client.tab.goto", { index = 6 })
rex.bind("alt+7", "client.tab.goto", { index = 7 })
rex.bind("alt+8", "client.tab.goto", { index = 8 })
rex.bind("alt+9", "client.tab.goto", { index = 9 })

-- tmux: sessions
rex.bind("ctrl+space>shift+c", "session.new")
rex.bind("ctrl+space>shift+x", "session.close")
rex.bind("ctrl+space>shift+r", "session.rename")
rex.bind("ctrl+space>p", "session.previous")
rex.bind("ctrl+space>n", "session.next")
rex.bind("ctrl+space>s", "session.switch")

-- Herdr: move panes
rex.bind("ctrl+alt+shift+h", "pane.move", { direction = "left" })
rex.bind("ctrl+space>shift+j", "pane.move", { direction = "down" })
rex.bind("ctrl+alt+shift+j", "pane.move", { direction = "down" })
rex.bind("ctrl+space>shift+k", "pane.move", { direction = "up" })
rex.bind("ctrl+alt+shift+k", "pane.move", { direction = "up" })
rex.bind("ctrl+space>shift+l", "pane.move", { direction = "right" })
rex.bind("ctrl+alt+shift+l", "pane.move", { direction = "right" })
