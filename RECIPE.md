# Tree

A Herdr layout whose sidebar is one tree instead of separate Spaces and Agents lists:
machine → space → the terminals and agents in it → the helpers (sub-agents) each agent
started, with every application's git branch under it, and a "Requires attention" section
right below. Tabs at the top are small rounded buttons that sit clear of the panes.

## Requires

Built and tried on herdr-app 0.1.21. The Files and Search panels come from
[Herdr Power Tools](https://github.com/stefanoginella/herdr-powertools), which ships each
tool as its own package; install only these three (Apache-2.0):

| Package | Gives | Needs |
| --- | --- | --- |
| [`file-explorer`](https://github.com/stefanoginella/herdr-powertools/tree/main/packages/file-explorer) | the `files` block: the Files panel | `file-editor` |
| [`file-editor`](https://github.com/stefanoginella/herdr-powertools/tree/main/packages/file-editor) | `file-editor` (files open editable) and `editor-links` (file links in terminals open there) | — |
| [`project-search`](https://github.com/stefanoginella/herdr-powertools/tree/main/packages/project-search) | the `search` and `search-keys` blocks | `file-editor`, [ripgrep](https://github.com/BurntSushi/ripgrep) (`rg`) |

Install them with the [herdr-pkg manager](https://github.com/manastalukdar/herdr-pkg#install)
(Herdr started once, `gh auth login` done: `file-explorer`'s icons exceed GitHub's anonymous
download quota):

```sh
git clone https://github.com/manastalukdar/herdr-pkg.git /tmp/herdr-pkg
python3 /tmp/herdr-pkg/scripts/install.py --no-adopt
pkg="${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mods/pkg/pkg.py"
for p in file-editor file-explorer project-search; do
  python3 "$pkg" install "stefanoginella/herdr-powertools/packages/$p" --yes
done
```

Then copy this repo's `layouts/tree.json` and `mods/*` into `~/.config/herdr-app/`
(`layouts/`, `mods/`) and switch with `herdr-app do layout.switch '{"name":"tree"}'`.
Herdr reads only those copies: after a `git pull`, copy again. Without the packages the
Files and Search blocks have no mod and stay empty or hidden.

## What you see

- **Sidebar (268 px, `chrome`)**, top to bottom:
  - Shipped `sheet-side` top row (search, fold button) and footer (machine picker, settings).
  - **Machine heading**: 10.5 px uppercase, `dim`; right side "N working", "N need(s) you"
    in `blocked`, a `+` (new space on that machine, only when connected) and a fold chevron.
    Remote machines also show what `hc machine ls` reports: a connection dot (`ansi2` / `dim`),
    their state when not connected, a red ⚠ when agents stop at logout (opens `machine-add`),
    a "needs a login: run `hc machine login <name>`" line with Copy, and "rebuilt · Connect"
    (removes and re-adds the machine; its spaces are hidden until then).
  - **Machine stats** under each heading (this computer, and remote machines while connected):
    one 9.5 px line of icon + value for CPU, GPU, RAM, SSD, battery and °C (10 px `dim` icons from
    `icons/`, Lucide-style, the name in the tooltip; `muted` value, `blocked` red at ≥ 90 % or ≥ 85 °C, or battery ≤ 15 % not charging; battery
    has a charging icon while plugged in and is left out on machines without one). `stats.js` runs one sh script on the machine every 5 s that reads
    only /proc and /sys (Linux; GPU from nvidia-smi, amdgpu busy or i915 rc6; battery from
    /sys/class/power_supply `capacity` and `status`). Anything it can't read shows "–" or nothing.
  - **Space row** (26 px): fold chevron, the space's mark (follows the layout's Space marks
    option: a color square, or an 18 px strong-colored square with its first letter or leading
    emoji, as the shipped sidebar draws it), bold name, an activity graph, `+added −removed`,
    `↑ahead ↓behind`, and a `+` that shows the space and opens the shipped `new-menu`. A pulsing
    red "Needs input" pill (count when more than one) replaces the graph when an agent inside is
    blocked.
  - **Application rows**: program icon, title, activity graph, status mark (working:
    spinning `spinner.svg` in `working`; blocked: pulsing "Needs input" pill; done: dot in
    `done`; idle: hollow ring in `idle`). A grey second line (15 px, 11.5 px text, `dim`)
    shows a branch icon and the pane's branch, or "none". Helpers are indented one 16 px step
    under their agent and have no branch line. An agent with helpers shows "N ⌄" to fold or
    show them (remembered per agent; the default follows the layout's Helpers option; a helper
    waiting for input always shows). Pinned agents (`terminal.pin`) get a pin icon and keep
    their place.
  - **Tabs**: a space with several tabs draws each tab that has more than one pane as a faint
    rounded band (`foreground` at alpha `0a` for the shown tab, `06` otherwise); hovering a band
    names the tab ("1 · <first agent's title>", or "2 · bash · <folder>", or the tab's own name).
    One-pane tabs are not banded.
  - **Focused row**: `foreground` at alpha `1c` fill and medium-weight text.
  - **Requires attention**: after the last tree row, a hairline, then a small grey heading and
    one row per blocked or done agent/helper (icon, title, space name, mark). Empty: faint grey
    "All good, nothing requires attention".
  - Narrower than 160 px: a rail of 22 px space squares with a status dot (pulsing red when
    something needs input).
- **Tab bar** (`tree-tabs`, a clone of the shipped `sheet-tabs`): 30 px rounded tab buttons
  (radius 9, 12.5 px text), the active one with `background` fill and a 1 px `border`, centred
  on the same line as the `+` button.

## How it behaves

- Order never changes with activity: spaces keep Herdr's order, rows keep pane order. Nothing
  collapses by itself; spaces and machines fold only when their chevron/heading is clicked
  (space, machine and helper folds are kept in `localStorage`).
- Click a space row: `space.select`. Right-click: the shipped space menu
  (`openOverlay` of `sheet-side` with `{menu: "space", space}`). Click an agent/terminal:
  `pane.focus {terminal}`; a helper: `terminal.peek {terminal}`.
- `agent.next`/`agent.prev` follow the tree's order (`setAgentOrder`).
- Activity graphs: statuses sampled every 5 s while the window is visible, 60 samples;
  each bar is 3 samples (15 s) and its height is the share of them working or blocked.
  History lives in memory and starts empty after a restart or a save of the mod.
- Git: per space (first tab's first terminal folder), refreshed every 15 s and when a
  space's folder changes; branch per application comes from `panes()[i].branch`.

## Built from

- `layouts/tree.json`: a copy of the shipped `main` layout; its `sidebar-lists` column holds
  one block `{ "mod": "tree-side" }`, and the `tabs` block uses `tree-tabs`. Shipped
  `sheet-side` (`top`, `foot`), `sheet-pane`, `changes` are used as they are. The Files
  panel is `file-explorer` (see Requires), so files open
  editable; the shipped `files` mod only previews them read-only. Its search button opens
  the `search` block (Powertools `project-search`) in the same panel; the 0 px
  `search-keys` block gives it its keyboard shortcut.
- `mods/tree-side/`: `model.js` (pure tree building: grouping, helpers, tab groups,
  attention list), `activity.js` (status history and bar buckets), `git.js` (branch,
  ahead/behind, `git diff --shortstat HEAD`), `main.js` (drawing). The first three import
  nothing from Herdr and are tested with Node: `cd mods/tree-side && node --test test/`.
- `herdr` calls: `spaces`, `panes`, `agents`, `terminals`, `machines`, `focused`, `theme`,
  `layout`, `layoutOptions`, `window`, `shared`, `exec` (runs `git`), `hc` (`machine ls`,
  `machine rm`/`add` for Connect), `run`, `openOverlay`, `setAgentOrder`. `marks.js` and
  `machines.js` repeat the shipped sidebar's space-mark and machine-status rules.

## Watch out

- `herdr-app check` doesn't run git or later renders: a wrong builder argument (e.g.
  `flex_shrink()` without a number) only fails in the live window.
- Theme colors may already carry alpha; `alpha()` replaces it rather than appending.
- A scroll area with `overflow_y_scrollbar` fills its parent, so "Requires attention" is
  part of the same list, not pinned below it.
- Look options (`pane_gaps`, …) are saved per layout name; a new layout starts at defaults.

## Done when

- `herdr-app check mods/tree-side` and `mods/tree-tabs` pass; `node --test test/` passes.
- `layout.switch {name: "tree"}` shows machine heading, spaces in Herdr's order, every
  terminal with its branch line, and "All good, nothing requires attention" when no agent
  is blocked or done.
- A blocked agent shows "Needs input" on its row and space row and in Requires attention.
