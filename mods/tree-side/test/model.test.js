import { test } from "node:test";
import assert from "node:assert/strict";
import { buildTree, urgency } from "../model.js";

const prog = (agent = false) => ({ key: agent ? "claude" : "shell", name: agent ? "Claude Code" : "bash", icon: null, tint: false, agent, shell: !agent });
const tab = (id, extra = {}) => ({ id, index: 1, name: "1", changed_at: null, ...extra });
const space = (id, machine = null, tabs = [tab(`${id}-t`)], extra = {}) => ({ id, name: id, machine, folder: "", branch: null, active: false, status: null, tabs, ...extra });
const agent = (address, sp, status, extra = {}) => ({ address, pane: `p-${address}`, space: sp, tab: `${sp}-t`, status, since: 0, title: address, pane_name: null, program: prog(true), ...extra });
const agentPane = (address, sp, status) => ({ pane: `p-${address}`, terminal: address, tab: `${sp}-t`, title: address, name: null, cwd: "/x", branch: null, status, program: prog(true) });
const shellPane = (address, sp) => ({ pane: `p-${address}`, terminal: address, tab: `${sp}-t`, title: address, name: null, cwd: "/x", branch: null, status: null, program: prog() });
const helper = (address, parent, status = "working") => ({ address, parent, state: "live", name: address, status, program: prog(true) });

const input = (o = {}) => ({
  machines: [{ name: null, layout: "ready" }], spaces: [], panes: [], agents: [], terminals: [],
  focusedTerminal: null, git: {}, collapsedMachines: new Set(), collapsedSpaces: new Set(), ...o,
});
const rowsOf = (tree, id) => tree.groups.flatMap(g => g.spaces).find(s => s.space.id === id);

test("urgency order", () => {
  assert.ok(urgency("blocked") > urgency("done"));
  assert.ok(urgency("done") > urgency("working"));
  assert.ok(urgency("working") > urgency("idle"));
  assert.ok(urgency("idle") > urgency(null));
});

test("groups by machine, local first", () => {
  const t = buildTree(input({
    machines: [{ name: "build-box", layout: "ready" }, { name: null, layout: "ready" }],
    spaces: [space("ci", "build-box"), space("home")],
  }));
  assert.deepEqual(t.groups.map(g => g.label), ["This computer", "build-box"]);
});



test("agents and terminals under space", () => {
  const t = buildTree(input({
    spaces: [space("a")],
    panes: [agentPane("x", "a", "working"), shellPane("s", "a")],
    agents: [agent("x", "a", "working")],
  }));
  const s = rowsOf(t, "a");
  const all = s.rows;
  assert.equal(all.find(r => r.address === "x").kind, "agent");
  assert.equal(all.find(r => r.address === "s").kind, "terminal");
});

test("mod panes are skipped", () => {
  const t = buildTree(input({
    spaces: [space("a")],
    panes: [{ pane: "pm", terminal: null, mod: "files", tab: "a-t", title: "Files" }],
  }));
  const s = rowsOf(t, "a");
  assert.equal(s.rows.length, 0);
});

test("nested helpers", () => {
  const t = buildTree(input({
    spaces: [space("a")],
    panes: [agentPane("x", "a", "working")],
    agents: [agent("x", "a", "working")],
    terminals: [helper("h1", "x"), helper("h2", "h1")],
  }));
  const rows = rowsOf(t, "a").rows;
  assert.deepEqual(rows.map(r => [r.address, r.kind, r.depth]), [["x", "agent", 0], ["h1", "helper", 1], ["h2", "helper", 2]]);
});

test("helper status mapping", () => {
  const t = buildTree(input({
    spaces: [space("a")],
    panes: [agentPane("x", "a", "working")],
    agents: [agent("x", "a", "working")],
    terminals: [helper("h1", "x", "error"), helper("h2", "x", "done")],
  }));
  const rows = rowsOf(t, "a").rows;
  assert.equal(rows.find(r => r.address === "h1").status, "blocked");
  assert.equal(rows.find(r => r.address === "h2").status, "idle");
});

test("orphan helper", () => {
  const t = buildTree(input({
    spaces: [space("a")],
    panes: [agentPane("x", "a", "working")],
    agents: [agent("x", "a", "working")],
    terminals: [helper("h9", "gone"), { ...helper("h8", "x"), state: "exited" }],
  }));
  assert.deepEqual(rowsOf(t, "a").rows.map(r => r.address), ["x"]);
});






test("empty space", () => {
  const t = buildTree(input({ spaces: [space("a")] }));
  const s = rowsOf(t, "a");
  assert.deepEqual(s.rows, []);
});

test("empty world", () => {
  const t = buildTree(input());
  assert.deepEqual(t.agentOrder, []);
  assert.equal(t.groups.length, 1);
});

test("unavailable machine", () => {
  const t = buildTree(input({
    machines: [{ name: null, layout: "ready" }, { name: "build-box", layout: "unavailable" }],
    spaces: [space("ci", "build-box")],
  }));
  const g = t.groups.find(g => g.machine === "build-box");
  assert.equal(g.state, "unavailable");
  assert.equal(g.spaces.length, 1);
});

test("space on unlisted machine still shows", () => {
  const t = buildTree(input({ spaces: [space("ci", "elsewhere")] }));
  assert.equal(t.groups.find(g => g.machine === "elsewhere").spaces.length, 1);
});

test("machine counts", () => {
  const t = buildTree(input({
    spaces: [space("a")],
    panes: [agentPane("x", "a", "working"), agentPane("y", "a", "blocked")],
    agents: [agent("x", "a", "working"), agent("y", "a", "blocked")],
  }));
  assert.equal(t.groups[0].working, 1);
  assert.equal(t.groups[0].blocked, 1);
});

test("collapsed machine flag and git passthrough", () => {
  const t = buildTree(input({ spaces: [space("a")], collapsedMachines: new Set(["local"]), git: { a: { branch: "main" } } }));
  assert.equal(t.groups[0].collapsed, true);
  assert.equal(t.groups[0].spaces[0].git.branch, "main");
});

test("shell title user@host falls back to program name", () => {
  const t = buildTree(input({ spaces: [space("a")], panes: [{ ...shellPane("s", "a"), title: "me@host:~/x" }] }));
  assert.equal(rowsOf(t, "a").rows[0].title, "bash");
});

test("spaces keep Herdr order, never by activity", () => {
  const t = buildTree(input({
    spaces: [space("a"), space("b")],
    panes: [agentPane("x", "a", "idle"), agentPane("y", "b", "blocked")],
    agents: [agent("x", "a", "idle"), agent("y", "b", "blocked")],
  }));
  assert.deepEqual(t.spaceOrder, ["a", "b"]);
});

test("rows keep pane order, never by activity", () => {
  const t = buildTree(input({
    spaces: [space("a")],
    panes: [agentPane("q", "a", "idle"), agentPane("w", "a", "blocked")],
    agents: [agent("q", "a", "idle"), agent("w", "a", "blocked")],
  }));
  assert.deepEqual(rowsOf(t, "a").rows.map(r => r.address), ["q", "w"]);
});


test("agentOrder follows tree", () => {
  const t = buildTree(input({
    spaces: [space("a"), space("b")],
    panes: [agentPane("q", "a", "idle"), agentPane("w", "a", "working"), agentPane("z", "b", "blocked")],
    agents: [agent("q", "a", "idle"), agent("w", "a", "working"), agent("z", "b", "blocked")],
  }));
  assert.deepEqual(t.agentOrder, ["q", "w", "z"]);
});

test("space needs input when any agent or helper is blocked", () => {
  const t = buildTree(input({
    spaces: [space("a"), space("b")],
    panes: [agentPane("x", "a", "working"), agentPane("y", "b", "idle")],
    agents: [agent("x", "a", "working"), agent("y", "b", "idle")],
    terminals: [helper("h", "x", "error")],
  }));
  assert.equal(rowsOf(t, "a").needsInput, 1);
  assert.equal(rowsOf(t, "b").needsInput, 0);
});

test("nothing folds by itself: shells and idle agents all stay in rows", () => {
  const t = buildTree(input({
    spaces: [space("a")],
    panes: [agentPane("idle1", "a", "idle"), shellPane("sh", "a")],
    agents: [agent("idle1", "a", "idle")],
  }));
  const s = rowsOf(t, "a");
  assert.deepEqual(s.rows.map(r => r.address), ["idle1", "sh"]);
  assert.equal("quiet" in s, false);
});

test("rows carry their pane's branch, null when none", () => {
  const t = buildTree(input({
    spaces: [space("a")],
    panes: [{ ...agentPane("x", "a", "working"), branch: "feature/login" }, shellPane("s", "a")],
    agents: [agent("x", "a", "working")],
  }));
  const rows = rowsOf(t, "a").rows;
  assert.equal(rows.find(r => r.address === "x").branch, "feature/login");
  assert.equal(rows.find(r => r.address === "s").branch, null);
});

test("attention lists every blocked or done agent and helper, with its space", () => {
  const t = buildTree(input({
    machines: [{ name: null, layout: "ready" }, { name: "box", layout: "ready" }],
    spaces: [space("a"), space("b", "box")],
    panes: [agentPane("x", "a", "working"), agentPane("y", "b", "blocked"), agentPane("z", "a", "done")],
    agents: [agent("x", "a", "working"), agent("y", "b", "blocked"), agent("z", "a", "done")],
    terminals: [helper("h", "x", "error")],
    collapsedMachines: new Set(["box"]),
  }));
  assert.deepEqual(t.attention.map(a => [a.row.address, a.space.id]), [["h", "a"], ["z", "a"], ["y", "b"]]);
});

test("attention is empty when nothing is blocked or done", () => {
  const t = buildTree(input({ spaces: [space("a")], panes: [agentPane("x", "a", "idle")], agents: [agent("x", "a", "idle")] }));
  assert.deepEqual(t.attention, []);
});

test("collapsed space keeps its rows for attention but is flagged", () => {
  const t = buildTree(input({
    spaces: [space("a"), space("b")],
    panes: [agentPane("x", "a", "blocked")],
    agents: [agent("x", "a", "blocked")],
    collapsedSpaces: new Set(["a"]),
  }));
  assert.equal(rowsOf(t, "a").collapsed, true);
  assert.equal(rowsOf(t, "b").collapsed, false);
  assert.deepEqual(t.attention.map(a => a.row.address), ["x"]);
});

test("spaces with several tabs group rows by tab, in tab order", () => {
  const t = buildTree(input({
    spaces: [space("a", null, [tab("a-t", { name: "review", active: true }), tab("a-u", { index: 2, name: "deploy", active: false })])],
    panes: [agentPane("x", "a", "done"), { ...shellPane("d", "a"), tab: "a-u" }, shellPane("s", "a"), { ...shellPane("e", "a"), tab: "a-u" }],
    agents: [agent("x", "a", "done")],
  }));
  const n = rowsOf(t, "a");
  assert.deepEqual(n.tabGroups.map(g => [g.tab.name, g.grouped, g.rows.map(r => r.address)]),
    [["review", true, ["x", "s"]], ["deploy", true, ["d", "e"]]]);
  assert.equal("collapsed" in n.tabGroups[0], false);
});

test("single-tab spaces have no tab groups", () => {
  const t = buildTree(input({ spaces: [space("a")], panes: [shellPane("s", "a")] }));
  assert.equal(rowsOf(t, "a").tabGroups, null);
});

test("tab labels: own name, else first agent's title, else program and folder", () => {
  const t = buildTree(input({
    spaces: [space("a", null, [
      tab("a-t", { index: 1, named: false }),
      tab("a-u", { index: 2, named: false }),
      tab("a-v", { index: 3, named: true, name: "deploy" })])],
    panes: [shellPane("s", "a"), { ...agentPane("x", "a", "idle"), title: "Fix login" },
      { ...shellPane("d", "a"), tab: "a-u", cwd: "/home/me/code/shop" }, { ...shellPane("e", "a"), tab: "a-v" }],
    agents: [{ ...agent("x", "a", "idle"), title: "Fix login" }],
  }));
  assert.deepEqual(rowsOf(t, "a").tabGroups.map(g => g.label), ["1 · Fix login", "2 · bash · shop", "deploy"]);
});

test("a tab with a single pane is not grouped", () => {
  const t = buildTree(input({
    spaces: [space("a", null, [tab("a-t", { index: 1 }), tab("a-u", { index: 2 })])],
    panes: [agentPane("x", "a", "idle"), shellPane("s", "a"), { ...shellPane("d", "a"), tab: "a-u" }],
    agents: [agent("x", "a", "idle")],
    terminals: [helper("h", "d")],
  }));
  assert.deepEqual(rowsOf(t, "a").tabGroups.map(g => g.grouped), [true, false]);
});

const helperWorld = (o = {}) => input({
  spaces: [space("a")],
  panes: [agentPane("x", "a", "working")],
  agents: [agent("x", "a", "working")],
  terminals: [helper("h1", "x", "working"), helper("h2", "h1", "idle")],
  ...o,
});

test("helpers shown by default; agent row knows it has helpers", () => {
  const n = rowsOf(buildTree(helperWorld()), "a");
  assert.deepEqual(n.rows.map(r => r.address), ["x", "h1", "h2"]);
  assert.equal(n.rows[0].helperCount, 2);
  assert.equal(n.rows[0].helpersFolded, false);
});

test("helpers option 'folded' hides them; a per-agent choice wins", () => {
  const folded = rowsOf(buildTree(helperWorld({ helpersDefault: "folded" })), "a");
  assert.deepEqual(folded.rows.map(r => r.address), ["x"]);
  assert.equal(folded.rows[0].helpersFolded, true);
  const opened = rowsOf(buildTree(helperWorld({ helpersDefault: "folded", helperChoices: { x: false } })), "a");
  assert.deepEqual(opened.rows.map(r => r.address), ["x", "h1", "h2"]);
  const closed = rowsOf(buildTree(helperWorld({ helperChoices: { x: true } })), "a");
  assert.deepEqual(closed.rows.map(r => r.address), ["x"]);
});

test("a helper that needs you always shows, and stays in attention", () => {
  const t = buildTree(helperWorld({ helperChoices: { x: true }, terminals: [helper("h1", "x", "error"), helper("h2", "x", "idle")] }));
  assert.deepEqual(rowsOf(t, "a").rows.map(r => r.address), ["x", "h1"]);
  assert.deepEqual(t.attention.map(a => a.row.address), ["h1"]);
});

test("pinned agents are marked, not moved", () => {
  const t = buildTree(input({
    spaces: [space("a")],
    panes: [agentPane("x", "a", "idle"), agentPane("y", "a", "idle")],
    agents: [agent("x", "a", "idle"), agent("y", "a", "idle", { pinned: true })],
  }));
  assert.deepEqual(rowsOf(t, "a").rows.map(r => [r.address, r.pinned]), [["x", false], ["y", true]]);
});
