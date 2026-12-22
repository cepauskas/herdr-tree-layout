// Live machine stats for the machine headings: CPU, GPU, RAM, SSD, battery and temperature.
// One POSIX sh script runs on each machine (exec `on:` it). Linux: reads only /proc and /sys;
// macOS: its own iostat, ioreg, vm_stat, df and pmset (no temperature: none of these report it).
// Nothing to install on either. A value the machine can't report is null.
// CPU and Intel GPU busy are measured over a moment inside the script, so it keeps no state.

export const SCRIPT = String.raw`
if [ "$(uname -s)" = Darwin ]; then
  PATH="$PATH:/usr/bin:/bin:/usr/sbin:/sbin"; export LC_ALL=C
  c=$(iostat -n 0 -c 2 -w 1 | awk 'END{if ($3 ~ /^[0-9]+$/) print 100-$3}')
  g=$(ioreg -r -d 1 -w 0 -c IOAccelerator | sed -n 's/.*"Device Utilization %"=\([0-9]*\).*/\1/p' | sort -n | tail -1)
  # Used memory as Activity Monitor counts it: app (anonymous, not purgeable) + wired + compressed.
  r=$(vm_stat | awk -v total="$(sysctl -n hw.memsize)" '
    /page size of/{for (i=1; i<NF; i++) if ($i == "of") size=$(i+1)}
    /^Anonymous pages:/{a=$NF} /^Pages purgeable:/{p=$NF} /^Pages wired down:/{w=$NF} /^Pages occupied by compressor:/{z=$NF}
    END{if (total && size) printf "%d", 100*(a-p+w+z)*size/total}')
  # APFS volumes share one container, so count everything that is not available.
  s=$(df -P / | awk 'NR==2 && $2{printf "%d", 100*($2-$4)/$2}')
  p=$(pmset -g batt)
  b=$(printf '%s\n' "$p" | sed -n 's/.*InternalBattery.*[^0-9]\([0-9][0-9]*\)%.*/\1/p' | head -1)
  bs=; case $p in *"'AC Power'"*) bs=Charging;; esac
  echo "cpu=$c gpu=$g ram=$r ssd=$s bat=$b bs=$bs mc="
  exit 0
fi
cpu() { awk '/^cpu /{print $2+$3+$4+$5+$6+$7+$8+$9, $5+$6; exit}' /proc/stat; }
now() { awk '{printf "%d", $1*1000}' /proc/uptime; }
rc6=
for f in /sys/class/drm/card*/gt/gt0/rc6_residency_ms; do [ -r "$f" ] && rc6=$f && break; done
set -- $(cpu); t1=$1 i1=$2
[ -n "$rc6" ] && r1=$(cat "$rc6") && m1=$(now)
sleep 0.5
set -- $(cpu)
c=; [ "$1" -gt "$t1" ] && c=$(( 100 * (($1 - t1) - ($2 - i1)) / ($1 - t1) ))
g=
if command -v nvidia-smi >/dev/null 2>&1; then
  g=$(nvidia-smi --query-gpu=utilization.gpu --format=csv,noheader,nounits 2>/dev/null | sort -n | tail -1)
fi
if [ -z "$g" ]; then
  for f in /sys/class/drm/card*/device/gpu_busy_percent; do [ -r "$f" ] && g=$(cat "$f") && break; done
fi
if [ -z "$g" ] && [ -n "$rc6" ]; then
  r2=$(cat "$rc6"); m2=$(now)
  [ "$m2" -gt "$m1" ] && g=$(( 100 - 100 * (r2 - r1) / (m2 - m1) ))
  [ "$g" -lt 0 ] && g=0; [ "$g" -gt 100 ] && g=100
fi
r=$(awk '/^MemTotal:/{t=$2} /^MemAvailable:/{a=$2} END{if (t) printf "%d", 100*(t-a)/t}' /proc/meminfo)
s=$(df -P / 2>/dev/null | awk 'NR==2{sub("%","",$5); print $5}')
b= bs=
for d in /sys/class/power_supply/*; do
  [ "$(cat "$d/type" 2>/dev/null)" = Battery ] && [ -r "$d/capacity" ] || continue
  b=$(cat "$d/capacity"); bs=$(cat "$d/status" 2>/dev/null | tr -d ' '); break
done
t=
for h in /sys/class/hwmon/hwmon*; do
  case $(cat "$h/name" 2>/dev/null) in coretemp|k10temp|zenpower|cpu_thermal) t=$(cat "$h/temp1_input" 2>/dev/null); break;; esac
done
[ -z "$t" ] && t=$(cat /sys/class/thermal/thermal_zone*/temp 2>/dev/null | sort -n | tail -1)
echo "cpu=$c gpu=$g ram=$r ssd=$s bat=$b bs=$bs mc=$t"
`;

const num = v => (v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

// "cpu=23 gpu=27 ram=82 ssd=57 bat=83 bs=Discharging mc=47000"
//   -> { cpu, gpu, ram, ssd, battery, charging, temp }; battery is null without one.
export function parseStats(stdout) {
  const f = Object.fromEntries((stdout.trim().split("\n").pop() ?? "").split(/\s+/).map(p => p.split("=")));
  const mc = num(f.mc), battery = num(f.bat);
  return {
    cpu: num(f.cpu), gpu: num(f.gpu), ram: num(f.ram), ssd: num(f.ssd),
    battery, charging: battery !== null && (f.bs === "Charging" || f.bs === "Full"),
    temp: mc === null ? null : Math.round(mc / 1000),
  };
}

// Samples every machine it is asked about, one run at a time per machine.
export class MachineStats {
  constructor() {
    this.by = new Map(); // machine key ("" = this computer) -> stats
    this.busy = new Set();
  }

  get(machine) { return this.by.get(machine ?? "") ?? null; }

  sample(exec, machine, cx) {
    const key = machine ?? "";
    if (this.busy.has(key)) return;
    this.busy.add(key);
    cx.spawn(async cx => {
      try {
        const r = await exec("sh", ["-c", SCRIPT], { on: machine ?? undefined, timeout: 10000 });
        if (r.code === 0) { this.by.set(key, parseStats(r.stdout)); cx.notify(); }
      } catch { /* unreachable: keep the last numbers */ }
      this.busy.delete(key);
    });
  }
}
