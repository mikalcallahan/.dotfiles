"""Run with python3 nvim/tests/rex_navigation.py against the local Rex server."""

import json
import os
from pathlib import Path
import subprocess
import tempfile
import time


def run(*args):
    result = subprocess.run(args, capture_output=True, text=True, check=True, timeout=15)
    # nvim --remote-expr can print its result on stderr.
    return (result.stdout + result.stderr).strip()


def expect(read, expected):
    deadline = time.monotonic() + 5
    while (actual := read()) != expected:
        if time.monotonic() >= deadline:
            raise AssertionError(f"expected {expected!r}, got {actual!r}")
        time.sleep(0.03)


def check_explorer(nvim, focused, editor, neighbor, side):
    outward, inward = ("Left", "Right") if side == "left" else ("Right", "Left")
    nvim('luaeval("Snacks.explorer({layout={layout={position=_A}}}) ~= nil", ' + json.dumps(side) + ')')
    expect(lambda: nvim("&filetype"), "snacks_picker_list")
    explorer = nvim("win_getid()")
    try:
        nvim(f"execute('TmuxNavigate{inward}')")
        assert nvim("win_getid()") != explorer and focused() == editor
        nvim(f"execute('TmuxNavigate{outward}')")
        assert nvim("win_getid()") == explorer and focused() == editor
        nvim(f"execute('TmuxNavigate{outward}')")
        expect(focused, neighbor)
        assert nvim("win_getid()") == explorer
        print(f"PASS {side} explorer: file -> sidebar -> neighboring Rex pane")
    finally:
        nvim("""execute("lua Snacks.picker.get({source='explorer'})[1]:close()")""")


def check(session, editor, socket):
    def rex(*args):
        return run("rex", *args, "-s", session)

    def focused():
        return json.loads(run("rex", "session", "inspect", session, "--json"))["windows"][0]["focused_block_id"]

    def nvim(expr):
        return run("nvim", "--server", socket, "--remote-expr", expr)

    expect(socket.is_socket, True)
    neighbor = json.loads(run(
        "rex", "split", "-s", session, "-b", editor, "--focus=false", "--json", "--shell=none", "--", "/bin/sh",
    ))["block_ids"][0]
    for key, reverse, side in [("h", "l", "left"), ("j", "k", "below"), ("k", "j", "above"), ("l", "h", "right")]:
        rex("move", neighbor, side, editor)
        rex("focus", editor)
        split = "vsplit" if key in "hl" else "split"
        nvim(f"execute('only | {split} | wincmd {reverse.upper()}')")
        target = nvim(f"win_getid(winnr('{key}'))")
        assert nvim("win_getid()") != target

        rex("send-key", "-b", editor, f"ctrl+{key}")
        expect(lambda: nvim("win_getid()"), target)
        assert focused() == editor
        rex("send-key", "-b", editor, f"ctrl+{key}")
        expect(focused, neighbor)
        rex("send-key", "-b", neighbor, f"ctrl+{reverse}")
        expect(focused, editor)
        assert nvim("win_getid()") == target
        print(f"PASS Ctrl+{key}: Neovim split, Rex {side}, return with Ctrl+{reverse}")
        if key in "hl":
            nvim("execute('only')")
            check_explorer(nvim, focused, editor, neighbor, side)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="rex-nav-") as tmp:
        socket = Path(tmp) / "n.sock"
        env = ["--env", "PATH", "--env", f"XDG_STATE_HOME={tmp}/state", "--env", f"XDG_CACHE_HOME={tmp}/cache"]
        if os.environ.get("REX_SERVER"):
            env += ["--env", "REX_SERVER"]
        fixture = json.loads(run(
            "rex", "new", "navigation-test", "-c", tmp, "--keep-open", "--shell=none", *env, "--json", "--",
            "/usr/bin/env", "-u", "TMUX", "-u", "TMUX_PANE", "nvim", "-i", "NONE", "-n", "--listen", socket, "split.txt",
        ))
        session = fixture["session_id"]
        editor = fixture["initial_windows"][0]["block_ids"][0]
        try:
            check(session, editor, socket)
        finally:
            try:
                if socket.is_socket():
                    run("nvim", "--server", socket, "--remote-send", "<Esc>:qall!<CR>")
                    run("rex", "wait", "-s", session, "--for", "5s", editor)
            finally:
                run("rex", "kill", session)
