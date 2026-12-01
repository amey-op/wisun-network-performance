"""Pi side: applies TX-power changes that the laptop queued in the ThingSpeak "Commands" channel.

The laptop dashboard cannot reach the nodes (they live on the border router's radio network), so it writes the request
to ThingSpeak (field1 = node_id, field2 = dBm) and this task, running next to the border router, applies it with the
same CoAP calls the local dashboard uses: set tx_power_ddbm, save, read back, reconnect.

Safety: only values 0..20 dBm, only for nodes wsbrd currently lists, only commands younger than MAX_AGE_S, each entry
at most once (last applied entry id is kept in ts_cmd_state.json; on the very first start nothing old is replayed).
Config: THINGSPEAK_CMD_CHANNEL_ID, THINGSPEAK_CMD_READ_KEY (the laptop holds the write key). Poll every CMD_POLL_S.
"""
import asyncio
import ipaddress
import json
import os
import subprocess
import time
from datetime import datetime

import requests
from aiocoap import GET, PUT, Message

import thingspeak_push as ts
from thingspeak_map import MIN_VALID_ID, node_id

BASE = os.environ.get("THINGSPEAK_BASE", "https://api.thingspeak.com")
CHANNEL = os.environ.get("THINGSPEAK_CMD_CHANNEL_ID", "").strip()
KEY = os.environ.get("THINGSPEAK_CMD_READ_KEY", "").strip()
POLL_S = float(os.environ.get("CMD_POLL_S", "10"))
LAST_SET = {}      # node ip -> TX power (dBm) just applied by a command
MAX_AGE_S = 300
STATE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "ts_cmd_state.json")
ENABLED = bool(CHANNEL and KEY)


# ---- upload-scheduler commands from the dashboard (status = 'sched:<action>'; field1 = node id, or 0 for global actions; the Commands channel has no field3) ----
# 1 testing, 2 normal, 3 ignore (node), 4 mode mixed, 5 mode testing-only, 6 scheduler on, 7 scheduler off.
# They run as user `wisun` so files created here stay editable by the `wisun ...` commands on the Pi.
_SDIR = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "scheduler", "c"))
_BIN, _CONF = os.path.join(_SDIR, "queue-scheduler"), os.path.join(_SDIR, "nodes.conf")
_FLAG = os.path.join(os.path.dirname(os.path.abspath(__file__)), "use_scheduler")
_AS = ["/usr/sbin/runuser", "-u", "wisun", "--"] if os.geteuid() == 0 else []
_ROLE = {1: "testing", 2: "normal", 3: "ignore"}


def _conf_addresses():
    out = []
    try:
        for line in open(_CONF):
            w = line.split("#")[0].split()
            if len(w) == 2 and w[0] in ("test", "normal", "ignore"):
                out.append(str(ipaddress.IPv6Address(w[1])))
    except OSError:
        pass
    return out


def _action_text(f):
    """'sched:4' in the status text of a Commands entry -> '4', else None."""
    st = f.get("status") or ""
    return st[6:].split()[0] if st.startswith("sched:") and st[6:].strip() else None


def pick_sched_commands(feeds, last_id, now, known):
    """-> [(entry_id, action, ip|None)] for fresh, unapplied scheduler commands. `known`: addresses we may act on."""
    by_id = {node_id(ip): ip for ip in known}
    todo = []
    for f in sorted(feeds, key=lambda x: x["entry_id"]):
        if f["entry_id"] <= last_id or _action_text(f) is None:
            continue
        try:
            action = int(_action_text(f))
            nid = int(float(f.get("field1") or 0))
            age = now - datetime.fromisoformat(f["created_at"].replace("Z", "+00:00")).timestamp()
        except (TypeError, ValueError, KeyError):
            print(f"SCHEDCMD entry {f['entry_id']}: unreadable, skipped", flush=True)
            continue
        if age > MAX_AGE_S:
            print(f"SCHEDCMD entry {f['entry_id']}: {age:.0f}s old, skipped", flush=True)
        elif action in _ROLE and nid in by_id:
            todo.append((f["entry_id"], action, by_id[nid]))
        elif action in (4, 5, 6, 7):
            todo.append((f["entry_id"], action, None))
        else:
            print(f"SCHEDCMD entry {f['entry_id']}: action {action} / node {nid} not valid, skipped", flush=True)
    return todo


def apply_sched(action, ip):
    if action in _ROLE:
        cmd = [_BIN, _CONF, "assign", _ROLE[action], ip]
    elif action in (4, 5):
        cmd = [_BIN, _CONF, "mode", "mixed" if action == 4 else "testing-only"]
    elif action == 6:
        cmd = ["touch", _FLAG]
    else:
        cmd = ["rm", "-f", _FLAG]
    r = subprocess.run(_AS + cmd, capture_output=True, text=True, timeout=20)
    if r.returncode:
        raise RuntimeError((r.stderr or r.stdout).strip()[:200])


def _load():
    try:
        return json.load(open(STATE)).get("last_id")
    except Exception:
        return None


def _save(last_id):
    json.dump({"last_id": last_id}, open(STATE, "w"))


def _feeds(n=10):
    r = requests.get(f"{BASE}/channels/{CHANNEL}/feeds.json", params={"api_key": KEY, "results": n, "status": "true"}, timeout=15)
    if r.status_code != 200:
        raise RuntimeError(f"HTTP {r.status_code}")
    d = r.json()
    return d.get("feeds", []), (d.get("channel") or {}).get("last_entry_id") or 0


async def coap_set_tx_power(ctx, ip, dbm, reconnect=True):
    async def req(code, path, payload, tries=3, must=True):
        # multi-hop nodes answer slowly and sometimes drop a packet: wait 15 s, try 3 times
        for i in range(tries):
            try:
                r = await asyncio.wait_for(ctx.request(Message(code=code, uri=f"coap://[{ip}]:5683{path}",
                                                                payload=payload.encode())).response, 15)
                return r.payload.decode(errors="replace").strip()
            except Exception as e:
                err = e
        if must:
            raise RuntimeError(f"{path} {payload!r}: no answer after {tries} tries ({type(err).__name__})")
        return f"no answer ({type(err).__name__})"
    ddbm = int(round(dbm * 10))
    steps = {"set": await req(PUT, "/settings/parameter", f"tx_power_ddbm 0 {ddbm}"),
             "save": await req(PUT, "/settings/parameter", "save"),
             "readback": await req(GET, "/settings/parameter", "tx_power_ddbm 0")}
    if reconnect:
        # The firmware applies a new TX power only when it (re)connects, and "/test/reconnect" does nothing on
        # these nodes: reboot it instead. It starts with the saved power and rejoins in about 1-3 minutes.
        # A missing answer is normal (it is rebooting).
        steps["reboot"] = await req(PUT, "/settings/parameter", "reboot 1000", tries=1, must=False)
    return steps


def pick_commands(feeds, last_id, now, listed):
    """Valid, fresh, not-yet-applied commands -> ([(entry_id, ip, dbm)], newest entry id seen). Pure, so it is testable."""
    todo, newest = [], last_id
    by_id = {node_id(ip): ip for ip in listed}
    for f in sorted(feeds, key=lambda x: x["entry_id"]):
        if f["entry_id"] <= last_id:
            continue
        newest = max(newest, f["entry_id"])
        if _action_text(f) is not None:
            continue                                   # a scheduler command, handled by pick_sched_commands
        try:
            nid, dbm = int(float(f["field1"])), float(f["field2"])
            age = now - datetime.fromisoformat(f["created_at"].replace("Z", "+00:00")).timestamp()
        except (TypeError, ValueError, KeyError):
            print(f"TXCMD entry {f['entry_id']}: unreadable, skipped", flush=True)
            continue
        if nid < MIN_VALID_ID:
            continue                                   # test / placeholder entry
        if age > MAX_AGE_S:
            print(f"TXCMD entry {f['entry_id']}: {age:.0f}s old, skipped", flush=True)
        elif not 0 <= dbm <= 20:
            print(f"TXCMD entry {f['entry_id']}: {dbm} dBm out of range, skipped", flush=True)
        elif nid not in by_id:
            print(f"TXCMD entry {f['entry_id']}: node id {nid} is not on the network, skipped", flush=True)
        else:
            todo.append((f["entry_id"], by_id[nid], dbm))
    return todo, newest


async def run(ctx, tracker):
    if not ENABLED:
        print("txrelay: disabled (set THINGSPEAK_CMD_CHANNEL_ID and THINGSPEAK_CMD_READ_KEY)", flush=True)
        return
    print(f"txrelay: listening for TX-power commands on channel {CHANNEL} every {POLL_S:.0f}s", flush=True)
    last_id = _load()
    while True:
        try:
            feeds, last_entry = await asyncio.to_thread(_feeds)
            if last_id is None:                        # first start: do not replay history
                last_id = last_entry
                _save(last_id)
            elif last_entry < last_id:                 # the Commands channel was cleared: entry ids restart at 1
                print(f"txrelay: command channel was cleared (last entry {last_entry} < {last_id}), reading from the start", flush=True)
                last_id = 0                            # old commands are still skipped by their age (MAX_AGE_S)
                _save(last_id)
            for entry_id, action, ip in pick_sched_commands(feeds, last_id, time.time(),
                                                           list(dict.fromkeys(list(tracker.nodes) + _conf_addresses()))):
                try:
                    await asyncio.to_thread(apply_sched, action, ip)
                    print(f"SCHEDCMD entry {entry_id}: action {action} {ip or ''} applied", flush=True)
                except Exception as e:
                    print(f"SCHEDCMD entry {entry_id}: failed: {e}", flush=True)
            todo, newest = pick_commands(feeds, last_id, time.time(), list(tracker.nodes))
            for entry_id, ip, dbm in todo:
                print(f"TXCMD entry {entry_id}: set {ip} to {dbm:g} dBm", flush=True)
                try:
                    steps = await coap_set_tx_power(ctx, ip, dbm)
                    LAST_SET[ip] = dbm                 # the collector uses this if its next TX reading is missing
                    print("TXCMD done:", steps, flush=True)
                except Exception as e:
                    print("TXCMD failed:", repr(e), flush=True)
                ts.fast_upload(150)                    # push the new readings to the laptop quickly
            if newest != last_id:
                last_id = newest
                _save(last_id)
        except Exception as e:
            print("txrelay error:", e, flush=True)
        await asyncio.sleep(POLL_S)
