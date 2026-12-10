// Recent status history per terminal, for sparklines. In memory only.
import { mostUrgent } from "./model.js";

export class Activity {
  constructor(size = 20) {
    this.n = size;
    this.rings = new Map(); // address -> status|null[], oldest first, length <= n
  }

  // One sample: the status of every terminal seen now. Absent ones get null;
  // a ring of all nulls is dropped.
  sample(statuses) {
    for (const address of new Set([...this.rings.keys(), ...Object.keys(statuses)])) {
      const ring = this.rings.get(address) ?? [];
      ring.push(statuses[address] ?? null);
      if (ring.length > this.n) ring.shift();
      if (ring.every(s => s === null)) this.rings.delete(address);
      else this.rings.set(address, ring);
    }
  }

  size() { return this.rings.size; }

  bars(address) {
    const ring = this.rings.get(address) ?? [];
    return [...Array(this.n - ring.length).fill(null), ...ring];
  }

  merged(addresses) {
    const all = addresses.map(a => this.bars(a));
    return Array.from({ length: this.n }, (_, i) => mostUrgent(all.map(b => b[i])));
  }

  active(address) {
    return (this.rings.get(address) ?? []).some(s => s === "working" || s === "blocked");
  }
}

// Group raw samples into bars: level = share of samples working or blocked; null when the
// slice has no samples at all (before the terminal existed).
export function buckets(samples, per) {
  const out = [];
  for (let i = 0; i < samples.length; i += per) {
    const slice = samples.slice(i, i + per);
    if (slice.every(s => s === null)) { out.push(null); continue; }
    const busy = slice.filter(s => s === "working" || s === "blocked").length;
    out.push({ level: busy / slice.length, blocked: slice.includes("blocked") });
  }
  return out;
}
