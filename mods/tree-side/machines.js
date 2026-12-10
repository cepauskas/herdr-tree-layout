// Remote machines' connection state for the machine headings, as herdr-core reports it
// (`hc machine ls`): connected or not, needs a login, agents stop at logout, rebuilt.
// Follows the shipped sheet-side sidebar (mods can't import each other, so it's repeated here),
// including its Connect repair for a machine that was rebuilt or replaced.
import { checking, hc, window } from "herdr";

const RECONNECTING_KEY = "tree.machines.reconnecting";

export const rebuilt = machine =>
  machine?.state === "unreachable" && /^a different core answers there \("[^"]+"\)$/.test(machine.why ?? "");

export class MachineStatus {
  constructor(cx) {
    this.list = []; // core machines, temporary ones left out
    try {
      this.reconnecting = JSON.parse(localStorage.getItem(RECONNECTING_KEY) ?? "{}");
      if (!this.reconnecting || typeof this.reconnecting !== "object" || Array.isArray(this.reconnecting)) this.reconnecting = {};
      for (const state of Object.values(this.reconnecting)) state.busy = false;
    } catch { this.reconnecting = {}; }
    if (checking()) return;
    this.refresh(cx);
    cx.timer.every(15000, cx => { if (window()?.visible) this.refresh(cx); });
  }

  save() { localStorage.setItem(RECONNECTING_KEY, JSON.stringify(this.reconnecting)); }

  refresh(cx) {
    cx.spawn(async cx => {
      try {
        const r = await hc(["machine", "ls", "--json"]);
        if (r.code !== 0) return;
        this.list = (JSON.parse(r.stdout).machines ?? []).filter(m => !m.temporary);
        cx.notify();
      } catch { /* the core is away: keep what we had */ }
    });
  }

  // What a heading needs to know about machine `name` (null: this computer).
  status(name) {
    if (name === null) return { connected: true };
    const repair = this.reconnecting[name];
    const machine = this.list.find(k => k.name === name) ?? repair?.machine;
    return {
      machine, repair,
      connected: machine?.state === "connected",
      state: (machine?.state ?? "asleep").replace(/_/g, " "),
      rebuilt: rebuilt(machine) || !!repair,
      login: machine?.state === "needs_login" ? `hc machine login ${name}` : null,
      stopsAtLogout: machine?.keeps_running_after_logout === false,
    };
  }

  // Forget the old identity and pair again with the same name and target.
  reconnect(machine, cx, onDone) {
    const name = machine.name;
    if (this.reconnecting[name]?.busy) return;
    const state = this.reconnecting[name] ??= { machine, removed: false };
    state.busy = true;
    state.error = null;
    this.save();
    cx.notify();
    cx.spawn(async cx => {
      try {
        const ask = async args => {
          const r = await hc([...args, "--json"]);
          if (r.code !== 0) {
            let error;
            try { error = JSON.parse(r.stdout || r.stderr).error?.message; } catch {}
            throw new Error(error || r.stderr || r.stdout || "Couldn't connect.");
          }
        };
        if (!state.removed) {
          await ask(["machine", "rm", name]);
          state.removed = true;
          this.save();
        }
        const args = ["machine", "add"];
        if (machine.via) args.push("--via", machine.target);
        else args.push(machine.target);
        args.push("--name", name);
        if (machine.session) args.push("--session", machine.session);
        if (machine.temporary) args.push("--temp");
        await ask(args);
        delete this.reconnecting[name];
        onDone?.(name);
      } catch (e) {
        state.error = String(e.message ?? e);
        state.busy = false;
      }
      this.save();
      this.refresh(cx);
      cx.notify();
    });
  }
}
