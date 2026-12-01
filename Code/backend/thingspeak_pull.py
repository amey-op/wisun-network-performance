"""Laptop side: reads the data the Pi pushed to ThingSpeak and feeds it into the local dashboard backend.

Use this instead of br_collector.py when the border router is somewhere else (e.g. on a terrace).
Nodes are discovered from the entries themselves (each carries a node_id), so any number of nodes works and a node
that stops reporting simply goes offline and is later forgotten by the backend (DEVICE_FORGET_S).
Config (environment):
  THINGSPEAK_LINK_CHANNEL_ID / THINGSPEAK_LINK_READ_KEY        "Wi-SUN Link Quality" channel
  THINGSPEAK_HEALTH_CHANNEL_ID / THINGSPEAK_HEALTH_READ_KEY    "Wi-SUN Node Health" channel
  THINGSPEAK_BR_CHANNEL_ID / THINGSPEAK_BR_READ_KEY            "Wi-SUN Border Router" channel (optional)
  THINGSPEAK_PREFIX       network prefix to rebuild addresses (default fd12:3456::)
  BACKEND                 dashboard backend API (default http://127.0.0.1:8000/api)
Usage: python thingspeak_pull.py [poll_interval_s]      (default 15)
Samples are replayed with the time they were measured. Run api.py with ALIVE_WINDOW_S=150 so a node counts as
online between the once-a-minute uploads (start_remote.sh does this).
"""
import csv
import os
import re
import subprocess
import sys
import threading
import time
from datetime import datetime

import requests

from thingspeak_map import BR_FIELDS, HEALTH_FIELDS, LINK_FIELDS, MIN_VALID_ID, ip_from_node_id, s_to_dhms

BASE = os.environ.get("THINGSPEAK_BASE", "https://api.thingspeak.com")
BACKEND = os.environ.get("BACKEND", "http://127.0.0.1:8000/api")
PREFIX = os.environ.get("THINGSPEAK_PREFIX", "fd12:3456::")
NODE_IP = os.environ.get("THINGSPEAK_NODE_IP", "").strip()    # fallback for entries without a valid node_id
INTERVAL = float(sys.argv[1]) if len(sys.argv) > 1 else 15.0
RESULTS = 60          # newest entries fetched per channel per poll
MAX_AGE_S = 600       # samples older than this are not replayed as live


def _channel(name, fields):
    cid = os.environ.get(f"THINGSPEAK_{name.upper()}_CHANNEL_ID", "").strip()
    if not cid:
        return None
    return {"name": name, "id": cid, "key": os.environ.get(f"THINGSPEAK_{name.upper()}_READ_KEY", "").strip(),
            "fields": fields, "last_id": 0}


LINK, HEALTH, BR = (_channel("link", LINK_FIELDS), _channel("health", HEALTH_FIELDS), _channel("br", BR_FIELDS))


def fetch_new(ch):
    params = {"results": RESULTS, "status": "true"}
    if ch["key"]:
        params["api_key"] = ch["key"]
    r = requests.get(f"{BASE}/channels/{ch['id']}/feeds.json", params=params, timeout=15)
    if r.status_code != 200 or r.text.strip() == "-1":
        raise RuntimeError(f"{ch['name']}: ThingSpeak read failed (HTTP {r.status_code}); check the channel ID / read key")
    allf = r.json().get("feeds", [])
    if allf and max(f["entry_id"] for f in allf) < ch["last_id"]:
        ch["last_id"] = 0                     # channel was cleared on ThingSpeak: entry ids start again from 1
    feeds = [f for f in allf if f["entry_id"] > ch["last_id"]]
    archive(ch, allf)                         # keep a raw copy of everything ThingSpeak has
    if feeds:
        ch["last_id"] = max(f["entry_id"] for f in feeds)
    return feeds


# ---- permanent archive: every ThingSpeak entry + the Pi's full-rate CSVs, kept on this laptop forever ----
ARCHIVE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "archive")
PI_SSH = os.environ.get("PI_SSH", "wisun@10.2.203.216")
PI_SYNC_EVERY = float(os.environ.get("PI_SYNC_EVERY", "600"))
_seen = {}


def archive(ch, feeds):
    """Append every entry not stored yet to archive/thingspeak_<channel>.csv (raw, all fields, all nodes)."""
    if not feeds:
        return
    os.makedirs(ARCHIVE, exist_ok=True)
    path = os.path.join(ARCHIVE, f"thingspeak_{ch['name']}.csv")
    cols = ["created_at", "entry_id"] + [f"field{i}" for i in range(1, 9)] + ["status"]
    if ch["name"] not in _seen:
        try:
            _seen[ch["name"]] = {r["created_at"] for r in csv.DictReader(open(path, newline=""))}
        except FileNotFoundError:
            _seen[ch["name"]] = set()
    seen = _seen[ch["name"]]
    new = [f for f in feeds if f.get("created_at") not in seen]
    if not new:
        return
    first = not os.path.exists(path)
    with open(path, "a", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=cols, extrasaction="ignore")
        if first:
            w.writeheader()
        for f in sorted(new, key=lambda f: f["created_at"]):
            w.writerow({c: f.get(c) for c in cols})
            seen.add(f["created_at"])


def pi_sync_loop():
    """Every PI_SYNC_EVERY s copy the Pi's own CSVs (every 10 s sample, all nodes) to archive/pi/ (needs the VPN)."""
    dest = os.path.join(ARCHIVE, "pi")
    while True:
        os.makedirs(dest, exist_ok=True)
        try:
            r = subprocess.run(["rsync", "-a", "-e", "ssh -o BatchMode=yes -o ConnectTimeout=8",
                                f"{PI_SSH}:32_WISUN/backend/real_telemetry.csv", f"{PI_SSH}:32_WISUN/backend/sensor_readings.csv",
                                dest + "/"], capture_output=True, text=True, timeout=120)
            print(f"{time.strftime('%H:%M:%S')} pi archive: {'synced' if r.returncode == 0 else 'not reachable (VPN off?)'}", flush=True)
        except Exception as e:
            print("pi archive error:", e, flush=True)
        time.sleep(PI_SYNC_EVERY)


def backfill():
    """At start-up archive the last 8000 entries of every channel, so time the laptop was off is not lost."""
    for ch in (LINK, HEALTH, BR):
        if not ch:
            continue
        try:
            params = {"results": 8000, "status": "true", **({"api_key": ch["key"]} if ch["key"] else {})}
            r = requests.get(f"{BASE}/channels/{ch['id']}/feeds.json", params=params, timeout=60)
            feeds = r.json().get("feeds", [])
            before = len(_seen.get(ch["name"], ()))
            archive(ch, feeds)
            print(f"archive {ch['name']}: {len(_seen.get(ch['name'], ())) - before} older entries added", flush=True)
        except Exception as e:
            print(f"archive {ch['name']}: backfill failed ({e})", flush=True)


def to_float(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def entry(ch, f):
    """One feed entry -> (epoch seconds, {field name: value}, status dict)."""
    t = datetime.fromisoformat(f["created_at"].replace("Z", "+00:00")).timestamp()
    vals = {n: to_float(f.get(f"field{i}")) for i, n in enumerate(ch["fields"], 1)}
    return t, vals, dict(re.findall(r"(\w+)=(\S*)", f.get("status") or ""))


def report_scheduler(feeds):
    """The Pi writes its upload-scheduler state into the status text of every upload ('sched=on mode=mixed test=.. ign=..').
    Hand the newest one to the dashboard API."""
    best = None
    for f in feeds:
        st = dict(re.findall(r"(\w+)=(\S*)", f.get("status") or ""))
        if "sched" in st and (best is None or f["created_at"] > best[0]):
            best = (f["created_at"], st)
    if not best:
        return
    st = best[1]
    try:
        t = datetime.fromisoformat(best[0].replace("Z", "+00:00")).timestamp()
        requests.post(f"{BACKEND}/scheduler/state", timeout=5, json={
            "sched": st["sched"], "mode": st.get("mode", "mixed"), "t": t,
            "test": [x for x in st.get("test", "").split(",") if x], "ign": [x for x in st.get("ign", "").split(",") if x]})
    except Exception:
        pass


def poll():
    nodes = {}        # created_at -> {"t", "vals"}   (LINK and HEALTH entries of one sample share created_at)
    for ch in (LINK, HEALTH):
        if ch:
            new = fetch_new(ch)
            report_scheduler(new)
            for f in new:
                t, vals, _ = entry(ch, f)
                s = nodes.setdefault(f["created_at"], {"t": t, "vals": {}})
                s["vals"].update({k: v for k, v in vals.items() if v is not None})
    posts = []
    for key in sorted(nodes):
        s = nodes[key]
        v = s["vals"]
        nid = v.pop("node_id", None)
        if nid is not None and nid >= MIN_VALID_ID:
            ip = ip_from_node_id(nid, PREFIX)
        elif NODE_IP:
            ip = NODE_IP
        else:
            continue
        rtt, hops, uptime = v.pop("rtt_ms", None), v.pop("hops", None), v.pop("uptime_s", None)
        metrics = dict(v)
        if metrics.get("rsl_in_dbm") is not None:
            metrics["rsl_dbm"] = metrics["rsl_in_dbm"]       # name the CSV / dashboard / AI model use
        if (metrics.get("rpl_rank") or 0) <= 0:
            metrics.pop("rpl_rank", None)                    # entries from before this field existed held RSSI (negative)
        if uptime is not None:
            metrics["running"] = s_to_dhms(uptime)
        posts.append((s["t"], {"ip": ip, "role": "node", "hops": int(hops) if hops is not None else 1,
                               "rtt_ms": rtt, "parent": None, "metrics": metrics, "t": s["t"]}))
    if BR:
        for f in fetch_new(BR):
            t, v, _ = entry(BR, f)
            if v.get("br_id") is None or v["br_id"] < MIN_VALID_ID:
                continue
            m = {k: x for k, x in v.items() if x is not None and k not in ("rtt_ms", "br_id")}
            if "nodes_listed" in m:
                m["joined_nodes"] = int(m["nodes_listed"])
            posts.append((t, {"ip": ip_from_node_id(v["br_id"], PREFIX), "role": "border_router", "hops": 0,
                              "rtt_ms": v.get("rtt_ms"), "metrics": m, "t": t}))
    shown = 0
    for t, body in sorted(posts, key=lambda p: p[0]):
        if time.time() - t > MAX_AGE_S:
            continue
        requests.post(f"{BACKEND}/observation", timeout=5, json=body)
        shown += 1
    return shown, len(posts)


def main():
    if not (LINK or HEALTH or BR):
        sys.exit("Set THINGSPEAK_LINK_CHANNEL_ID / THINGSPEAK_HEALTH_CHANNEL_ID (and the READ_KEYs for private channels).")
    names = ", ".join(f"{c['name']}={c['id']}" for c in (LINK, HEALTH, BR) if c)
    print(f"reading ThingSpeak {names} every {INTERVAL:.0f}s -> {BACKEND}; archiving everything in {ARCHIVE}", flush=True)
    threading.Thread(target=pi_sync_loop, daemon=True).start()
    backfill()
    while True:
        try:
            shown, seen = poll()
            if seen:
                print(f"{time.strftime('%H:%M:%S')} {seen} new entries, {shown} shown", flush=True)
        except Exception as e:
            print("pull error:", e, flush=True)
        time.sleep(INTERVAL)


main()
