// One sidebar tree: machine → space → agents/terminals → helpers, busiest first.
// Order is Herdr's and never changes with activity; an agent waiting for input is marked loudly.
import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, checking, exec, focused, layout, machines, openOverlay, panes, run, setAgentOrder, shared, spaces, terminals, theme, window } from "herdr";
import { buildTree, machineKey } from "./model.js";
import { Activity, buckets } from "./activity.js";
import { gitInfo } from "./git.js";

const ROW = 26;
const INDENT = 14;
const BRANCH_ROW = 15;
const SAMPLE_MS = 5000;
const PER_BAR = 3;
const SAMPLES = 20 * PER_BAR; // 20 bars, 5 minutes
const RAIL_BELOW = 160; // sidebar narrower than this: draw the rail (as the shipped sidebar does)
const icon = (name, size) => svg(`mods/workspace-chrome/${name}.svg`).size(size).flex_none();

// A "#rrggbb[aa]" color with its alpha replaced; other color forms are returned as they are.
const alpha = (c, a) => (/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(c ?? "") ? c.slice(0, 7) + a : c);

function findNode(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

// Where a space's git lives: its first tab's first terminal folder, else the space folder.
function spaceCwd(space, ps) {
  const first = space.tabs[0]?.id;
  return ps.find(p => p.tab === first && p.terminal && p.cwd)?.cwd ?? (space.folder || null);
}

// Every live status worth a sparkline: agents, and helpers as the core reports them.
function statusesNow() {
  const out = Object.fromEntries(agents().map(a => [a.address, a.status]));
  for (const k of terminals()) {
    if (k.parent && k.state === "live" && !(k.address in out)) out[k.address] = k.status === "error" ? "blocked" : k.status;
  }
  return out;
}

const FOLDS_KEY = "tree.folded-spaces";
function loadFolds(key = FOLDS_KEY) {
  try {
    const list = JSON.parse(localStorage.getItem(key) ?? "[]");
    return new Set(Array.isArray(list) ? list : []);
  } catch { return new Set(); }
}

export default class TreeSide extends View {
  init(_props, cx) {
    this.activity = new Activity(SAMPLES);
    this.git = {};          // space id -> GitInfo | null
    this.gitAt = {};        // space id -> "machine|cwd" last asked
    this.collapsed = new Set();
    this.spaceFolds = loadFolds(); // space ids folded by the person, kept across restarts
    if (checking()) return;
    this.activity.sample(statusesNow());
    this.refreshGit(cx, true);
    // Activity every 5 s (3 samples make one 15 s bar); git in full every third tick.
    let tick = 0;
    cx.timer.every(SAMPLE_MS, cx => {
      if (!window()?.visible) return;
      this.activity.sample(statusesNow());
      if (++tick % PER_BAR === 0) this.refreshGit(cx, true);
      cx.notify();
    });
    // Cheap: only asks git when a space's folder changed.
    cx.timer.every(2000, cx => { if (window()?.visible) this.refreshGit(cx, false); });
  }

  refreshGit(cx, all) {
    const ps = panes();
    const due = [];
    for (const s of spaces()) {
      const cwd = spaceCwd(s, ps);
      const key = `${s.machine ?? ""}|${cwd ?? ""}`;
      if (!all && this.gitAt[s.id] === key) continue;
      this.gitAt[s.id] = key;
      due.push([s.id, cwd, s.machine]);
    }
    if (!due.length) return;
    cx.spawn(async cx => {
      let changed = false;
      for (const [id, cwd, on] of due) {
        const info = cwd ? await gitInfo(exec, cwd, on) : null;
        if (JSON.stringify(info) !== JSON.stringify(this.git[id] ?? null)) { this.git[id] = info; changed = true; }
      }
      if (changed) cx.notify();
    });
  }

  toggleFold(id, folds = this.spaceFolds, key = FOLDS_KEY) {
    folds.has(id) ? folds.delete(id) : folds.add(id);
    localStorage.setItem(key, JSON.stringify([...folds]));
  }

  tree() {
    const result = buildTree({
      machines: machines(), spaces: spaces(), panes: panes(), agents: agents(), terminals: terminals(),
      focusedTerminal: focused()?.terminal ?? null, git: this.git,
      collapsedMachines: this.collapsed, collapsedSpaces: this.spaceFolds,
    });
    setAgentOrder(result.agentOrder);
    return result;
  }

  // --- small pieces ---

  fill(t, space) {
    const color = shared("space.colors")?.[space.id];
    if (typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color)) return color;
    return t[color ?? "ansi6"] ?? t.ansi6 ?? t.accent;
  }

  mark(t, status) {
    const slot = h_flex().w(14).flex_none().items_center().justify_center();
    if (status === "working") return slot.child(icon("spinner", 12).text_color(t.working).spin(900));
    const dot = div().size(8).rounded_full();
    if (status === "blocked") return this.needsInput(t, "Needs input");
    if (status === "done") return slot.child(dot.bg(t.done));
    if (status === "idle") return slot.child(dot.size(7).border(1.5).border_color(t.idle ?? t.dim));
    return slot;
  }

  // The loud sign for "an agent is waiting for you": a red pill that pulses natively.
  needsInput(t, label) {
    return h_flex().h(18).px(6).flex_none().items_center().gap(4).rounded(5)
      .bg(t.blocked + "26").text_color(t.blocked).text_size(10.5).font_semibold()
      .loop("opacity", { from: 0.55, to: 1, period: 1200 })
      .child(div().size(6).rounded_full().bg(t.blocked)).child(label);
  }

  // Bars of 15 s each, height = how much of that slice it was busy. Only slices
  // it existed for, so a new agent's graph grows in from the right.
  spark(t, samples) {
    const bars = buckets(samples, PER_BAR).filter(Boolean);
    if (!bars.some(b => b.level > 0)) return null;
    return h_flex().h(12).gap(1).items_end().flex_none().children(bars.map(b =>
      div().w(2).rounded(1).h(b.level > 0 ? 3 + Math.round(b.level * 9) : 2)
        .bg(b.blocked ? t.blocked : b.level > 0 ? t.working : t.input ?? t.border)));
  }

  programIcon(t, row) {
    const p = row.program;
    if (p?.icon) return p.tint ? svg(p.icon).size(14).flex_none().text_color(t.foreground) : image(p.icon).size(14).flex_none();
    return icon("terminal", 14).text_color(t.dim);
  }

  // Indentation only: one step per level, no connector lines.
  guides(_t, levels, h = ROW) {
    return Array.from({ length: levels }, () => div().w(INDENT).h(h).flex_none().ml(2));
  }

  // Second line under an application: its branch, or "none", grey, with a branch icon.
  branchLine(t, r) {
    return h_flex().h(BRANCH_ROW).pl(6).pr(8).gap(6).flex_none().items_center()
      .text_size(11.5).text_color(t.dim)
      .children(this.guides(t, r.depth + 1, BRANCH_ROW))
      .child(h_flex().w(14).flex_none().justify_center().child(icon("git-branch", 11).text_color(t.dim)))
      .child(div().flex_1().min_w(0).truncate().child(r.branch ?? "none"));
  }

  // --- rows ---

  machineRow(t, g) {
    const key = machineKey(g.machine);
    const suffix = g.state === "loading" ? " (loading)" : g.state === "unavailable" ? " (offline)" : "";
    return h_flex().id(`m-${key}`).h(24).mt(6).px(8).gap(6).flex_none().items_center().rounded(7)
      .text_size(10.5).text_color(t.dim).cursor_pointer().hover(s => s.text_color(t.foreground))
      .on_click((_e, cx) => { this.collapsed.has(key) ? this.collapsed.delete(key) : this.collapsed.add(key); cx.notify(); })
      .child(icon(g.machine ? "server" : "monitor", 12))
      .child(div().flex_1().min_w(0).truncate().child(`${g.label.toUpperCase()}${suffix}`))
      .when(g.working > 0, el => el.child(div().flex_none().child(`${g.working} working`)))
      .when(g.blocked > 0, el => el.child(div().flex_none().text_color(t.blocked).child(`${g.blocked} need${g.blocked === 1 ? "s" : ""} you`)))
      .child(div().id(`new-space-${key}`).size(18).flex_none().flex().items_center().justify_center().rounded(5)
        .text_color(t.dim).hover(st => st.bg(t.selected).text_color(t.foreground))
        .tooltip(g.machine ? `New space on ${g.label}` : "New space")
        .on_click((_e, cx) => { cx.stop_propagation(); run("space.new", { machine: g.machine ?? "" }); })
        .child(icon("plus", 12)))
      .child(icon(g.collapsed ? "chevron-right" : "chevron-down", 11));
  }

  spaceRow(t, n, offline) {
    const s = n.space, g = n.git;
    const addresses = n.rows.map(r => r.address);
    const spark = this.spark(t, this.activity.merged(addresses));
    return h_flex().id(`s-${s.id}`).h(ROW).px(8).gap(7).flex_none().items_center().rounded(7)
      .hover(st => st.bg(t.hover)).cursor_pointer()
      .when(offline, el => el.opacity(0.5))
      .on_click(() => run("space.select", { id: s.id }))
      .on_mouse_down("right", (_e, cx) => {
        cx.stop_propagation();
        openOverlay({ mod: "sheet-side", kind: "popup", width: 216, height: 260, props: { menu: "space", space: s.id } });
      })
      .child(div().id(`fold-${s.id}`).size(16).flex_none().flex().items_center().justify_center().rounded(4)
        .text_color(t.dim).hover(st => st.bg(t.selected).text_color(t.foreground))
        .tooltip(n.collapsed ? "Expand" : "Collapse")
        .on_click((_e, cx) => { cx.stop_propagation(); this.toggleFold(s.id); cx.notify(); })
        .child(icon(n.collapsed ? "chevron-right" : "chevron-down", 11)))
      .child(div().size(9).rounded(3).flex_none().bg(this.fill(t, s)))
      .child(div().min_w(0).truncate().font_semibold().text_color(t.foreground).child(s.name))
      .when(Boolean(g), el => el.child(div().min_w(0).flex_shrink(1).truncate().text_size(12).text_color(t.muted).child(`⎇ ${g.branch}`)))
      .child(div().flex_1())
      .when(n.needsInput > 0, el => el.child(this.needsInput(t, n.needsInput > 1 ? `${n.needsInput} need input` : "Needs input")))
      .when(Boolean(spark) && !n.needsInput, el => el.child(spark))
      .when(Boolean(g?.added || g?.removed), el => el.child(h_flex().gap(3).flex_none().text_size(11)
        .when(g.added > 0, e => e.child(div().text_color(t.ansi2 ?? t.done).child(`+${g.added}`)))
        .when(g.removed > 0, e => e.child(div().text_color(t.ansi1 ?? t.blocked).child(`−${g.removed}`)))))
      .when(Boolean(g?.ahead), el => el.child(div().flex_none().text_size(11).text_color(t.dim).child(`↑${g.ahead}`)))
      .when(Boolean(g?.behind), el => el.child(div().flex_none().text_size(11).text_color(t.dim).child(`↓${g.behind}`)));
  }

  // A tab with several panes: its rows share one faint rounded band, much lighter than
  // the focused row's fill. The shown tab's band is a touch stronger; hovering names the tab.
  tabBand(t, { tab, label, rows }) {
    const fill = alpha(t.foreground, tab.active ? "0a" : "06");
    return v_flex().id(`band-${tab.id}`).flex_none().my(2).py(2).rounded(9).bg(fill)
      .tooltip(label)
      .children(rows.map(r => this.itemRow(t, r)));
  }

  itemRow(t, r) {
    const helper = r.kind === "helper";
    const spark = r.kind === "terminal" ? null : this.spark(t, this.activity.bars(r.address));
    const line = h_flex().h(ROW).pl(6).pr(8).gap(6).flex_none().items_center()
      .children(this.guides(t, r.depth + 1))
      .child(this.programIcon(t, r))
      .child(div().flex_1().min_w(0).truncate()
        .text_color(helper ? t.muted : t.foreground).text_size(helper ? 12.5 : 13).child(r.title || r.address))
      .when(Boolean(spark), el => el.child(spark))
      .child(this.mark(t, r.status));
    return v_flex().id(`r-${r.address}`).flex_none().rounded(7).pb(helper ? 0 : 3)
      // Focused: a clearly darker fill than any band or hover.
      .when(r.focused, el => el.bg(alpha(t.foreground, "1c")).font_medium())
      .when(r.status === "blocked", el => el.bg(t.blocked + "1f"))
      .hover(s => s.bg(t.hover)).cursor_pointer()
      .on_click(() => run(helper ? "terminal.peek" : "pane.focus", { terminal: r.address }))
      .child(line)
      .when(!helper, el => el.child(this.branchLine(t, r)));
  }

  // --- whole views ---

  full(t, tree) {
    const out = [];
    for (const g of tree.groups) {
      if (!g.spaces.length && g.machine !== null) continue;
      out.push(this.machineRow(t, g));
      if (g.collapsed) continue;
      if (!g.spaces.length) {
        out.push(h_flex().id("empty").h(ROW).px(8).gap(6).items_center().text_size(12).text_color(t.dim)
          .child("No spaces yet")
          .child(div().id("empty-new").px(6).rounded(5).cursor_pointer().hover(s => s.bg(t.hover).text_color(t.foreground))
            .on_click(() => run("space.new")).child("+")));
        continue;
      }
      for (const n of g.spaces) {
        out.push(this.spaceRow(t, n, g.state !== "ready"));
        if (n.collapsed) continue;
        if (!n.tabGroups) { for (const r of n.rows) out.push(this.itemRow(t, r)); continue; }
        for (const tg of n.tabGroups) {
          if (!tg.grouped) { for (const r of tg.rows) out.push(this.itemRow(t, r)); continue; }
          out.push(this.tabBand(t, tg));
        }
      }
    }
    return out;
  }

  rail(t, tree) {
    const out = [];
    tree.groups.forEach((g, i) => {
      if (!g.spaces.length) return;
      if (i > 0) out.push(div().h(1).mx(8).my(4).flex_none().bg(t.border));
      for (const n of g.spaces) {
        out.push(h_flex().id(`rail-${n.space.id}`).h(30).flex_none().items_center().justify_center().cursor_pointer()
          .tooltip(n.space.name).on_click(() => run("space.select", { id: n.space.id }))
          .child(div().relative().size(22).rounded(6).bg(this.fill(t, n.space))
            .when(n.space.active, el => el.border(2).border_color(t.foreground))
            .when(Boolean(n.status) && n.status !== "idle", el => el.child(
              div().absolute().right(-3).bottom(-3).size(n.needsInput ? 11 : 9).rounded_full().border(1.5).border_color(t.chrome)
                .bg(n.needsInput ? t.blocked : n.status === "done" ? t.done : t.working)
                .when(n.needsInput > 0, el => el.loop("opacity", { from: 0.5, to: 1, period: 1200 }))))));
      }
    });
    return out;
  }

  render() {
    const t = theme();
    const width = findNode(layout(), "sidebar")?.size?.px ?? 268;
    const narrow = typeof width === "number" && width < RAIL_BELOW;
    const tree = this.tree();
    // The attention section follows the tree's last row, in the same scrolling list.
    return v_flex().id("tree").size_full().min_h(0).px(narrow ? 0 : 8).pb(6).text_size(13)
      .overflow_y_scrollbar().mode("hover")
      .children(narrow ? this.rail(t, tree) : [...this.full(t, tree), this.attention(t, tree.attention)]);
  }

  // "Requires attention": every agent or helper waiting for the person, wherever it is.
  // Quiet when empty: a small grey heading and "none".
  attention(t, list) {
    const heading = h_flex().h(22).px(8).gap(6).flex_none().items_center()
      .text_size(11).text_color(t.dim).when(list.length === 0, el => el.opacity(0.7))
      .child("Requires attention")
      .when(list.length > 0, el => el.child(div().text_color(t.blocked).font_medium().child(String(list.length))));
    const rows = list.length === 0
      ? [h_flex().h(18).px(8).flex_none().items_center().text_size(11).text_color(t.dim).opacity(0.6).child("All good, nothing requires attention")]
      : list.map(({ row: r, space }) => h_flex().id(`att-${r.address}`).h(ROW).px(8).gap(6).flex_none().items_center()
          .rounded(7).when(r.status === "blocked", el => el.bg(t.blocked + "1f")).hover(st => st.bg(t.hover)).cursor_pointer()
          .on_click(() => run(r.kind === "helper" ? "terminal.peek" : "pane.focus", { terminal: r.address }))
          .child(this.programIcon(t, r))
          .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(r.title || r.address))
          .child(div().flex_none().max_w(80).truncate().text_size(11.5).text_color(t.dim).child(space.name))
          .child(this.mark(t, r.status)));
    return v_flex().id("attention").flex_none().mt(8).pt(4).pb(6).gap(1)
      .border_t(1).border_color(t.border)
      .child(heading).children(rows);
  }

}
