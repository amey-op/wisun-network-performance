"""Pulls REAL data from the running Wi-SUN border router and the node(s) and feeds the backend.

Sources, every cycle (default 5 s):
  * wsbrd_cli status            -> topology + network config
  * wsbrd D-Bus (busctl)        -> per-node RSL / RSSI / LQI, BR TxDuration + duty cycle level
  * ping over tun0              -> reachability + round-trip time
  * CoAP to Node Monitoring fw  -> tx power, MAC/IP/RPL counters, uptime, ETX, availability
No sudo needed. Usage: python br_collector.py [interval_s]
"""
import asyncio
import json
import re
import subprocess
import sys
import time

import requests
from aiocoap import GET, Context, Message

BACKEND = "http://127.0.0.1:8000/api"
INTERVAL = float(sys.argv[1]) if len(sys.argv) > 1 else 3.0
SHOW = ("network_name", "fan_version", "domain", "phy_mode_id", "chan_plan_id", "panid", "size")
BUS = ["busctl", "--system", "--json=short", "get-property", "com.silabs.Wisun.BorderRouter",
       "/com/silabs/Wisun/BorderRouter", "com.silabs.Wisun.BorderRouter"]
COAP_PATHS = ["/status/all", "/statistics/stack/mac", "/statistics/stack/network",
              "/statistics/stack/regulation", "/statistics/app/all"]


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
        m = re.match(r"(\s*)[`|]-\s*(\S+)", l)
        if m:
            depth = len(m.group(1)) // 3 + 1
            stack = stack[:depth] + [m.group(2)]
            nodes.append((m.group(2), depth, stack[depth - 1]))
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
    """{MAC: {rsl_dbm, rsl_adv_dbm, rssi_dbm, lqi}} straight from wsbrd."""
    out = {}
    for mac, props in dbus("Nodes") or []:
        p = {k: v["data"] for k, v in props.items()}
        m = {}
        if "rsl" in p:
            m["rsl_dbm"] = p["rsl"]              # BR's view of the node's signal (uplink)
        if "rsl_adv" in p:
            m["rsl_adv_dbm"] = p["rsl_adv"]      # node's view of the BR's signal (downlink)
        if "rssi" in p:
            m["rssi_dbm"] = p["rssi"] - 174      # Wi-SUN encoding: dBm = value - 174
        if "lqi" in p:
            m["lqi"] = p["lqi"]
        if "is_authenticated" in p:
            m["authenticated"] = p["is_authenticated"]
        out[mac_of_bytes(mac)] = m
    return out


async def ping(ip):
    p = await asyncio.create_subprocess_exec("ping", "-6", "-c", "1", "-W", "2", ip,
                                              stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
    out, _ = await p.communicate()
    m = re.search(r"time=([\d.]+) ms", out.decode())
    return float(m.group(1)) if m else None


async def coap_get(ctx, ip, path, payload=b""):
    try:
        r = await asyncio.wait_for(
            ctx.request(Message(code=GET, uri=f"coap://[{ip}]:5683{path}", payload=payload)).response, 4)
        return r.payload.decode(errors="replace")
    except Exception:
        return None


def num(v):
    try:
        f = float(v)
        return int(f) if f == int(f) else f
    except (TypeError, ValueError):
        return v


async def node_coap(ctx, ip, want_info):
    """Query the Node Monitoring firmware over CoAP; returns (metrics, info)."""
    reqs = [coap_get(ctx, ip, p) for p in COAP_PATHS]
    reqs.append(coap_get(ctx, ip, "/settings/parameter", b"tx_power_ddbm 0"))
    if want_info:
        reqs.append(coap_get(ctx, ip, "/info/all"))
    res = await asyncio.gather(*reqs)
    m, info = {}, None
    flat = {}
    for text in res[:5]:
        try:
            flat.update(json.loads(text)) if text else None
        except Exception:
            pass
    tp = re.search(r'tx_power_ddbm"\s*:\s*"(-?\d+)"', res[5] or "")
    if tp:
        m["tx_power_dbm"] = int(tp.group(1)) / 10.0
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
    if m.get("tx_count"):
        m["mac_tx_success_pct"] = round(100.0 * (1 - m.get("tx_failed_count", 0) / m["tx_count"]), 2)
    if want_info and res[6]:
        try:
            info = json.loads(res[6])
        except Exception:
            pass
    return m, info


def post(path, body):
    requests.post(f"{BACKEND}/{path}", json=body, timeout=3)


async def main():
    ctx = await Context.create_client_context()
    infos_sent = set()
    while True:
        try:
            info, br, nodes = read_status()
            post("br-info", {"info": info})
            nm = dbus_node_metrics()
            if br:
                rtt = await ping(br)
                bm = {"tx_duration_ms": dbus("TxDuration"), "duty_cycle_level": dbus("DutyCycleLevel"),
                      "joined_nodes": len(nodes)}
                post("observation", {"ip": br, "role": "border_router", "hops": 0, "rtt_ms": rtt,
                                     "metrics": {k: v for k, v in bm.items() if v is not None}})
                print("BR  ", br, bm, flush=True)
            if not nodes:
                print("no nodes joined", flush=True)
            probes = await asyncio.gather(*[asyncio.gather(node_coap(ctx, ip, ip not in infos_sent), ping(ip))
                                            for ip, _, _ in nodes])
            for (ip, depth, parent), ((cm, ci), rtt) in zip(nodes, probes):
                metrics = {**nm.get(mac_of(ip), {}), **cm}
                if ci:
                    infos_sent.add(ip)
                post("observation", {"ip": ip, "role": "node", "hops": depth, "rtt_ms": rtt, "parent": parent,
                                     "metrics": metrics, "info": ci})
                print("NODE", ip, "rtt", rtt, metrics, flush=True)
        except Exception as e:
            print("collector error:", e, flush=True)
        await asyncio.sleep(INTERVAL)


asyncio.run(main())
