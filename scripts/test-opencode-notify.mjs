import assert from "node:assert/strict";
import childProcess from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { EventEmitter } from "node:events";
import { registerHooks, syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

// OpenCode supplies Solid at runtime. Drive its reactive effects explicitly in
// this standalone harness so route/tab changes can be tested without a renderer.
const effects = new Set();
globalThis.__notificationTestEffects = effects;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "solid-js") return {
      url: "data:text/javascript," + encodeURIComponent(
        `export function createEffect(fn) { globalThis.__notificationTestEffects.add(fn); fn(); }
         export function createSignal(value) {
           return [() => value, next => { value = next; for (const fn of globalThis.__notificationTestEffects) fn(); }];
         }`),
      shortCircuit: true,
    };
    return nextResolve(specifier, context);
  },
});
const temporary = mkdtempSync(join(tmpdir(), "opencode-notify-test-"));
process.env.XDG_STATE_HOME = temporary;
process.on("exit", () => rmSync(temporary, { recursive: true, force: true }));

// Exercise V2 event handling without spawning desktop notifications.
const calls = [];
childProcess.execFile = (_file, args, _options, callback) => {
  calls.push(args);
  callback();
};
syncBuiltinESMExports();
process.env.TMUX = "/test/tmux/socket,123,0";
process.env.TMUX_PANE = "%7";

const { default: server } = await import("../opencode/plugins/tmux-ai-status/index.js");
const { default: plugin } = await import("../opencode/plugins/tmux-ai-status/tui.js");
assert.equal(server.id, "tmux-ai-status");
assert.equal(typeof server.setup, "function");

const sessions = new Map([
  ["root", { location: { directory: "/work/project" } }],
  ["existing-child", { parentID: "root" }],
]);
let listener;
let unsubscribed = false;
let route = { type: "session", sessionID: "root" };
let tabs = [];
const context = {
  location: { directory: "/work/project" },
  data: {
    listen(callback) {
      listener = callback;
      return () => { unsubscribed = true; };
    },
    session: {
      get: (id) => sessions.get(id),
      root: (id) => sessions.get(id)?.parentID || id,
    },
  },
  ui: {
    slot({ render }) {
      render();
      return () => effects.clear();
    },
    router: { current: () => route },
    tabs: { enabled: () => true, list: () => tabs },
  },
};
const cleanup = plugin.setup(context);
const visibility = () => {
  const directory = join(temporary, "agent-notify");
  const files = readdirSync(directory).filter((name) => name.startsWith("client-") && name.endsWith(".json"));
  assert.equal(files.length, 1);
  return JSON.parse(readFileSync(join(directory, files[0]), "utf8"));
};
assert.equal(visibility().pid, process.pid);
assert.equal(visibility().context.session_id, "root");
assert.equal(visibility().context.pane, "%7");
assert.equal(visibility().context.server_pid, "123");
route = { type: "session", sessionID: "existing-child" };
for (const effect of effects) effect();
assert.equal(visibility().context.session_id, "root", "child sessions publish their root");
route = { type: "session", sessionID: "other" };
for (const effect of effects) effect();
assert.equal(visibility().context.session_id, "other", "switching tabs updates visibility");
route = { type: "session", sessionID: "root" };
for (const effect of effects) effect();
const event = (type, data) => listener({ details: { type, data } });
const flush = () => new Promise((resolve) => setImmediate(resolve));
const expected = (action, message) => [
  "--agent", "opencode", "--session-id", "root", "--cwd", "/work/project",
  "--pane", "%7", "--socket", "/test/tmux/socket", "--", action, message,
];
const start = () => event("session.execution.started", { sessionID: "root" });
const finish = () => event("session.execution.succeeded", { sessionID: "root" });

start();
event("session.step.started", { sessionID: "root", assistantMessageID: "message-1" });
event("session.text.started", { sessionID: "root", assistantMessageID: "message-1", ordinal: 0 });
event("session.text.delta", { sessionID: "root", assistantMessageID: "message-1", ordinal: 0, delta: "Fixed " });
event("session.text.delta", { sessionID: "root", assistantMessageID: "message-1", ordinal: 0, delta: "the **bug**." });
// Final snapshots replace deltas rather than duplicating the response.
event("session.text.ended", { sessionID: "root", assistantMessageID: "message-1", ordinal: 0, text: "Fixed the **bug**." });
finish();
finish();
event("session.idle", { sessionID: "root" });
await flush();
assert.deepEqual(calls.splice(0), [expected("clear", ""), expected("complete", "Fixed the bug.")]);

event("session.created", { sessionID: "child", parentID: "root" });
event("session.execution.started", { sessionID: "child" });
event("permission.asked", { sessionID: "child", action: "shell" });
event("permission.replied", { sessionID: "child" });
event("form.created", { form: { sessionID: "existing-child", title: "Question", fields: [{ description: "Which **environment**?" }] } });
event("form.cancelled", { sessionID: "existing-child" });
event("session.execution.succeeded", { sessionID: "child" });
await flush();
assert.deepEqual(calls.splice(0), [
  expected("attention", "Permission required: shell"), expected("clear", ""),
  expected("attention", "Which environment?"), expected("clear", ""),
]);

start();
event("session.execution.failed", { sessionID: "root", error: { type: "network", message: "Connection\0failed" } });
finish();
await flush();
assert.deepEqual(calls.splice(0), [expected("clear", ""), expected("error", "Connection failed")]);

start();
event("session.execution.interrupted", { sessionID: "root", reason: "user" });
finish();
await flush();
assert.deepEqual(calls.splice(0), [expected("clear", ""), expected("clear", "")]);

// Shared-server events from other panes must not notify this terminal.
event("session.execution.started", { sessionID: "other" });
event("permission.asked", { sessionID: "other", action: "edit" });
event("form.created", { form: { sessionID: "global", title: "Login" } });
event("session.execution.succeeded", { sessionID: "other" });
await flush();
assert.deepEqual(calls.splice(0), []);

// Open background tabs continue to notify; only the final model step is shown.
route = { type: "home" };
for (const effect of effects) effect();
assert.equal(visibility().context.session_id, "", "home does not mark persisted tabs as viewed");
tabs = [{ sessionID: "root" }];
start();
event("session.text.ended", { sessionID: "root", assistantMessageID: "old", ordinal: 0, text: "Let me check." });
event("session.step.started", { sessionID: "root", assistantMessageID: "new" });
event("session.text.ended", { sessionID: "root", assistantMessageID: "new", ordinal: 1, text: "All checks passed." });
event("session.text.ended", { sessionID: "root", assistantMessageID: "new", ordinal: 0, text: "**Done.**" });
finish();
await flush();
assert.deepEqual(calls.splice(0), [expected("clear", ""), expected("complete", "Done. All checks passed.")]);

// Reload mid-execution can still capture subsequent text and completion.
event("session.text.delta", { sessionID: "root", assistantMessageID: "resumed", ordinal: 0, delta: "Resumed." });
finish();
await flush();
assert.deepEqual(calls.splice(0), [expected("complete", "Resumed.")]);

start();
cleanup();
await flush();
assert.equal(unsubscribed, true);
assert.deepEqual(calls, [], "cleanup cancels queued notifications");
assert.deepEqual(readdirSync(join(temporary, "agent-notify")), [], "cleanup removes client visibility");
delete process.env.TMUX;
delete process.env.TMUX_PANE;
process.env.TERM_PROGRAM = "rex";
process.env.REX_BLOCK = "block:one";
context.renderer = Object.assign(new EventEmitter(), { keyInput: new EventEmitter() });
route = { type: "session", sessionID: "other" };
tabs = [{ sessionID: "root" }];
const stopRex = plugin.setup(context);
assert.equal(visibility().context.session_id, "other");
assert.deepEqual(visibility().context.rex_tabs, ["root"]);
assert.equal(visibility().context.rex_block, "block:one");
context.renderer.emit("focus");
context.renderer.keyInput.emit("keypress");
await flush();
assert.equal(visibility().context.rex_focused, true);
assert.deepEqual(calls.splice(0).map(args => [args[3],args.at(-2)]), [["other","clear"]]);
const clicked = new Promise((resolve) => {
  context.ui.tabs.focus = sessionID => {
    route = { type: "session", sessionID };
    for (const effect of effects) effect();
    resolve(sessionID);
  };
});
const request = join(temporary, "agent-notify", `focus-${process.pid}.json`);
writeFileSync(`${request}.tmp`, JSON.stringify("root"));
renameSync(`${request}.tmp`, request);
const timeout = setTimeout(() => assert.fail("missing tab focus"), 2000);
assert.equal(await clicked, "root");
clearTimeout(timeout);
await flush();
assert.deepEqual(calls.splice(0).map(args => [args[3],args.at(-2)]), [["root","clear"]]);
context.renderer.emit("blur");
route = { type: "session", sessionID: "other" };
for (const effect of effects) effect();
await flush();
assert.deepEqual(calls, []);
// A Rex client can become the delivery owner after the last text event.
event("session.execution.succeeded", { sessionID: "other" });
await flush();
assert.deepEqual(calls.splice(0).map(args => [args[3], args.at(-2)]), [["other", "complete"]]);
context.renderer.emit("focus");
await flush();
assert.deepEqual(calls.splice(0).map(args => args[3]), ["other"]);
tabs = [];
for (const effect of effects) effect();
assert.deepEqual(visibility().context.rex_tabs, [], "closed Rex tabs stop participating in delivery");
stopRex();
assert.equal(context.renderer.listenerCount("focus"), 0);
assert.equal(context.renderer.keyInput.listenerCount("keypress"), 0);
console.log("OpenCode V2 notification tests passed (previews, child attention, errors, interruptions, pane isolation, tabs, visibility, cleanup).");
