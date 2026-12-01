"""Test sessions on the laptop: one session = the node under test sitting at one test point.

start()  -> remembers which node, which point (distance, LOS/NLOS) and when it started
finish() -> exports everything from that time window into its own folder, then ends the session:

  test_runs/<date>/<HHMMSS>_<point>_<distance>m_<LOS|NLOS>/
      <point>_<dist>m_<env>_labelled.csv          rows of real_telemetry.csv for the node under test
      <point>_<dist>m_<env>_sensor.csv            its temperature / humidity rows
      <point>_<dist>m_<env>_thingspeak_link.csv   raw ThingSpeak data of that window (ALL nodes, incl. the relay)
      <point>_<dist>m_<env>_thingspeak_health.csv
      <point>_<dist>m_<env>_thingspeak_br.csv
      <point>_<dist>m_<env>_summary.json          point, distance, node, start/end, row counts, averages
  test_runs/all_runs.csv      one line per finished session (index of everything)

Nothing on this laptop is ever deleted. If THINGSPEAK_USER_API_KEY is set, the ThingSpeak channels are cleared
right after a successful export, so every test point starts with empty channels.
"""
import csv
import json
import os
import re
import threading
import time
from datetime import datetime, timezone

import requests

HERE = os.path.dirname(os.path.abspath(__file__))
RUNS = os.path.join(HERE, "test_runs")
STATE = os.path.join(HERE, "test_session.json")
REAL_CSV = os.path.join(HERE, "real_telemetry.csv")
SENSOR_CSV = os.path.join(HERE, "sensor_readings.csv")
TS_BASE = os.environ.get("THINGSPEAK_BASE", "https://api.thingspeak.com")
_lock = threading.Lock()


def _load():
    try:
        return json.load(open(STATE))
    except Exception:
        return {}


def _save(s):
    tmp = STATE + ".tmp"
    json.dump(s, open(tmp, "w"), indent=2)
    os.replace(tmp, STATE)


def state():
    """{"node_ip": selected node under test, "active": current session or None, "last_export": ...}"""
    s = _load()
    a = s.get("active")
    if a:
        rows = _rows(REAL_CSV, a["ip"], a["started_at"], time.time())
        pi = _pi_count(a["ip"], a["started_at"])
        a = dict(a, elapsed_s=round(time.time() - a["started_at"]), rows=len(rows),
                 rows_per_tx={tx: len(r) for tx, r in _by_tx(rows).items()},
                 pi_rows_per_tx=pi)          # what the export will contain (None if the Pi is unreachable)
    return {"node_ip": s.get("node_ip"), "active": a, "last_export": s.get("last_export")}


_pi_cache = {"key": None, "t": 0, "val": None}


def _pi_count(ip, t0):
    """Rows per TX power the Pi has logged for this node since t0 (cached 15 s; one SSH call)."""
    now = time.time()
    if _pi_cache["key"] == (ip, t0) and now - _pi_cache["t"] < 15:
        return _pi_cache["val"]
    rows, err = _pi_rows("real_telemetry.csv", ip, t0, now)
    val = None if err else {tx: len(r) for tx, r in _by_tx(rows).items()}
    _pi_cache.update(key=(ip, t0), t=now, val=val)
    return val


def set_node(ip):
    with _lock:
        s = _load()
        s["node_ip"] = ip
        _save(s)
    return state()


def start(ip, point_id, point, distance_m, environment):
    """Starts a session at this point; a session already running is finished and exported first."""
    exported = finish() if _load().get("active") else None
    with _lock:
        s = _load()
        s["node_ip"] = ip
        s["active"] = {"ip": ip, "point_id": point_id, "point": point, "distance_m": distance_m,
                       "environment": environment, "started_at": time.time()}
        _save(s)
    return {"started": s["active"], "exported_previous": exported}


def _rows(path, ip, t0, t1):
    out = []
    try:
        with open(path, newline="") as f:
            r = csv.DictReader(f)
            for row in r:
                if row.get("node_id") != ip:
                    continue
                try:
                    t = time.mktime(time.strptime(row["timestamp"], "%Y-%m-%dT%H:%M:%S"))
                except (ValueError, KeyError, TypeError):
                    continue
                if t0 <= t <= t1:
                    out.append(row)
    except FileNotFoundError:
        pass
    return out


def _write_csv(path, rows):
    if not rows:
        open(path, "w").close()
        return
    with open(path, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)


def _thingspeak(name, t0, t1):
    """Raw feed entries of one channel between t0 and t1 (UTC). Returns (rows, error)."""
    cid = os.environ.get(f"THINGSPEAK_{name.upper()}_CHANNEL_ID", "").strip()
    key = os.environ.get(f"THINGSPEAK_{name.upper()}_READ_KEY", "").strip()
    if not cid:
        return [], "channel not configured"
    fmt = lambda t: datetime.fromtimestamp(t, timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
    try:
        r = requests.get(f"{TS_BASE}/channels/{cid}/feeds.json", timeout=30,
                         params={"api_key": key, "start": fmt(t0), "end": fmt(t1 + 120), "results": 8000})
        d = r.json()
        names = {k: v for k, v in d.get("channel", {}).items() if re.fullmatch(r"field\d", k)}
        rows = []
        for e in d.get("feeds", []):
            row = {"created_at": e.get("created_at"), "entry_id": e.get("entry_id")}
            for k in sorted(names):
                row[names[k] or k] = e.get(k)
            row["status"] = e.get("status")
            rows.append(row)
        return rows, None
    except Exception as e:
        return [], f"{type(e).__name__}: {e}"


def _clear_thingspeak():
    """Deletes ALL entries of the three channels on ThingSpeak (never anything on this laptop).
    Only runs when THINGSPEAK_USER_API_KEY is set (Account > My Profile > User API Key) and
    THINGSPEAK_CLEAR_AFTER_EXPORT is not 0. Called only after the export of all three channels succeeded."""
    key = os.environ.get("THINGSPEAK_USER_API_KEY", "").strip()
    if not key or os.environ.get("THINGSPEAK_CLEAR_AFTER_EXPORT", "0").strip() != "1":   # off unless explicitly 1
        return "off (no THINGSPEAK_USER_API_KEY in thingspeak.env)"
    out = {}
    for ch in ("link", "health", "br"):
        cid = os.environ.get(f"THINGSPEAK_{ch.upper()}_CHANNEL_ID", "").strip()
        if not cid:
            continue
        try:
            r = requests.delete(f"{TS_BASE}/channels/{cid}/feeds.json", params={"api_key": key}, timeout=30)
            out[ch] = "cleared" if r.status_code == 200 else f"HTTP {r.status_code}"
        except Exception as e:
            out[ch] = f"failed ({type(e).__name__})"
    return out


def _avg(rows, col):
    vals = []
    for r in rows:
        try:
            vals.append(float(r[col]))
        except (KeyError, TypeError, ValueError):
            pass
    return round(sum(vals) / len(vals), 2) if vals else None


PI_SSH = os.environ.get("PI_SSH", "wisun@10.2.203.216")        # the Pi keeps every 10 s sample (unlabelled)
PI_DIR = os.environ.get("PI_BACKEND_DIR", "32_WISUN/backend")
_PI_FILTER = r"""
import csv, sys, time
ip, t0, t1, path = sys.argv[1], float(sys.argv[2]), float(sys.argv[3]), sys.argv[4]
try:
    r = csv.DictReader(open(path, newline=""))
except FileNotFoundError:
    sys.exit(0)
w = csv.DictWriter(sys.stdout, fieldnames=r.fieldnames); w.writeheader()
for row in r:
    try:
        t = time.mktime(time.strptime(row["timestamp"], "%Y-%m-%dT%H:%M:%S"))
    except Exception:
        continue
    if row.get("node_id") == ip and t0 <= t <= t1:
        w.writerow(row)
"""


def _pi_rows(name, ip, t0, t1):
    """The Pi's own full-rate rows for this node and window, over SSH (needs the VPN). Returns (rows, error)."""
    import subprocess
    try:
        r = subprocess.run(["ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=8", PI_SSH,
                            f"python3 - {ip} {t0} {t1} {PI_DIR}/{name}"], input=_PI_FILTER, capture_output=True,
                           text=True, timeout=60)
        if r.returncode != 0:
            return [], (r.stderr.strip().splitlines() or ["ssh failed"])[-1][:120]
        return list(csv.DictReader(r.stdout.splitlines())), None
    except Exception as e:
        return [], f"{type(e).__name__}"


def _label(rows, point, dist, env):
    for r in rows:
        r.update(zone=point, distance_m=dist, environment=env)
    return rows


def _by_tx(rows):
    """{tx power label: rows}. A row without a TX reading takes the last one seen (the node keeps its power)."""
    out, last = {}, None
    for r in rows:
        try:
            last = f"{float(r.get('tx_power_dbm')):g}"
        except (TypeError, ValueError):
            pass
        out.setdefault(last if last is not None else "unknown", []).append(r)
    return out


def _stats(rows):
    return {"rows": len(rows), "avg_rsl_dbm": _avg(rows, "rsl_dbm"), "avg_pdr_percent": _avg(rows, "pdr_percent"),
            "avg_etx": _avg(rows, "etx"), "avg_latency_ms": _avg(rows, "latency_ms"), "avg_rpl_rank": _avg(rows, "rpl_rank"),
            "avg_hops": _avg(rows, "hop_count")}


def export_window(ip, point, dist, env, t0, t1, tag="", clear=True):
    """Exports one node at one test point between t0 and t1, split by TX power. Used by finish() and for recovery."""
    safe = re.sub(r"[^A-Za-z0-9_-]+", "_", str(point))
    pre = f"{safe}_{dist:g}m_{env}"                                    # every file starts with the test point
    folder = os.path.join(RUNS, time.strftime("%Y-%m-%d", time.localtime(t0)),
                          f"{time.strftime('%H%M%S', time.localtime(t0))}_{pre}{tag}")
    os.makedirs(folder, exist_ok=True)
    labelled = _label(_rows(REAL_CSV, ip, t0, t1), point, dist, env)      # laptop copy (via ThingSpeak, ~40 s)
    sensor = _rows(SENSOR_CSV, ip, t0, t1)
    pi, pi_err = _pi_rows("real_telemetry.csv", ip, t0, t1)               # Pi copy (every 10 s)
    pi = _label(pi, point, dist, env)
    pi_sensor, _ = _pi_rows("sensor_readings.csv", ip, t0, t1)
    _write_csv(os.path.join(folder, f"{pre}_labelled.csv"), labelled)
    _write_csv(os.path.join(folder, f"{pre}_pi_10s.csv"), pi)
    _write_csv(os.path.join(folder, f"{pre}_sensor.csv"), pi_sensor or sensor)
    per_tx = {}
    best = pi if len(pi) >= len(labelled) else labelled                  # the fuller source decides the split
    for tx, rows in _by_tx(best).items():
        _write_csv(os.path.join(folder, f"{pre}_{tx}dBm.csv"), rows)
        per_tx[tx] = _stats(rows)
    ts = {}
    for ch in ("link", "health", "br"):
        rows, err = _thingspeak(ch, t0, t1)
        _write_csv(os.path.join(folder, f"{pre}_thingspeak_{ch}.csv"), rows)
        ts[ch] = len(rows) if not err else err
    ok = all(isinstance(v, int) for v in ts.values())
    cleared = (_clear_thingspeak() if ok else "skipped: export had errors") if clear else "not cleared"
    summary = {"point": point, "distance_m": dist, "environment": env, "node_ip": ip,
               "start": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(t0)),
               "end": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(t1)), "duration_s": round(t1 - t0),
               "labelled_rows": len(labelled), "pi_rows": len(pi) if not pi_err else f"unavailable: {pi_err}",
               "sensor_rows": len(pi_sensor or sensor), "thingspeak_rows": ts, "per_tx_power": per_tx,
               "thingspeak_cleared": cleared, "folder": folder}
    json.dump(summary, open(os.path.join(folder, f"{pre}_summary.json"), "w"), indent=2)
    index = os.path.join(RUNS, "all_runs.csv")                        # one line per test point AND TX power
    new = not os.path.exists(index)
    cols = ["start", "end", "point", "distance_m", "environment", "node_ip", "tx_power_dbm", "rows", "avg_rsl_dbm",
            "avg_pdr_percent", "avg_etx", "avg_latency_ms", "avg_rpl_rank", "avg_hops", "folder"]
    with open(index, "a", newline="") as f:
        w = csv.DictWriter(f, fieldnames=cols, extrasaction="ignore")
        if new:
            w.writeheader()
        for tx, st in per_tx.items():
            w.writerow({**summary, **st, "tx_power_dbm": tx})
    return summary


def finish():
    """Exports the running session into its own folder and ends it. Returns the export summary (or None)."""
    with _lock:
        s = _load()
        a = s.get("active")
        if not a:
            return None
        summary = export_window(a["ip"], a["point"], a["distance_m"], a["environment"], a["started_at"], time.time())
        s["active"] = None
        s["last_export"] = summary
        _save(s)
        return summary
