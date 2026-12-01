"""Pulls REAL data from the running Wi-SUN border router and the node(s) and feeds the backend.

Sources, every cycle (default 5 s):
  * wsbrd_cli status            -> topology + network config
  * wsbrd D-Bus (busctl)        -> per-node RSL in / RSL out / LQI, BR TxDuration + duty cycle level
  * ping over tun0              -> reachability + round-trip time
  * CoAP to Node Monitoring fw  -> tx power, MAC/IP/RPL counters, uptime, ETX, availability
No sudo needed. Usage: python br_collector.py [interval_s]
"""
import asyncio
import json
import os
import re
import subprocess
import sys
import time

import requests
from aiocoap import GET, Context, Message

import thingspeak_push as ts      # optional cloud upload; does nothing unless THINGSPEAK_* is set
from node_tracker import NodeTracker
import tx_relay

BACKEND = "http://127.0.0.1:8000/api"
INTERVAL = float(sys.argv[1]) if len(sys.argv) > 1 else 3.0
IGNORE = [x.strip() for x in os.environ.get("COLLECTOR_IGNORE", "").split(",")]   # address fragments to skip
SHOW = ("network_name", "fan_version", "domain", "phy_mode_id", "chan_plan_id", "panid", "size")
BUS = ["busctl", "--system", "--json=short", "get-property", "com.silabs.Wisun.BorderRouter",
       "/com/silabs/Wisun/BorderRouter", "com.silabs.Wisun.BorderRouter"]
COAP_PATHS = ["/status/all", "/statistics/stack/mac", "/statistics/stack/network",
              "/statistics/stack/regulation", "/statistics/app/all"]
SENSOR_PATH = "/sensor/env"    # Si7021 on the node: {"temp_c": 28.7, "rh": 64.1}
SLOW_EVERY_N = 6               # read the slow-changing CoAP resources every Nth cycle only
_cycle, _slow, _last_tx = {}, {}, {}


def read_status():
    out = subprocess.run(["wsbrd_cli", "status"], capture_output=True, text=True, timeout=10).stdout
    info, br, nodes, stack = {}, None, [], []
    for l in out.splitlines():
        kv = re.match(r"(\w+):\s*(.*)", l)
        if kv and kv.group(1) in SHOW:
            info[kv.group(1)] = kv.group(2)
            continue
        if re.match(r"[0-9a-f]+:[0-9a-f:]+$", l.strip()) and not l.startswith(" "):
            br = l.strip()
            stack = [br]
            continue
        m = re.search(r"[`|]-\s*([0-9a-f:]+)\s*$", l)
        if m:
            # wsbrd_cli draws the tree with 5 columns per level: "  `- " = 1 hop, "       `- " = 2 hops, ...
            depth = (m.start() - 2) // 5 + 1
            stack = stack[:depth] + [m.group(1)]
            nodes.append((m.group(1), depth, stack[depth - 1]))
    return info, br, nodes


def dbus(prop):
    try:
        r = subprocess.run(BUS + [prop], capture_output=True, text=True, timeout=5)
        return json.loads(r.stdout)["data"]
    except Exception:
        return None


def mac_of(ip):
    """EUI-64 MAC (upper-case, colon separated) from the last 8 bytes of an IPv6 address."""
    import ipaddress
    b = bytearray(ipaddress.IPv6Address(ip).packed[8:])
    b[0] ^= 2
    return ":".join(f"{x:02X}" for x in b)


def mac_of_bytes(bs):
    return ":".join(f"{x:02X}" for x in bs)


def dbus_node_metrics():
    """{MAC: {rsl_in_dbm, rsl_out_dbm, lqi}} straight from wsbrd."""
    out = {}
    for mac, props in dbus("Nodes") or []:
        p = {k: v["data"] for k, v in props.items()}
        m = {}
        if "rsl" in p:
            m["rsl_in_dbm"] = p["rsl"]           # RSL in : BR hears the node (uplink), smoothed over many frames
            m["rsl_dbm"] = p["rsl"]              # same value under the name the CSV / dashboard / AI model use
        if "rsl_adv" in p:
            m["rsl_out_dbm"] = p["rsl_adv"]      # RSL out: node hears the BR (downlink), reported back by the node
        if "lqi" in p:
            m["lqi"] = p["lqi"]
        if "is_authenticated" in p:
            m["authenticated"] = p["is_authenticated"]
        out[mac_of_bytes(mac)] = m
    return out


async def ping(ip):
    p = await asyncio.create_subprocess_exec("ping", "-6", "-c", "1", "-W", "5", ip,
                                              stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
    out, _ = await p.communicate()
    m = re.search(r"time=([\d.]+) ms", out.decode())
    return float(m.group(1)) if m else None


async def coap_get(ctx, ip, path, payload=b"", tries=2):
    """One CoAP GET; multi-hop nodes answer slowly, so wait up to 10 s and retry once."""
    for _ in range(tries):
        try:
            r = await asyncio.wait_for(
                ctx.request(Message(code=GET, uri=f"coap://[{ip}]:5683{path}", payload=payload)).response, 10)
            return r.payload.decode(errors="replace")
        except Exception:
            continue
    return None


def num(v):
    try:
        f = float(v)
        return int(f) if f == int(f) else f
    except (TypeError, ValueError):
        return v


def parse_rank(text):
    """'/status/neighbor <i>' reply is key:value lines (not strict JSON): returns (tag, rpl_rank) or None."""
    if not text:
        return None
    tag = re.search(r'"tag"\s*:\s*"?(\w+)', text)
    rank = re.search(r'"rpl_rank"\s*:\s*(\d+)', text)
    return (tag.group(1).lower() if tag else None, int(rank.group(1))) if rank else None


def parse_link(text):
    """rsl_in / rsl_out (dBm) from a '/status/neighbor <i>' reply, from the NODE's point of view:
    rsl_in = how strongly the node hears that neighbour, rsl_out = how strongly the neighbour hears the node."""
    out = {}
    for k in ("rsl_in", "rsl_out"):
        m = re.search(rf'"{k}"\s*:\s*(-?\d+)', text or "")
        if m and -150 < int(m.group(1)) < 0:
            out[k] = int(m.group(1))
    return out


async def node_rank(ctx, ip, parent_tag, count):
    """(RPL rank, link dict) of the node's preferred parent. Tries neighbour 0 first (the usual case with one hop)."""
    best, best_link = None, {}
    for i in range(min(int(count or 0), 4)):
        text = await coap_get(ctx, ip, "/status/neighbor", str(i).encode())
        r = parse_rank(text)
        if not r:
            continue
        if parent_tag and r[0] == str(parent_tag).lower():
            return r[1], parse_link(text)                  # this neighbour is the parent
        if best is None or r[1] < best:                    # otherwise the lowest rank heard
            best, best_link = r[1], parse_link(text)
        if not parent_tag:
            break
    return best, best_link


async def node_coap(ctx, ip, want_info, hops=1):
    """Query the Node Monitoring firmware over CoAP; returns (metrics, info)."""
    # Every cycle only what changes (status, MAC + network stats, TX power); the slow-changing rest every
    # SLOW_EVERY_N cycles. Over 2+ hops each request takes 1-2.5 s, so fewer requests = more readings per minute.
    if ip in tx_relay.LAST_SET:
        _last_tx[ip] = tx_relay.LAST_SET.pop(ip)   # TX was just changed by a command: that is the current power
    n = _cycle[ip] = _cycle.get(ip, -1) + 1
    full = n % SLOW_EVERY_N == 0
    plan = [("/status/all", b""), ("/statistics/stack/mac", b""), ("/statistics/stack/network", b""),
            ("/statistics/stack/regulation", b"") if full else None, ("/statistics/app/all", b"") if full else None,
            ("/settings/parameter", b"tx_power_ddbm 0"), (SENSOR_PATH, b"") if full else None,
            ("/info/all", b"") if want_info else None]
    res = []
    for item in plan:                    # one at a time: a burst of requests gets lost over several hops
        res.append(await coap_get(ctx, ip, *item) if item else None)
    if not full:
        m_keep = _slow.get(ip, {})       # reuse the last slow-changing values between full reads
    m, info = {}, None
    flat = {}
    for text in res[:5]:
        try:
            flat.update(json.loads(text)) if text else None
        except Exception:
            pass
    tp = re.search(r'tx_power_ddbm"\s*:\s*"(-?\d+)"', res[5] or "")
    if tp:
        m["tx_power_dbm"] = _last_tx[ip] = int(tp.group(1)) / 10.0
    elif ip in _last_tx:
        m["tx_power_dbm"] = _last_tx[ip]     # no answer this cycle: the node keeps its power, so reuse the last value
    keep = ["running", "connected", "parent", "neighbor_count", "tx_count", "rx_count", "tx_failed_count",
            "retry_count", "tx_bytes", "rx_bytes", "bc_tx_count", "bc_rx_count", "rx_availability_percentage",
            "cca_attempts_count", "failed_cca_count", "ip_tx_count", "ip_rx_count", "ip_rx_drop", "ip_no_route",
            "rpl_parent_tx_fail", "rpl_local_repair", "rpl_global_repair", "arib.tx_duration_ms",
            "availability", "connections", "connected_total", "disconnected_total"]
    for k in keep:
        if k in flat:
            m[k.replace(".", "_")] = num(flat[k]) if k not in ("running", "connected", "parent",
                                                              "connected_total", "disconnected_total") else flat[k]
    if "etx_1st_parent" in flat:
        m["etx"] = round(float(flat["etx_1st_parent"]) / 128.0, 2)   # stack reports ETX in 1/128 units
    rank, link = await node_rank(ctx, ip, flat.get("parent"), flat.get("neighbor_count"))
    if rank:
        m["rpl_rank"] = rank
    if hops > 1 and link:
        # the border router cannot hear a multi-hop node, so its own value is stale: use the link to the parent.
        # Same meaning as for a 1-hop node: rsl_in = parent hears the node, rsl_out = node hears the parent.
        if "rsl_out" in link:
            m["rsl_in_dbm"] = m["rsl_dbm"] = link["rsl_out"]
        if "rsl_in" in link:
            m["rsl_out_dbm"] = link["rsl_in"]
        m["rsl_source"] = "parent link"
    if m.get("tx_count"):
        m["mac_tx_success_pct"] = round(100.0 * (1 - m.get("tx_failed_count", 0) / m["tx_count"]), 2)
    try:
        env = json.loads(res[6]) if res[6] else {}
        if isinstance(env, dict) and "error" not in env:
            if env.get("temp_c") is not None:
                m["temp_c"] = float(env["temp_c"])
            if env.get("rh") is not None:
                m["humidity_pct"] = float(env["rh"])
    except Exception:
        pass
    if want_info and res[7]:
        try:
            info = json.loads(res[7])
        except Exception:
            pass
    slow_keys = ("arib_tx_duration_ms", "availability", "connections", "connected_total", "disconnected_total",
                 "temp_c", "humidity_pct")
    if full:
        _slow[ip] = {k: m[k] for k in slow_keys if k in m}
    else:
        m = {**m_keep, **m}
    return m, info


def post(path, body):
    requests.post(f"{BACKEND}/{path}", json=body, timeout=3)


async def main():
    ctx = await Context.create_client_context()
    ts.start()
    tracker = NodeTracker()
    asyncio.create_task(tx_relay.run(ctx, tracker))      # applies TX-power requests queued via ThingSpeak
    infos_sent = set()
    while True:
        try:
            info, br, listed = read_status()
            listed = [n for n in listed if not any(x and x in n[0] for x in IGNORE)]   # manual skip list
            ign = ts.ignored_nodes()                                  # 'ignore' role (scheduler on): not polled, not stored
            if ign:
                listed = [n for n in listed if n[0] not in ign]
            meta = {ip: (depth, parent) for ip, depth, parent in listed}
            post("br-info", {"info": info})
            nm = dbus_node_metrics()
            for kind, ip in tracker.sync(list(meta), time.time()):
                print("EVENT", kind, ip, flush=True)
            # Ping first, then CoAP, one node at a time: the Wi-SUN link is slow, and a CoAP burst in
            # parallel with the ping delays the reply past the ping timeout (false "no reply").
            # A node that stopped answering is probed less and less often (see node_tracker.py).
            for ip in tracker.due(time.time()):
                depth, parent = meta[ip]
                rtt = await ping(ip)
                cm, ci = ({}, None) if rtt is None else await node_coap(ctx, ip, ip not in infos_sent, depth)
                metrics = {} if rtt is None else {**nm.get(mac_of(ip), {}), **cm}
                for kind, _ in tracker.record(ip, rtt is not None, time.time()):
                    print("EVENT", kind, ip, flush=True)
                if ci:
                    infos_sent.add(ip)
                post("observation", {"ip": ip, "role": "node", "hops": depth, "rtt_ms": rtt, "parent": parent,
                                     "metrics": metrics, "info": ci})
                ts.add(ip, depth, rtt, metrics, br)
                print("NODE", ip, "rtt", rtt, metrics, flush=True)
            n_listed, n_online = tracker.counts()
            if br:
                rtt = await ping(br)
                tx_ms, duty = dbus("TxDuration"), dbus("DutyCycleLevel")
                bm = {"tx_duration_ms": tx_ms, "duty_cycle_level": duty, "joined_nodes": n_listed, "nodes_online": n_online}
                post("observation", {"ip": br, "role": "border_router", "hops": 0, "rtt_ms": rtt,
                                     "metrics": {k: v for k, v in bm.items() if v is not None}})
                ts.add_br(br, rtt, n_listed, n_online, tx_ms, duty)
                print("BR  ", br, bm, flush=True)
            if not listed:
                print("no nodes joined", flush=True)
        except Exception as e:
            print("collector error:", e, flush=True)
        await asyncio.sleep(INTERVAL)


asyncio.run(main())
