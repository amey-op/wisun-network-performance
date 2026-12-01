"""Pushes telemetry from the border router (Raspberry Pi) to ThingSpeak.

Channels (each needs ID + write key; a missing one is skipped):
  LINK    Wi-SUN Link Quality      one entry per node sample          (THINGSPEAK_LINK_CHANNEL_ID / _WRITE_KEY)
  HEALTH  Wi-SUN Node Health       same timestamp as the LINK entry   (THINGSPEAK_HEALTH_CHANNEL_ID / _WRITE_KEY)
  BR      Wi-SUN Border Router     one entry per BR sample            (THINGSPEAK_BR_CHANNEL_ID / _WRITE_KEY)
Any number of nodes share LINK/HEALTH: every entry carries node_id and its own timestamp (see thingspeak_map.py).

Samples are queued in spool files (ts_spool_<channel>.jsonl) and uploaded in bulk once a minute, each keeping its
own timestamp. With no internet the queue just grows and is sent once the Pi reconnects.

Optional settings: THINGSPEAK_UPLOAD_EVERY (s, default 60, min 20), THINGSPEAK_MIN_GAP (s between samples of one
node, default 5), THINGSPEAK_BR_GAP (s between border-router samples, default 30), THINGSPEAK_ONLY_NODE (send just
this node address).
"""
import ipaddress
import json
import math
import os
import sqlite3
import sys
import threading
import time

import requests

from thingspeak_map import BR_FIELDS, HEALTH_FIELDS, LINK_FIELDS, node_id, sample_values

BASE = os.environ.get("THINGSPEAK_BASE", "https://api.thingspeak.com")
UPLOAD_EVERY = max(20.0, float(os.environ.get("THINGSPEAK_UPLOAD_EVERY", "60")))
MIN_GAP = float(os.environ.get("THINGSPEAK_MIN_GAP", "5"))
BR_GAP = float(os.environ.get("THINGSPEAK_BR_GAP", "30"))
ONLY_NODE = {x.strip() for x in os.environ.get("THINGSPEAK_ONLY_NODE", "").split(",") if x.strip()}   # one or more node addresses, comma-separated
HERE = os.path.dirname(os.path.abspath(__file__))
MAX_SPOOL = 50000          # oldest rows are dropped beyond this, per channel
BATCH = 960                # ThingSpeak free-account limit per bulk update

# ---- optional upload scheduler (see ../scheduler/README.md) ---------------------------------------------------
# ON  while the file backend/use_scheduler exists, OFF (old spool uploader, unchanged) when it is removed.
# The flag is checked every second, so `wisun sched off` reverts at once without restarting anything.
# If the scheduler cannot start or fails, this module falls back to the old uploader for 60 s and tries again.
_SCHED_FLAG = os.path.join(HERE, "use_scheduler")
_SCHED_DIR = os.path.abspath(os.path.join(HERE, "..", "scheduler"))
_SCHED_CONF = os.path.join(_SCHED_DIR, "c", "nodes.conf")
_SCHED_DB = os.path.join(HERE, "scheduler.sqlite3")
_sched_mod = None
_sched_down_until = 0.0
_tl = threading.local()    # one Scheduler (own SQLite connection) per thread: collector thread records, uploader thread sends
_ign_cache = (None, frozenset())


def _channel(name, fields):
    cid = os.environ.get(f"THINGSPEAK_{name.upper()}_CHANNEL_ID", "").strip()
    key = os.environ.get(f"THINGSPEAK_{name.upper()}_WRITE_KEY", "").strip()
    return {"name": name, "id": cid, "key": key, "fields": fields, "bad": 0,
            "spool": os.path.join(HERE, f"ts_spool_{name}.jsonl")} if cid and key else None


LINK, HEALTH, BR = (_channel("link", LINK_FIELDS), _channel("health", HEALTH_FIELDS), _channel("br", BR_FIELDS))
CHANNELS = [c for c in (LINK, HEALTH, BR) if c]
ENABLED = bool(CHANNELS)
_lock = threading.Lock()
_last_ts = {}              # channel name -> last created_at (epoch s), timestamps must be unique per channel
_last_node = {}            # node ip -> last sample time
_fails = {}                # node ip -> missed probes in a row
_last_br = 0.0
_started = False
_fast_until = 0.0          # until then upload every FAST_EVERY seconds (set after a TX-power change)
FAST_EVERY = 20.0          # ThingSpeak needs >= 15 s between bulk calls


def _sched_fail(err):
    global _sched_down_until, _sched_mod
    _sched_down_until = time.time() + 60
    _tl.__dict__.pop("s", None)
    print(f"thingspeak: scheduler problem ({type(err).__name__}: {err}), using the old uploader for 60 s", flush=True)


def _sched_on():
    """True while the flag file exists and the scheduler is healthy."""
    global _sched_mod
    if not os.path.exists(_SCHED_FLAG) or time.time() < _sched_down_until:
        return False
    if _sched_mod is None:
        try:
            if _SCHED_DIR not in sys.path:
                sys.path.insert(0, _SCHED_DIR)
            import scheduler as m
            _sched_mod = m
        except Exception as e:
            _sched_fail(e)
            return False
    return True


def _sched():
    s = getattr(_tl, "s", None)
    if s is None:
        native = _sched_mod.NativePolicy(_SCHED_CONF)
        db = sqlite3.connect(_SCHED_DB, timeout=10)
        db.execute("PRAGMA journal_mode=WAL")
        s = _tl.s = _sched_mod.Scheduler(db, native)
    return s


def ignored_nodes():
    """Addresses set to `ignore` in the scheduler's nodes.conf (empty when the scheduler is off).
    The collector skips them completely: not polled, not stored, not uploaded."""
    global _ign_cache
    if not os.path.exists(_SCHED_FLAG):
        return frozenset()
    try:
        mt = os.stat(_SCHED_CONF).st_mtime_ns
        if _ign_cache[0] != mt:
            out = set()
            for line in open(_SCHED_CONF):
                w = line.split("#")[0].split()
                if len(w) == 2 and w[0] == "ignore":
                    out.add(str(ipaddress.IPv6Address(w[1])))
            _ign_cache = (mt, frozenset(out))
    except Exception:
        pass
    return _ign_cache[1]


_state_cache = (None, "")


def sched_state():
    """Short text for the status field of every upload, e.g. 'sched=on mode=mixed test=123 ign=456' (node ids).
    The laptop dashboard reads it to show the current mode and roles."""
    global _state_cache
    if not os.path.exists(_SCHED_FLAG):
        return "sched=off"
    try:
        mt = os.stat(_SCHED_CONF).st_mtime_ns
        if _state_cache[0] != mt:
            mode, test, ign = "mixed", [], []
            for line in open(_SCHED_CONF):
                w = line.split("#")[0].split()
                if len(w) == 2 and w[0] == "mode":
                    mode = w[1]
                elif len(w) == 2 and w[0] in ("test", "ignore"):
                    (test if w[0] == "test" else ign).append(str(node_id(w[1])))
            txt = f"sched=on mode={mode}" + (f" test={','.join(test)}" if test else "") + (f" ign={','.join(ign)}" if ign else "")
            _state_cache = (mt, txt)
    except Exception:
        return "sched=on"
    return _state_cache[1]


def _num_fields(ch, vals):
    out = {}
    for i, name in enumerate(ch["fields"], 1):
        x = vals.get(name)
        if isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x):
            out[f"field{i}"] = x
    return out


def _sched_send_factory():
    keys = {c["name"]: c["key"] for c in CHANNELS}
    send = _sched_mod.http_sender(keys, f"{BASE}/update.json")

    def _send(channel, payload):
        payload = {**payload, "status": f"{payload.get('status', '')} {sched_state()}"[:255]}
        ok, retry = send(channel, payload)
        who = (payload.get("status") or "").split(" ")[0]
        if ok:
            print(f"thingspeak[{channel}]: sent {who} (scheduler)", flush=True)
        elif retry:
            print(f"thingspeak[{channel}]: rate limited (429), waiting {retry} s", flush=True)
        return ok, retry
    return _send


def _utc(t):
    return time.strftime("%Y-%m-%d %H:%M:%S +0000", time.gmtime(t))


def _write(ch, now, vals, status=""):
    """Queue one entry for channel ch; returns False if it has no numeric value."""
    row = {}
    for i, name in enumerate(ch["fields"], 1):
        x = vals.get(name)
        if isinstance(x, (int, float)) and not isinstance(x, bool):
            row[f"field{i}"] = x
    if not row:
        return False
    t = max(int(now), _last_ts.get(ch["name"], 0) + 1)          # unique, increasing per channel
    _last_ts[ch["name"]] = t
    row.update(created_at=_utc(t), status=f"{status} {sched_state()}".strip())
    with _lock, open(ch["spool"], "a") as f:
        f.write(json.dumps(row) + "\n")
    return True


def add(ip, hops, rtt, metrics, br=None):
    """Queue one node sample. A failed probe (rtt None) is stored in LINK only, as an 'offline' marker."""
    if not ENABLED or not (LINK or HEALTH):
        return
    sched = _sched_on()
    if sched:
        if ip in ignored_nodes():
            return
    elif ONLY_NODE and ip not in ONLY_NODE:      # THINGSPEAK_ONLY_NODE applies to the old uploader only
        return
    now = time.time()
    if rtt is None:
        _fails[ip] = _fails.get(ip, 0) + 1
        if _fails[ip] < 3:
            return          # one missed probe over a slow multi-hop link is not "offline"; only 3 in a row are
    else:
        _fails[ip] = 0
    if now - _last_node.get(ip, 0) < MIN_GAP:
        return
    _last_node[ip] = now
    vals = sample_values(ip, rtt, hops, metrics)
    if sched:
        try:
            rec = {"node": ip, "measured_at": int(now)}
            if LINK and _num_fields(LINK, vals):
                rec["link"] = _num_fields(LINK, vals)
            if HEALTH and rtt is not None and _num_fields(HEALTH, vals):
                rec["health"] = _num_fields(HEALTH, vals)
            if len(rec) > 2:
                _sched().record(rec)
            return
        except Exception as e:
            _sched_fail(e)           # fall through: this sample goes to the old spool
    status = f"node={ip} br={br or ''} hops={hops}"
    if LINK:
        _write(LINK, now, vals, status)
    if HEALTH and rtt is not None:
        _write(HEALTH, _last_ts.get("link", now) if LINK else now, vals, status)   # same timestamp as the LINK entry


def add_br(br_ip, rtt, listed, online, tx_duration_ms, duty_level):
    """Queue one border-router sample (BR channel)."""
    global _last_br
    if not BR or not br_ip:
        return
    now = time.time()
    if now - _last_br < BR_GAP:
        return
    _last_br = now
    vals = {"rtt_ms": rtt, "nodes_listed": listed, "nodes_online": online, "tx_duration_ms": tx_duration_ms,
            "duty_cycle_level": duty_level, "br_id": node_id(br_ip)}
    if _sched_on():
        try:
            fields = _num_fields(BR, vals)
            if fields:
                _sched().record({"node": br_ip, "measured_at": int(now), "br": fields})
            return
        except Exception as e:
            _sched_fail(e)
    _write(BR, now, vals, f"br={br_ip}")


def _read_spool(ch):
    try:
        with open(ch["spool"]) as f:
            return [l for l in f.read().splitlines() if l.strip()]
    except FileNotFoundError:
        return []


def _drop_sent(ch, n):
    """Remove the first n spooled rows (new rows may have been appended meanwhile)."""
    with _lock:
        rest = _read_spool(ch)[n:][-MAX_SPOOL:]
        tmp = ch["spool"] + ".tmp"
        with open(tmp, "w") as f:
            f.write("".join(l + "\n" for l in rest))
        os.replace(tmp, ch["spool"])


SEND_GAP = 20.0            # ThingSpeak free plan: one write per channel every 15 s (margin: it answers 0 when too fast)


def _key(row):
    """Which device a queued row belongs to (one node, or the border router)."""
    st = row.get("status") or ""
    for part in st.split():
        if part.startswith(("node=", "br=")):
            return part
    return "?"


def _send_one(ch):
    """Send ONE queued row with a single write (batch uploads are silently dropped by ThingSpeak when throttled).
    Takes the newest row of the device that has waited longest, so every node stays current; older queued rows
    of that device are then dropped from the queue (every sample is still in the Pi's CSV files)."""
    with _lock:
        lines = _read_spool(ch)
    rows = []
    for l in lines:
        try:
            r = json.loads(l)
        except ValueError:
            continue
        if isinstance(r, dict) and r.get("created_at"):
            rows.append(r)
    if not rows:
        if lines:
            _rewrite(ch, lambda r: False)
        return
    newest = {}
    for r in rows:
        k = _key(r)
        if k not in newest or r["created_at"] > newest[k]["created_at"]:
            newest[k] = r
    k, row = min(newest.items(), key=lambda kv: kv[1]["created_at"])
    params = {"api_key": ch["key"], **{f: v for f, v in row.items() if f.startswith("field")},
              "created_at": row["created_at"], "status": row.get("status", "")}
    try:
        r = requests.post(f"{BASE}/update.json", data=params, timeout=20)
    except requests.RequestException as e:
        print(f"thingspeak[{ch['name']}]: offline, readings queued ({type(e).__name__})", flush=True)
        return
    entry = 0
    try:
        entry = int(r.json().get("entry_id") or 0) if r.status_code == 200 else 0
    except (ValueError, AttributeError):
        pass
    if entry:
        sent_at = row["created_at"]
        _rewrite(ch, lambda q: _key(q) == k and q["created_at"] <= sent_at)
        print(f"thingspeak[{ch['name']}]: sent {k} (entry {entry}), {len(rows) - 1} waiting", flush=True)
    elif r.status_code == 429:
        ch["next"] = time.time() + 60
        print(f"thingspeak[{ch['name']}]: rate limited (429), waiting 60 s", flush=True)
    elif r.status_code in (401, 403, 404):
        print(f"thingspeak[{ch['name']}]: HTTP {r.status_code}, check the channel ID / write key; readings kept", flush=True)
    else:
        print(f"thingspeak[{ch['name']}]: not stored (HTTP {r.status_code}: {r.text[:60]}), will retry", flush=True)


def _rewrite(ch, drop):
    """Rewrite the queue without the rows for which drop(row) is true (and without damaged lines)."""
    with _lock:
        keep = []
        for l in _read_spool(ch):
            try:
                q = json.loads(l)
            except ValueError:
                continue
            if isinstance(q, dict) and q.get("created_at") and not drop(q):
                keep.append(l)
        tmp = ch["spool"] + ".tmp"
        with open(tmp, "w") as f:
            f.write("".join(l + "\n" for l in keep[-MAX_SPOOL:]))
        os.replace(tmp, ch["spool"])


def fast_upload(seconds):
    """Kept for tx_relay.py; does nothing now (uploads are already as fast as ThingSpeak allows)."""
    return


def _sched_tick(state):
    if state.get("send") is None:
        state["send"] = _sched_send_factory()
    s = _sched()
    s.stage(time.time())
    for ch in CHANNELS:
        s.deliver(ch["name"], time.time(), state["send"])


def _loop():
    state = {"mode": None, "send": None}
    while True:
        time.sleep(1)
        try:
            on = _sched_on()
            if on != state["mode"]:
                state["mode"] = on
                print("thingspeak: upload scheduler " + ("ON (weighted queues, see wisun roles)" if on
                      else "OFF (old uploader)"), flush=True)
            if on:
                _sched_tick(state)
                continue
        except Exception as e:
            _sched_fail(e)
        for ch in CHANNELS:
            now = time.time()
            if now < ch.get("next", 0):
                continue
            ch["next"] = now + SEND_GAP
            try:
                _send_one(ch)
            except Exception as e:      # never let the uploader kill the collector
                print(f"thingspeak[{ch['name']}]: error:", e, flush=True)


def start():
    global _started
    if _started:
        return
    _started = True
    if not ENABLED:
        print("thingspeak: disabled (set THINGSPEAK_LINK_* / THINGSPEAK_HEALTH_* / THINGSPEAK_BR_* IDs and write keys)", flush=True)
        return
    names = ", ".join(f"{c['name']}={c['id']}" for c in CHANNELS)
    print(f"thingspeak: single writes, one per channel every {SEND_GAP:.0f}s, to {names}", flush=True)
    threading.Thread(target=_loop, daemon=True).start()
