// Claude Usage: one sidebar line, the Claude icon then "5h ▬▬── 34% ↻1h40  wk ▬─── 25% ↻3d", from the file
// the Claude Code status line is wrapped in (~/.claude/statusline/.usage-cache.json, written by
// save-limits.py). Each bar fills with the share used (accent; ansi3 from 60 %, blocked from
// 85 %) and has a tick where the window's time is: fill past the tick means ahead of pace.
// ↻ is the time left to its reset, red when the window's pace so far reaches 100 % before it; a
// faint stretch past the fill is where that pace ends at the reset (predict). A window whose reset has passed reads 0 %. Hover for the reset times; click opens the Agent Usage
// dialog. Narrower than RAIL_BELOW (the sidebar folded to a rail): the icon over the higher %.
import { View, div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { readTextFile, home, theme, run, checking, window as app } from "herdr";

const TICK = 30_000;
const RAIL_BELOW = 160;
const HOUR = 3_600_000;
const WINDOWS = { five: 5 * HOUR, week: 7 * 24 * HOUR };

function windowOf(pct, resets, length, now) {
  if (typeof pct !== "number") return null;
  if (resets && resets <= now) return { pct: 0, resets: null, elapsed: null };
  const elapsed = resets ? Math.max(0, Math.min(100, 100 - ((resets - now) / length) * 100)) : null;
  return { pct: Math.max(0, Math.min(100, Math.round(pct))), resets, elapsed };
}

// At the window's pace so far: the share used at its reset, and when it reaches 100 % if that is
// before the reset. Not before MIN_ELAPSED of the window has passed: a few minutes say nothing.
const MIN_ELAPSED = 10;
function predict(w, length, now) {
  if (!w || w.elapsed == null || w.elapsed < MIN_ELAPSED) return null;
  const atReset = Math.round((w.pct * 100) / w.elapsed);
  if (atReset < 100) return { atReset, out: null };
  const perMs = w.pct / ((w.elapsed / 100) * length);
  return { atReset, out: w.pct >= 100 ? now : now + (100 - w.pct) / perMs };
}

function left(ms) {
  const m = Math.max(1, Math.round(ms / 60_000));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h ${m % 60}m` : `${Math.floor(h / 24)}d ${h % 24}h`;
}

// The bar's countdown: 40m, 1h40, 20h, 1d 6h, 3d.
function soon(ms) {
  const m = Math.max(1, Math.round(ms / 60_000));
  if (m < 60) return `${m}m`;
  if (m < 600) return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h`;
  return h % 24 ? `${Math.floor(h / 24)}d ${h % 24}h` : `${h / 24}d`;
}

const clock = (ms, withDay) => new Date(ms).toLocaleString([], withDay
  ? { weekday: "short", hour: "2-digit", minute: "2-digit" }
  : { hour: "2-digit", minute: "2-digit" });

export default class ClaudeUsage extends View {
  init(_props, cx) {
    this.cache = null;
    this.width = Infinity;
    if (checking()) return;
    this.read(cx);
    cx.timer.every(TICK, (cx) => { if (app()?.active !== false) this.read(cx); });
  }

  read(cx) {
    cx.spawn(async (cx) => {
      const text = await readTextFile(`${home()}/.claude/statusline/.usage-cache.json`);
      try { this.cache = text ? JSON.parse(text) : null; } catch { this.cache = null; }
      cx.notify();
    });
  }

  render() {
    const t = theme();
    const now = Date.now();
    const c = this.cache ?? {};
    const five = windowOf(c.fiveHour, c.fiveHourResets, WINDOWS.five, now);
    const week = windowOf(c.sevenDay, c.sevenDayResets, WINDOWS.week, now);
    const pace = { five: predict(five, WINDOWS.five, now), week: predict(week, WINDOWS.week, now) };
    const level = (w) => !w ? t.dim : w.pct >= 85 ? t.blocked ?? t.ansi1 : w.pct >= 60 ? t.ansi3 : t.accent;
    const value = (w) => !w ? t.dim : w.pct >= 60 ? level(w) : t.muted;
    const forecast = (p, w, withDay) => !p ? ""
      : !p.out ? ` · at this pace ~${p.atReset}% at reset`
      : w.pct >= 100 ? " · limit reached"
      : ` · at this pace limit at ${clock(p.out, withDay)}, ${left(w.resets - p.out)} before reset`;
    const tipLine = (name, w, p, withDay) => !w ? null
      : `${name}: ${w.pct}% used${w.resets ? ` · resets ${clock(w.resets, withDay)} (in ${left(w.resets - now)})` : ""}${forecast(p, w, withDay)}`;
    const tip = [tipLine("5 hours", five, pace.five, false), tipLine("Week", week, pace.week, true)].filter(Boolean).join("\n")
      || "No reading yet: start Claude Code (status line through save-limits.py)";
    const icon = image("icons/claude.svg").size(11).flex_none();

    const root = div().id("claude-usage").size_full().px(8).flex().items_center()
      .on_size_change((size, cx) => { this.width = size.width; cx.notify(); });
    const row = h_flex().id("claude-usage-row").w_full().h(24).rounded(7).cursor_pointer().items_center()
      .hover((s) => s.bg(t.hover)).tooltip(tip)
      .on_click(() => run("mod.open", { name: "agent-usage" }));

    if (this.width < RAIL_BELOW) {
      const top = [five, week].filter(Boolean).sort((a, b) => b.pct - a.pct)[0] ?? null;
      return root.child(row.h_full().justify_center().child(v_flex().items_center().gap(1)
        .child(icon)
        .child(div().text_size(9).text_color(pace.five?.out || pace.week?.out ? t.blocked ?? t.ansi1 : value(top))
          .child(top ? `${top.pct}%` : "–"))));
    }

    // The fill, and past it, faint, what the pace adds by the reset (to 100 % at most).
    const bar = (w, p) => div().relative().flex_1().min_w(16).h(4).rounded(2).bg(t.border)
      .when(!!p && p.atReset > w.pct, (d) => d.child(div().absolute().left(0).top(0).h_full()
        .w(`${Math.min(100, p.atReset)}%`).rounded(2).opacity(0.3).bg(p.out ? t.blocked ?? t.ansi1 : level(w))))
      .when(!!w && w.pct > 0, (d) => d.child(div().absolute().left(0).top(0).h_full().w(`${w.pct}%`).rounded(2).bg(level(w))))
      .when(w?.elapsed != null, (d) => d.child(div().absolute().left(`${w.elapsed}%`).top(-2).w(1).h(8).ml(-0.5).bg(t.dim)));
    const part = (label, w, p) => h_flex().flex_1().min_w(0).gap(4).items_center()
      .child(div().flex_none().text_color(t.dim).child(label))
      .child(bar(w, p))
      .child(div().flex_none().text_color(value(w)).child(w ? `${w.pct}%` : "–"))
      .when(!!w?.resets, (d) => d.child(div().flex_none().text_size(9.5)
        .text_color(p?.out ? t.blocked ?? t.ansi1 : t.dim).child(`↻${soon(w.resets - now)}`)));

    return root.child(row.px(8).gap(8).text_size(10.5)
      .child(icon)
      .child(part("5h", five, pace.five))
      .child(part("wk", week, pace.week)));
  }
}
