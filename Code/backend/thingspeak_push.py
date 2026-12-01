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
import json
import os
import threading
import time

import requests

from thingspeak_map import BR_FIELDS, HEALTH_FIELDS, LINK_FIELDS, node_id, sample_values

BASE = os.environ.get("THINGSPEAK_BASE", "https://api.thingspeak.com")
UPLOAD_EVERY = max(20.0, float(os.environ.get("THINGSPEAK_UPLOAD_EVERY", "60")))
MIN_GAP = float(os.environ.get("THINGSPEAK_MIN_GAP", "5"))
BR_GAP = float(os.environ.get("THINGSPEAK_BR_GAP", "30"))
ONLY_NODE = os.environ.get("THINGSPEAK_ONLY_NODE", "").strip()
HERE = os.path.dirname(os.path.abspath(__file__))
MAX_SPOOL = 50000          # oldest rows are dropped beyond this, per channel
BATCH = 960                # ThingSpeak free-account limit per bulk update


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
    row.update(created_at=_utc(t), status=status)
    with _lock, open(ch["spool"], "a") as f:
        f.write(json.dumps(row) + "\n")
    return True


def add(ip, hops, rtt, metrics, br=None):
    """Queue one node sample. A failed probe (rtt None) is stored in LINK only, as an 'offline' marker."""
    if not ENABLED or (ONLY_NODE and ip != ONLY_NODE) or not (LINK or HEALTH):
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


def _loop():
    while True:
        time.sleep(1)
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
