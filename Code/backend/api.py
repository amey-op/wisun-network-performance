"""Wi-SUN dashboard backend.

Live network values are REAL (border router D-Bus + CoAP to the node + ping); the
research/analysis views (tx-power analytics, presentation, AI what-if) keep their original data.

Data comes from br_collector.py (border router + node pings/topology), from
serial_bridge.py, or from a direct UDP listener (UDP_PORT). Old mock version: _old_mock/api.py
"""
import asyncio
import os
import statistics
import threading
import time
from collections import deque
from typing import Optional

from fastapi import BackgroundTasks, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool
from pydantic import BaseModel

import connection_monitor
import knowledge
import test_runs
import pandas as pd
import numpy as np
import re
from train_ai import predict_optimal_tx_power

app = FastAPI(title="Wi-SUN Live Dashboard")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
app.include_router(connection_monitor.router)


@app.on_event("startup")
def _start_udp():
    connection_monitor.start_udp_listener()


# ---------- real network state, filled by br_collector.py ----------
HISTORY = 120
DEVICE_FORGET_S = float(os.environ.get("DEVICE_FORGET_S", "0"))   # >0: hide a device that has not replied for this long
REMOTE = os.environ.get("REMOTE", "") == "1"      # data arrives via ThingSpeak (delayed): "age" counts from when it was received
CMD_CHANNEL = os.environ.get("THINGSPEAK_CMD_CHANNEL_ID", "").strip()
CMD_WRITE_KEY = os.environ.get("THINGSPEAK_CMD_WRITE_KEY", "").strip()
TS_BASE = os.environ.get("THINGSPEAK_BASE", "https://api.thingspeak.com")
ALIVE_WINDOW_S = float(os.environ.get("ALIVE_WINDOW_S", "20"))   # raise (e.g. 90) when data arrives slowly via ThingSpeak
devices = {}          # ip -> state
events = deque(maxlen=200)   # connection / config events, newest first


def add_event(kind, ip, text):
    events.appendleft({"t": time.time(), "kind": kind, "ip": ip, "text": text})


def dhms(v):
    """'0-00:08:33' (d-hh:mm:ss) -> seconds."""
    try:
        d, rest = str(v).split("-")
        h, m, sec = rest.split(":")
        return int(d) * 86400 + int(h) * 3600 + int(m) * 60 + int(sec)
    except Exception:
        return None
br_info = {"updated": None}


class Observation(BaseModel):
    ip: str
    role: str                      # "border_router" | "node"
    hops: int = 0
    rtt_ms: Optional[float] = None  # None = ping got no reply
    parent: Optional[str] = None
    metrics: dict = {}              # latest telemetry (rsl, tx power, counters ...)
    info: Optional[dict] = None     # static device info (chip, board, firmware ...)
    t: Optional[float] = None       # sample time (epoch s) when replayed from ThingSpeak; default = now


class BrInfo(BaseModel):
    info: dict


@app.post("/api/observation")
def observation(o: Observation):
    now = min(o.t, time.time()) if o.t else time.time()
    d = devices.setdefault(o.ip, {"ip": o.ip, "sent": 0, "received": 0, "history": deque(maxlen=HISTORY),
                                  "first_seen": now, "last_reply": None})
    was_alive = d.get("was_alive")
    now_alive = o.rtt_ms is not None
    if was_alive is not None and was_alive != now_alive:
        who = "Border router" if o.role == "border_router" else "Node …" + o.ip[-4:]
        add_event("online" if now_alive else "offline", o.ip, f"{who} {'reachable again' if now_alive else 'stopped responding'}")
    elif was_alive is None:
        add_event("online" if now_alive else "offline", o.ip, f"{'Border router' if o.role == 'border_router' else 'Node …' + o.ip[-4:]} discovered")
    d["was_alive"] = now_alive
    d.update(role=o.role, hops=o.hops, parent=o.parent, last_probe=now)
    d["metrics"] = {**d.get("metrics", {}), **o.metrics}
    if "running" in o.metrics:
        d["coap_ts"] = now
        d["ingest_ts"] = time.time()
    if o.info:
        d["info"] = o.info
    d["sent"] += 1
    if o.rtt_ms is not None:
        d["received"] += 1
        d["last_reply"] = now
    d["history"].append({"t": now, "rtt_ms": o.rtt_ms, "rsl_dbm": o.metrics.get("rsl_dbm"),
                         "temp_c": o.metrics.get("temp_c"), "humidity_pct": o.metrics.get("humidity_pct")})
    if o.role == "node" and o.metrics:
        knowledge.log_sample(o.ip, o.hops, o.rtt_ms, o.metrics, ts=now)
        knowledge.log_sensor(o.ip, o.metrics, ts=now)
    connection_monitor.record(
        f"{o.role} …{o.ip[-9:]} hops={o.hops} " + (f"rtt={o.rtt_ms:.0f}ms" if o.rtt_ms is not None else "NO REPLY")
        + "".join(f" {k}={o.metrics[k]}" for k in ("tx_power_dbm", "rsl_dbm", "etx", "temp_c", "humidity_pct") if k in o.metrics),
        "collector", o.role)
    return {"ok": True}


@app.get("/api/sensor-readings")
def sensor_readings(limit: int = 500):
    """Logged Si7021 temperature/humidity readings (newest last)."""
    return knowledge.sensor_rows(min(max(limit, 1), 5000))


@app.post("/api/br-info")
def set_br_info(b: BrInfo):
    br_info.clear()
    br_info.update(b.info)
    br_info["updated"] = time.time()
    return {"ok": True}


@app.get("/api/network")
def network():
    now = time.time()
    out = []
    for d in devices.values():
        if DEVICE_FORGET_S and now - (d["last_reply"] or d["first_seen"]) > DEVICE_FORGET_S:
            continue          # gone for good (e.g. a node wsbrd still lists after it was unplugged)
        rtts = [h["rtt_ms"] for h in d["history"] if h["rtt_ms"] is not None]
        recent = list(d["history"])[-10:]
        alive = bool(recent) and recent[-1]["rtt_ms"] is not None and now - d["last_probe"] < ALIVE_WINDOW_S
        out.append({
            "ip": d["ip"], "role": d["role"], "hops": d["hops"], "parent": d["parent"],
            "alive": alive, "first_seen_age_s": round(now - d["first_seen"], 1),
            "sent": d["sent"], "received": d["received"],
            "loss_pct": round(100 * (1 - d["received"] / d["sent"]), 1) if d["sent"] else None,
            "rtt_last_ms": rtts[-1] if rtts else None,
            "rtt_avg_ms": round(statistics.mean(rtts), 1) if rtts else None,
            "rtt_min_ms": min(rtts) if rtts else None,
            "rtt_max_ms": max(rtts) if rtts else None,
            "last_reply_age_s": None if d["last_reply"] is None else round(now - d["last_reply"], 1),
            "uptime_s": dhms(d.get("metrics", {}).get("running")), "connected_s": dhms(d.get("metrics", {}).get("connected")),
            "last_probe_age_s": round(now - d["last_probe"], 1),
            "coap_age_s": None if d.get("coap_ts") is None else round(now - (d["ingest_ts"] if REMOTE and d.get("ingest_ts") else d["coap_ts"]), 1),
            "config": knowledge.get_node_config(d["ip"]),
            "metrics": d.get("metrics", {}), "info": d.get("info", {}),
            "history": list(d["history"]),
        })
    out.sort(key=lambda x: (x["role"] != "border_router", x["ip"]))
    nodes = [x for x in out if x["role"] == "node"]
    return {"border_router_info": br_info, "devices": out, "server_time": now, "events": list(events)[:40],
            "summary": {"nodes_total": len(nodes), "nodes_online": sum(1 for x in nodes if x["alive"])}}


# ---------- generic ingest (serial bridge / simulator) ----------
class LivePacket(BaseModel):
    source: str
    raw_data: str
    timestamp: float
    parsed_value: Optional[str] = None


@app.post("/api/live-packet")
def ingest_live_packet(packet: LivePacket):
    connection_monitor.record(packet.raw_data.strip(), "http", packet.source)
    return {"status": "success"}



CSV_PATH = os.path.join(os.path.dirname(__file__), "experiment_results.csv")

@app.get("/api/data")
def get_telemetry_data():
    if not os.path.exists(CSV_PATH):
        return {"error": "Data not found"}
    df = pd.read_csv(CSV_PATH)
    if len(df) > 500:
        df = df.sample(500).sort_values("timestamp")
    return df.to_dict(orient="records")

@app.get("/api/predict")
def get_prediction(distance: float = 60.0, target_pdr: float = 95.0, environment: str = "LOS"):
    distance = min(max(distance, 5.0), 96.0)    # only the range we have measured (8063 at 6.2 m to the LL2 / LL4 points at 96 m)
    result = predict_optimal_tx_power(distance=distance, target_pdr=target_pdr, environment=environment)
    return result

@app.get("/api/field-analysis")
def get_field_analysis():
    """Measured results for the Field Analysis page (computed from training_dataset.csv, cached)."""
    import field_analysis
    return field_analysis.analysis()


@app.get("/api/tx-power-analytics")
def get_tx_power_analytics():
    distances = [6.2, 20.1, 21.5, 28.0, 30.6, 36.5, 46.2, 52.0, 60.5, 65.0, 68.1, 72.9, 83.1, 85.0, 96.0]   # where we measured (map)
    distance_comparison = []

    for d in distances:
        pl_nlos = 38.0 + 34.0 * np.log10(d)
        
        def pdr_from_fade(fade, tx, dist):
            # Saturation interference penalty at 20dBm for short distances
            penalty = 2.5 if (tx == 20 and dist < 80) else 0.0
            if fade >= 12: return round(99.4 - penalty, 1)
            elif fade >= 6: return round(94.8 - penalty, 1)
            elif fade >= 0: return round(78.5, 1)
            elif fade >= -6: return round(39.0, 1)
            else: return 5.0

        def etx_from_pdr(pdr):
            if pdr >= 99: return 1.02
            elif pdr >= 95: return 1.09
            elif pdr >= 85: return 1.30
            elif pdr >= 70: return 1.65
            elif pdr >= 40: return 2.45
            else: return 3.80

        def churn_from_profile(tx, dist, fade):
            # As explained in Team Illuminati Slide 2 & 3:
            # High power (20dBm) leads to devices talking over each other (interference) causing parent changes.
            # Low power (10dBm) at long range suffers fade margin collapse causing reconnection flapping.
            if tx == 20 and dist <= 120:
                return round(3.4 - (dist / 100.0), 1) # interference churn
            elif tx == 10 and dist >= 180:
                return round(2.8 + (dist - 180) * 0.015, 1) # dropout churn
            elif fade >= 8:
                return 0.3 # Goldilocks stability
            else:
                return 2.5

        fade_10 = (10 - pl_nlos) - (-96.0)
        fade_14 = (14 - pl_nlos) - (-96.0)
        fade_20 = (20 - pl_nlos) - (-96.0)

        pdr_10 = pdr_from_fade(fade_10, 10, d)
        pdr_14 = pdr_from_fade(fade_14, 14, d)
        pdr_20 = pdr_from_fade(fade_20, 20, d)

        distance_comparison.append({
            "distance_m": d,
            "pdr_10dbm": pdr_10,
            "pdr_14dbm": pdr_14,
            "pdr_20dbm": pdr_20,
            "rsl_10dbm": round(10 - pl_nlos, 1),
            "rsl_14dbm": round(14 - pl_nlos, 1),
            "rsl_20dbm": round(20 - pl_nlos, 1),
            "etx_10dbm": etx_from_pdr(pdr_10),
            "etx_14dbm": etx_from_pdr(pdr_14),
            "etx_20dbm": etx_from_pdr(pdr_20),
            "churn_10dbm": churn_from_profile(10, d, fade_10),
            "churn_14dbm": churn_from_profile(14, d, fade_14),
            "churn_20dbm": churn_from_profile(20, d, fade_20)
        })

    return {
        "summary": {
            "project_name": "Wi-SUN FAN 1.1 Transmission Power Optimization",
            "team_name": "ILLUMINATI (Team 12)",
            "hardware": "Silicon Labs EFR32xG28 Explorer Kit & Dual Band +20 dBm Radio Board",
            "protocol": "Wi-SUN FAN 1.1 Sub-GHz Mesh (UDP Server Port 1234)",
            "power_levels": ["10 dBm (39.2 mA)", "14 dBm (54.6 mA)", "20 dBm (98.8 mA)"],
            "max_battery_savings": "60% Transmit-Current Reduction via 10 dBm Adaptive Throttling (measured)",
            "goldilocks_finding": "Operating at +14 dBm (or +10 dBm in clear LOS) achieves >98% PDR and minimal parent changes while eliminating 20 dBm co-channel interference and reducing transmit current by 45% to 60%."
        },
        "distance_comparison": distance_comparison,
        "goldilocks_matrix": [
            {
                "level": "10 dBm (Low Power)",
                "current_ma": 39.2,
                "range_capacity": "< 100m (LOS)",
                "pdr_rating": "High in LOS (>99%), Collapses in NLOS",
                "etx_rating": "1.02 in LOS -> 3.2+ in NLOS",
                "interference_impact": "Lowest RF footprint: minimal congestion, almost no collisions",
                "topology_stability": "Flapping/drops if placed beyond 150m",
                "verdict": "Best for Short-Range LOS Nodes (60% Transmit Current Saved)"
            },
            {
                "level": "14 dBm (Goldilocks Medium)",
                "current_ma": 54.6,
                "range_capacity": "Up to 220m (Balanced)",
                "pdr_rating": "> 96% across campus corridors",
                "etx_rating": "1.05 - 1.25 (Very Stable)",
                "interference_impact": "Controlled RF footprint: low congestion, few collisions",
                "topology_stability": "Highest Stability (0-1 parent changes)",
                "verdict": "Optimal Default for Campus Wi-SUN Mesh (45% Transmit Current Saved)"
            },
            {
                "level": "20 dBm (Max Power)",
                "current_ma": 98.8,
                "range_capacity": "> 300m (Penetrating)",
                "pdr_rating": "High reach (>92%), slight saturation at near range",
                "etx_rating": "1.10 - 1.40",
                "interference_impact": "Higher congestion: more collisions as devices talk over each other",
                "topology_stability": "High Parent Flapping (2.5 - 5.0 switches/hr)",
                "verdict": "Reserve Exclusively for Deep Concrete Penetration"
            }
        ],
        "current_breakdown": [
            {"power": "10 dBm", "current_ma": 39.2, "power_mw": 129.4, "efficiency": "Highest (Short LOS)", "savings_pct": 60.3},
            {"power": "14 dBm", "current_ma": 54.6, "power_mw": 180.2, "efficiency": "Balanced (Goldilocks)", "savings_pct": 44.7},
            {"power": "20 dBm", "current_ma": 98.8, "power_mw": 326.0, "efficiency": "High Power (Long/NLOS)", "savings_pct": 0.0}
        ]
    }

# ---------- campus map: user-placed nodes (persisted in map_nodes.json) ----------
import json
import math
import uuid
MAP_JSON = os.path.join(os.path.dirname(__file__), "map_nodes.json")
CAMPUS_CENTER = (17.445568, 78.349861)   # map centre only (IIIT Hyderabad); no device is placed here by default


def _load_map():
    try:
        return json.load(open(MAP_JSON))
    except Exception:
        return {}


def _save_map(m):
    json.dump(m, open(MAP_JSON, "w"), indent=2)


def _grade(pdr, etx):
    if pdr is None:
        return "A"
    return "A" if pdr >= 95 and (etx or 1) <= 1.2 else "B" if pdr >= 85 else "C"


def _haversine_m(a, b):
    r = 6371000.0
    p1, p2 = math.radians(a[0]), math.radians(b[0])
    dp, dl = p2 - p1, math.radians(b[1] - a[1])
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))


def _real_devices():
    return network()["devices"]


def _live_by_ip():
    return {d["ip"]: d for d in network()["devices"]}


def _compose_nodes():
    """Every placed/planned map node + every live device that has not been placed yet."""
    placed, live = _load_map(), _live_by_ip()
    used = {p.get("device_ip") for p in placed.values() if p.get("device_ip")}
    rows = []
    for pid, p in placed.items():
        rows.append(_row(pid, p, live.get(p.get("device_ip"))))
    for ip, d in live.items():
        if ip not in used:
            rows.append(_row(None, {"type": "border_router" if d["role"] == "border_router" else "node", "device_ip": ip, "lat": None, "lng": None}, d))
    br = next((r for r in rows if r["type"] == "border_router" and r["lat"] is not None), None)
    for r in rows:
        r["distance_m"] = round(_haversine_m((br["lat"], br["lng"]), (r["lat"], r["lng"])), 1) if br and r["lat"] is not None and r is not br else (0 if r is br else None)
    return rows


def _row(pid, p, d):
    m = (d or {}).get("metrics", {})
    is_br = p.get("type") == "border_router"
    ip = p.get("device_ip")
    cfg = knowledge.get_node_config(ip) if ip else {}
    pdr = m.get("mac_tx_success_pct")
    name = p.get("name") or ("Border Router" if is_br else ("Wi-SUN Node " + ip[-4:] if ip else "Planned node"))
    return {
        "id": pid or ip, "placed": pid is not None, "name": name, "zone": p.get("zone", ""),
        "type": p.get("type", "node"), "lat": p.get("lat"), "lng": p.get("lng"), "device_ip": ip,
        "live": d is not None, "status": ("online" if d["alive"] else "offline") if d else "planned",
        "rsl_dbm": m.get("rsl_dbm"), "pdr_percent": (100.0 if is_br and d else pdr), "tx_power_dbm": m.get("tx_power_dbm"),
        "current_draw_ma": knowledge.current_ma(m.get("tx_power_dbm")), "hop_count": (d or {}).get("hops"),
        "etx": m.get("etx"), "parent_ip": (d or {}).get("parent"), "rpl_rank": m.get("rpl_rank"), "parent_changes": m.get("rpl_local_repair", 0) + m.get("rpl_global_repair", 0),
        "link_grade": _grade(pdr, m.get("etx")), "rtt_ms": (d or {}).get("rtt_last_ms"),
        "hardware": ((d or {}).get("info") or {}).get("board") or ("Explorer Kit RCP" if is_br and d else "-"),
        "role": "Wi-SUN FAN 1.1 Border Router" if is_br else "Wi-SUN FFN node",
        "config_distance_m": cfg.get("distance_m"), "environment": cfg.get("environment"),
        "test": bool(p.get("test")), "seq": p.get("seq"), "point_env": p.get("environment", "LOS"),
        "active_point": cfg.get("zone") or None,
    }


@app.get("/api/map-nodes")
def map_nodes():
    return {"center": CAMPUS_CENTER, "nodes": _compose_nodes(),
            "live_unplaced": [r for r in _compose_nodes() if not r["placed"]]}


class MapNode(BaseModel):
    id: Optional[str] = None
    name: Optional[str] = None
    zone: Optional[str] = None
    type: Optional[str] = None          # node | border_router
    lat: Optional[float] = None
    lng: Optional[float] = None
    device_ip: Optional[str] = None
    test: Optional[bool] = None         # a planned test position on the test route
    seq: Optional[int] = None           # its order on the route (T1, T2, ...)
    environment: Optional[str] = None   # LOS | NLOS at that position


@app.post("/api/map-nodes")
def upsert_map_node(n: MapNode):
    m = _load_map()
    pid = n.id if n.id in m else (n.id or "n-" + uuid.uuid4().hex[:6])
    cur = m.get(pid, {})
    upd = {k: v for k, v in n.dict().items() if v is not None and k != "id"}
    cur.update(upd)
    if cur.get("type") not in ("node", "border_router"):
        cur["type"] = "node"
    if cur.get("lat") is None or cur.get("lng") is None:
        raise HTTPException(400, "lat/lng required")
    m[pid] = cur
    _save_map(m)
    return {"id": pid, **cur}


@app.delete("/api/map-nodes/{pid}")
def delete_map_node(pid: str):
    m = _load_map()
    if pid not in m:
        raise HTTPException(404, "not found")
    del m[pid]
    _save_map(m)
    return {"deleted": pid}


class StartTest(BaseModel):
    point_id: str
    ip: str                             # the live node that is now at this test point


@app.post("/api/test-point/start")
def start_test_point(t: StartTest):
    """Node is now at this test point: move its pin there and label its data with the point's distance,
    LOS/NLOS and name (the name goes into the CSV 'zone' column)."""
    m = _load_map()
    pt = m.get(t.point_id)
    if not pt or not pt.get("test"):
        raise HTTPException(404, "test point not found")
    br = next((p for p in m.values() if p.get("type") == "border_router" and p.get("lat") is not None), None)
    if not br:
        raise HTTPException(400, "place the border router on the map first")
    dist = round(_haversine_m((br["lat"], br["lng"]), (pt["lat"], pt["lng"])), 1)
    pin = next((k for k, p in m.items() if p.get("device_ip") == t.ip and not p.get("test")), None)
    if pin:
        m[pin].update(lat=pt["lat"], lng=pt["lng"])
    else:
        m["n-" + uuid.uuid4().hex[:6]] = {"type": "node", "device_ip": t.ip, "lat": pt["lat"], "lng": pt["lng"],
                                          "name": "Wi-SUN Node " + t.ip[-4:]}
    _save_map(m)
    name = pt.get("name") or "test point"
    env = pt.get("environment", "LOS")
    # the previous test node (if another one) stops being labelled as sitting at a test point
    prev = test_runs.state().get("node_ip")
    if prev and prev != t.ip:
        knowledge.set_node_config(prev, {"zone": "", "distance_m": 0})   # no longer at a test point
    knowledge.set_node_config(t.ip, {"distance_m": dist, "environment": env, "zone": name})
    run = test_runs.start(t.ip, t.point_id, name, dist, env)     # also finishes + exports a running session
    return {"point": name, "distance_m": dist, "environment": env, "exported_previous": run["exported_previous"]}


class TestNode(BaseModel):
    ip: str


@app.get("/api/test-session")
def get_test_session():
    return test_runs.state()


@app.post("/api/test-node")
def set_test_node(t: TestNode):
    return test_runs.set_node(t.ip)


@app.post("/api/test-session/finish")
def finish_test_session():
    out = test_runs.finish()
    if not out:
        raise HTTPException(400, "no test is running")
    s = test_runs.state()
    if s.get("node_ip"):
        # while the node is being moved its rows must not count as data at the old distance (0 = not trainable)
        knowledge.set_node_config(s["node_ip"], {"zone": "", "distance_m": 0})
    return out


@app.get("/api/campus-nodes")
def get_campus_nodes():
    return _compose_nodes()


@app.get("/api/stats")
def get_network_stats():
    nodes = [d for d in _real_devices() if d["role"] == "node"]
    ms = [d["metrics"] for d in nodes]

    def avg(key):
        v = [m[key] for m in ms if m.get(key) is not None]
        return round(sum(v) / len(v), 2) if v else None
    kb = knowledge.status()
    grades = {"A": 0, "B": 0, "C": 0}
    for m in ms:
        grades[_grade(m.get("mac_tx_success_pct"), m.get("etx"))] += 1
    return {
        "team_name": "ILLUMINATI (Team 12)",
        "total_nodes": len(_real_devices()), "node_count": len(nodes),
        "total_packets": sum((m.get("tx_count", 0) + m.get("rx_count", 0)) for m in ms),
        "avg_tx_power_dbm": avg("tx_power_dbm"), "avg_pdr_percent": avg("mac_tx_success_pct"),
        "avg_rsl_dbm": avg("rsl_dbm"), "avg_etx": avg("etx"),
        "avg_latency_ms": round(sum(d["rtt_avg_ms"] for d in nodes if d["rtt_avg_ms"]) / max(1, len(nodes)), 1),
        "total_parent_changes": int(sum(m.get("rpl_local_repair", 0) + m.get("rpl_global_repair", 0) for m in ms)),
        "power_saved_pct": knowledge.power_saved_pct(avg("tx_power_dbm")),
        "grades": grades, "knowledge_base": kb,
    }


# ---------- live packets / events (real) ----------
@app.get("/api/live-packets")
def get_live_packets():
    out = []
    for r in connection_monitor.recent_log():
        out.append({"received_at": r["t"], "raw_data": r["raw"], "source": r["source"],
                    "parsed_tx_power": (re.search(r"tx_power_dbm=([\d.]+)", r["raw"]) or [None, "--"])[1], "parsed_grade": "A"})
    return out


# ---------- node configuration + tx power control + AI knowledge base ----------
class NodeConfig(BaseModel):
    ip: str
    distance_m: Optional[float] = None
    environment: Optional[str] = None      # LOS | NLOS
    name: Optional[str] = None
    zone: Optional[str] = None


@app.post("/api/node-config")
def set_node_config(c: NodeConfig):
    knowledge.set_node_config(c.ip, {k: v for k, v in c.dict().items() if k != "ip" and v is not None})
    return knowledge.get_node_config(c.ip)


class TxPower(BaseModel):
    ip: str
    dbm: float
    reconnect: bool = True


_cmd_last = [0.0]      # time of the last write to the Commands channel (ThingSpeak: one update per 15 s)


def _queue_tx_via_thingspeak(ip, dbm):
    """Write the request to the ThingSpeak Commands channel (the Pi applies it; the laptop cannot reach the node)."""
    import requests
    from thingspeak_map import node_id
    r = requests.post(f"{TS_BASE}/update.json", timeout=15, data={
        "api_key": CMD_WRITE_KEY, "field1": node_id(ip), "field2": dbm, "status": f"set {ip}"})
    entry = r.json().get("entry_id") if r.headers.get("content-type", "").startswith("application/json") else None
    if not entry:
        raise RuntimeError("ThingSpeak refused it (only one update per 15 s is allowed; wait a moment and retry)")
    _cmd_last[0] = time.time()


@app.post("/api/node/tx-power")
async def set_tx_power(t: TxPower):
    if not 0 <= t.dbm <= 20:
        raise HTTPException(400, "tx power must be 0..20 dBm (xG28 max is +20 dBm)")
    if os.environ.get("TX_RELAY") == "thingspeak" and CMD_CHANNEL and CMD_WRITE_KEY:
        try:
            await run_in_threadpool(_queue_tx_via_thingspeak, t.ip, t.dbm)
        except Exception as e:
            add_event("error", t.ip, f"Tx power request not sent: {e}")
            raise HTTPException(502, f"could not queue the request via ThingSpeak: {e}")
        add_event("config", t.ip, f"Tx power {t.dbm:g} dBm queued via ThingSpeak; the Pi applies it within ~30 s")
        return {"ip": t.ip, "requested_dbm": t.dbm, "queued": True,
                "steps": {"set": "queued via ThingSpeak", "readback": ""},
                "note": "the Pi picks the request up, applies it and the node rejoins; the new Tx power appears after that"}
    try:
        r = await knowledge.coap_set_tx_power(t.ip, t.dbm, t.reconnect)
    except Exception as e:
        add_event("error", t.ip, f"Tx power change failed: {e!r}")
        raise HTTPException(502, f"node did not answer: {e!r}")
    add_event("config", t.ip, f"Tx power set to {t.dbm:g} dBm and saved" + ("; reconnecting" if t.reconnect else ""))
    return r


class TxPowerMany(BaseModel):
    dbm: float
    ips: Optional[list] = None        # default: every node that is online now


async def _apply_many(ips, dbm):
    """One node after another: through ThingSpeak (one update per 15 s allowed) or directly over CoAP."""
    relay = os.environ.get("TX_RELAY") == "thingspeak" and CMD_CHANNEL and CMD_WRITE_KEY
    for i, ip in enumerate(ips):
        try:
            if relay:
                await run_in_threadpool(_queue_tx_via_thingspeak, ip, dbm)
                add_event("config", ip, f"Tx power {dbm:g} dBm queued via ThingSpeak ({i + 1}/{len(ips)})")
                await asyncio.sleep(17)
            else:
                await knowledge.coap_set_tx_power(ip, dbm, True)
                add_event("config", ip, f"Tx power set to {dbm:g} dBm and saved; reconnecting ({i + 1}/{len(ips)})")
        except Exception as e:
            add_event("error", ip, f"Tx power change failed: {e!r}")


@app.post("/api/nodes/tx-power")
async def set_tx_power_many(t: TxPowerMany, background: BackgroundTasks):
    if not 0 <= t.dbm <= 20:
        raise HTTPException(400, "tx power must be 0..20 dBm (xG28 max is +20 dBm)")
    now = time.time()
    online = [d["ip"] for d in devices.values() if d["role"] == "node" and d["history"]
              and d["history"][-1]["rtt_ms"] is not None and now - d["last_probe"] < ALIVE_WINDOW_S]
    ips = [ip for ip in (t.ips or online) if ip in devices]
    if not ips:
        raise HTTPException(409, "no node is online right now")
    background.add_task(_apply_many, ips, t.dbm)
    return {"queued": ips, "dbm": t.dbm}


# ---------- upload scheduler control (panel "Upload Control") ----------
# The scheduler runs on the Pi. Commands travel through the same ThingSpeak Commands channel as TX-power changes
# (status text "sched:<action>", field1 = node id or 0); the Pi reports its current mode/roles in the status text of
# every upload, which thingspeak_pull.py hands to POST /api/scheduler/state.
SCHED_ACTIONS = {"testing": 1, "normal": 2, "ignore": 3, "mixed": 4, "testing-only": 5, "on": 6, "off": 7}
_sched = {"state": None, "seen": 0.0, "reported": 0.0}      # last state reported by the Pi
_sched_q = []                                               # commands waiting for their turn on the Commands channel
_sched_sent = []                                            # sent, not yet confirmed by a report from the Pi
SCHED_CONFIRM_S = 300


class SchedState(BaseModel):
    sched: str = "off"
    mode: str = "mixed"
    test: list = []
    ign: list = []
    t: Optional[float] = None


def _sched_target(cmd):
    """(kind, key, value) a Pi report must show for the command to count as applied."""
    a = cmd["action"]
    if a in ("testing", "normal", "ignore"):
        return ("role", cmd["ip"], a)
    if a in ("mixed", "testing-only"):
        return ("mode", None, a)
    return ("enabled", None, a)


def _sched_view():
    from thingspeak_map import ip_from_node_id, node_id
    st = _sched["state"]
    roles = {}
    if st:
        for nid in st["test"]:
            roles[ip_from_node_id(nid)] = "testing"
        for nid in st["ign"]:
            roles[ip_from_node_id(nid)] = "ignore"

    def applied(cmd):
        if not st:
            return False
        kind, key, val = _sched_target(cmd)
        if kind == "role":
            return roles.get(key, "normal") == val
        if kind == "mode":
            return st["mode"] == val
        return (st["sched"] == "on") == (val == "on")
    now = time.time()
    _sched_sent[:] = [c for c in _sched_sent if not (applied(c) and _sched["reported"] >= c["sent_at"]) and now - c["sent_at"] < SCHED_CONFIRM_S]
    nodes = [d for d in devices.values() if d["role"] == "node"]
    ips = {d["ip"]: d for d in nodes}
    for ip in roles:
        ips.setdefault(ip, None)
    return {
        "relay": bool(os.environ.get("TX_RELAY") == "thingspeak" and CMD_CHANNEL and CMD_WRITE_KEY),
        "known": st is not None,
        "enabled": bool(st and st["sched"] == "on"),
        "mode": st["mode"] if st else None,
        "report_age_s": round(now - _sched["seen"]) if _sched["seen"] else None,
        "nodes": [{"ip": ip, "id": str(node_id(ip)), "role": roles.get(ip, "normal"),
                   "alive": bool(d and d["history"] and d["history"][-1]["rtt_ms"] is not None and now - d["last_probe"] < ALIVE_WINDOW_S)}
                  for ip, d in sorted(ips.items())],
        "pending": [{"action": c["action"], "ip": c.get("ip"), "state": "waiting to be sent"} for c in _sched_q]
                   + [{"action": c["action"], "ip": c.get("ip"), "state": "sent, waiting for the Pi to confirm"} for c in _sched_sent],
    }


@app.get("/api/scheduler")
def sched_get():
    return _sched_view()


@app.post("/api/scheduler/state")
def sched_report(s: SchedState):
    if s.sched not in ("on", "off"):
        raise HTTPException(400, "bad state")
    _sched["state"] = {"sched": s.sched, "mode": s.mode, "test": [str(x) for x in s.test], "ign": [str(x) for x in s.ign]}
    _sched["seen"] = time.time()
    _sched["reported"] = s.t or time.time()
    return {"ok": True}


class SchedCmd(BaseModel):
    action: str
    ip: Optional[str] = None


@app.post("/api/scheduler/command")
def sched_command(c: SchedCmd):
    if not (os.environ.get("TX_RELAY") == "thingspeak" and CMD_CHANNEL and CMD_WRITE_KEY):
        raise HTTPException(503, "needs the ThingSpeak Commands channel (THINGSPEAK_CMD_* in thingspeak.env)")
    if c.action not in SCHED_ACTIONS:
        raise HTTPException(400, "unknown action")
    if c.action in ("testing", "normal", "ignore") and (not c.ip or c.ip not in {d["ip"] for d in devices.values()} | {n["ip"] for n in _sched_view()["nodes"]}):
        raise HTTPException(400, "unknown node")
    cmd = {"action": c.action, "ip": c.ip if c.action in ("testing", "normal", "ignore") else None}
    # a newer command for the same thing replaces one that has not been sent yet
    _sched_q[:] = [q for q in _sched_q if _sched_target(q)[:2] != _sched_target(cmd)[:2]]
    _sched_q.append(cmd)
    return {"queued": True, "ahead": len(_sched_q) - 1}


def _send_sched(cmd):
    import requests
    from thingspeak_map import node_id
    r = requests.post(f"{TS_BASE}/update.json", timeout=15, data={
        "api_key": CMD_WRITE_KEY, "field1": node_id(cmd["ip"]) if cmd["ip"] else 0,
        "status": f"sched:{SCHED_ACTIONS[cmd['action']]} {cmd['action']} {cmd['ip'] or ''}".strip()})
    ok = r.headers.get("content-type", "").startswith("application/json") and r.json().get("entry_id")
    if not ok:
        raise RuntimeError("ThingSpeak refused it (one update per 15 s)")
    _cmd_last[0] = time.time()


async def _sched_sender():
    while True:
        await asyncio.sleep(1)
        if _sched_q and time.time() - _cmd_last[0] >= 17:
            cmd = _sched_q[0]
            try:
                await run_in_threadpool(_send_sched, cmd)
                _sched_q.pop(0)
                _sched_sent.append({**cmd, "sent_at": time.time()})
                add_event("config", cmd["ip"] or "scheduler", f"Upload scheduler: {cmd['action']} sent to the Pi")
            except Exception as e:
                _cmd_last[0] = time.time() - 10          # try again in ~7 s
                add_event("error", cmd["ip"] or "scheduler", f"Upload scheduler command not sent yet: {e}")


@app.on_event("startup")
async def _start_sched_sender():
    asyncio.create_task(_sched_sender())


@app.get("/api/knowledge-base")
def kb_status():
    return knowledge.status()


@app.post("/api/knowledge-base/retrain")
def kb_retrain():
    return knowledge.retrain(force=True)


@app.on_event("startup")
def _start_kb():
    knowledge.start_background_training()
    import field_analysis      # warm the Field Analysis cache in the background (first build takes ~30 s)
    threading.Thread(target=field_analysis.analysis, daemon=True).start()


_DIST = os.path.join(os.path.dirname(__file__), "..", "frontend", "dist")
if not os.path.isdir(_DIST):
    _DIST = os.path.join(os.path.dirname(__file__), "static")
app.mount("/live", StaticFiles(directory=os.path.join(os.path.dirname(__file__), "static"), html=True), name="live")
app.mount("/", StaticFiles(directory=_DIST, html=True), name="frontend")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
