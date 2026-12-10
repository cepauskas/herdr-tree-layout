// The tree: machine → space → agents/terminals → helpers, in Herdr's own order.
// Nothing moves because of activity: status shows as marks, never as position.
// Pure: no herdr or gpui imports, so Node can test it.

const RANK = { blocked: 4, done: 3, working: 2, idle: 1 };
export const urgency = status => RANK[status] ?? 0;
export const mostUrgent = list => list.reduce((top, s) => (urgency(s) > urgency(top) ? s : top), null);

// A shell's own title is usually "user@host:path": the program name says more.
const terminalTitle = p => (!p.title || /@|^[~/]/.test(p.title) ? p.program?.name || p.title : p.title);

// A tab's name: the one someone gave it, else "N · " + what's in it: its first agent's
// title, else its first terminal's program and folder.
const folderName = cwd => (cwd ?? "").replace(/\/+$/, "").split("/").pop() || "~";
function tabLabel(tab, families) {
  if (tab.named) return tab.name;
  const lead = families.find(f => f.row.kind === "agent")?.row ?? families[0]?.row;
  if (!lead) return `Tab ${tab.index}`;
  const what = lead.kind === "agent" ? lead.title : `${lead.program?.name ?? lead.title} · ${folderName(lead.cwd)}`;
  return `${tab.index} · ${what}`;
}

export const machineKey = machine => machine ?? "local";

// Helper status as the core reports it, in the app's words.
const helperStatus = s => (s === "error" ? "blocked" : s === "done" ? "idle" : s ?? null);

export function buildTree(input) {
  const { machines, spaces, panes, agents, terminals, focusedTerminal, git, collapsedMachines, collapsedSpaces = new Set(),
    helpersDefault = "show", helperChoices = {} } = input;
  const agentBy = new Map(agents.map(a => [a.address, a]));

  const kids = new Map();
  for (const k of terminals) {
    if (!k.parent || k.state !== "live") continue;
    if (!kids.has(k.parent)) kids.set(k.parent, []);
    kids.get(k.parent).push(k);
  }
  const helpersOf = (address, depth, seen = new Set()) => (kids.get(address) ?? []).flatMap(k => {
    if (seen.has(k.address)) return [];
    seen.add(k.address);
    const row = { kind: "helper", address: k.address, title: k.name || k.template || k.program?.name || k.address,
      status: agentBy.get(k.address)?.status ?? helperStatus(k.status), depth, pane: null, tab: null,
      focused: k.address === focusedTerminal, program: k.program ?? null };
    return [row, ...helpersOf(k.address, depth + 1, seen)];
  });

  const tabToSpace = new Map();
  for (const s of spaces) for (const t of s.tabs) tabToSpace.set(t.id, s.id);

  const bySpace = new Map(spaces.map(s => [s.id, []]));
  for (const p of panes) {
    if (!p.terminal) continue;
    const sid = tabToSpace.get(p.tab);
    if (!bySpace.has(sid)) continue;
    const a = agentBy.get(p.terminal);
    const top = a
      ? { kind: "agent", address: a.address, title: a.pane_name || a.title, status: a.status, since: a.since }
      : { kind: "terminal", address: p.terminal, title: p.name || terminalTitle(p), status: p.status ?? null, since: null };
    const helpers = helpersOf(top.address, 1);
    // Helpers fold per agent (the person's choice, else the layout's Helpers option);
    // a helper that needs the person shows anyway.
    const helpersFolded = helpers.length > 0 && (helperChoices[top.address] ?? helpersDefault === "folded");
    const row = { ...top, depth: 0, pane: p.pane, tab: p.tab, branch: p.branch ?? null, cwd: p.cwd ?? null,
      focused: p.terminal === focusedTerminal, program: a?.program ?? p.program ?? null,
      pinned: a?.pinned ?? false, helperCount: helpers.length, helpersFolded };
    const visible = helpersFolded ? helpers.filter(h => h.status === "blocked") : helpers;
    bySpace.get(sid).push({ row, helpers, shown: [row, ...visible], all: [row, ...helpers] });
  }

  const spaceNodes = spaces.map(space => {
    const families = bySpace.get(space.id);
    const famStatus = f => mostUrgent([f.row.status, ...f.helpers.map(h => h.status)]);
    const status = mostUrgent([space.status, ...families.map(famStatus)]);
    const needsInput = families.flatMap(f => [f.row, ...f.helpers]).filter(r => r.status === "blocked").length;
    return {
      space, git: git[space.id] ?? null, status, needsInput,
      collapsed: collapsedSpaces.has(space.id),
      // Several tabs: rows grouped under each tab, in tab order. One tab: no grouping.
      tabGroups: space.tabs.length > 1
        ? space.tabs.map(tab => {
            const mine = families.filter(f => f.row.tab === tab.id);
            // Grouped (drawn on one band) only with more than one pane; helpers don't count.
            return { tab, label: tabLabel(tab, mine), grouped: mine.length > 1,
              rows: mine.flatMap(f => f.shown) };
          })
        : null,
      rows: families.flatMap(f => f.shown),
      families,
    };
  });

  // Machines: this computer first, then by name; include any machine a space names.
  const known = new Map(machines.map(m => [machineKey(m.name), m]));
  for (const s of spaces) if (!known.has(machineKey(s.machine))) known.set(machineKey(s.machine), { name: s.machine, layout: "ready" });
  if (!known.has("local")) known.set("local", { name: null, layout: "ready" });
  const machineList = [...known.values()].sort((a, b) => (a.name === null ? -1 : b.name === null ? 1 : a.name.localeCompare(b.name)));

  // attention: everything waiting for the person (blocked: asked something; done: finished,
  // their turn), in tree order, even under a collapsed machine or folded helpers.
  const spaceOrder = [], rowOrder = {}, agentOrder = [], attention = [];
  const groups = machineList.map(m => {
    const mine = spaceNodes.filter(n => machineKey(n.space.machine) === machineKey(m.name));
    let working = 0, blocked = 0;
    for (const n of mine) {
      spaceOrder.push(n.space.id);
      rowOrder[n.space.id] = n.families.map(f => f.row.address);
      for (const r of n.rows) if (agentBy.has(r.address)) agentOrder.push(r.address);
      // Counts and attention see folded helpers too.
      for (const r of n.families.flatMap(f => f.all)) {
        if (r.status === "working") working++;
        if (r.status === "blocked") blocked++;
        if (r.status === "blocked" || r.status === "done") attention.push({ row: r, space: n.space });
      }
      delete n.families;
    }
    return {
      machine: m.name, label: m.name ?? "This computer",
      state: m.layout === "loading" || m.layout === "unavailable" ? m.layout : "ready",
      collapsed: collapsedMachines.has(machineKey(m.name)),
      working, blocked, spaces: mine,
    };
  });

  return { groups, agentOrder, spaceOrder, rowOrder, attention };
}
