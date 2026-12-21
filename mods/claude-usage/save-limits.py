#!/usr/bin/env python3
"""Claude Code status line wrapper for the claude-usage widget.

Saves the plan limits Claude Code sends on stdin to ~/.claude/statusline/.usage-cache.json,
then hands the same stdin to your own status line command, given as the arguments, and prints
what it prints. Without one it prints "5h N% · wk N%".

    "statusLine": {"type": "command",
      "command": "python3 ~/.config/herdr-app/mods/claude-usage/save-limits.py [your command...]"}
"""
import json
import os
import subprocess
import sys

CACHE = os.path.expanduser("~/.claude/statusline/.usage-cache.json")


def save(limits):
    five = limits.get("five_hour") or {}
    week = limits.get("seven_day") or {}
    if five.get("used_percentage") is None and week.get("used_percentage") is None:
        return None
    ms = lambda epoch: int(epoch * 1000) if epoch else None
    cache = {
        "fiveHour": five.get("used_percentage"),
        "fiveHourResets": ms(five.get("resets_at")),
        "sevenDay": week.get("used_percentage"),
        "sevenDayResets": ms(week.get("resets_at")),
    }
    os.makedirs(os.path.dirname(CACHE), exist_ok=True)
    tmp = f"{CACHE}.{os.getpid()}"
    with open(tmp, "w") as f:
        json.dump(cache, f)
    os.replace(tmp, CACHE)
    return cache


def main():
    raw = sys.stdin.buffer.read()
    cache = None
    try:
        cache = save(json.loads(raw).get("rate_limits") or {})
    except (ValueError, AttributeError, OSError):
        pass  # never break the status line
    if len(sys.argv) > 1:
        sys.exit(subprocess.run(sys.argv[1:], input=raw).returncode)
    if cache:
        pct = lambda v: "–" if v is None else f"{v:.0f}%"
        print(f"5h {pct(cache['fiveHour'])} · wk {pct(cache['sevenDay'])}")


if __name__ == "__main__":
    main()
