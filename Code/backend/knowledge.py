"""Real-data knowledge base for the AI Tx-power model + Tx power control of the node.

* log_sample()      every real node observation (throttled) is appended to real_telemetry.csv
                    in the same schema as experiment_results.csv.
* retrain()         trains the AI on original experiment data + real rows (real rows weighted x REAL_WEIGHT).
* Background thread retrains automatically as new real rows arrive.
* coap_set_tx_power() sets tx_power_ddbm on the Node Monitoring firmware over CoAP.
"""
import asyncio
import json
import os
import threading
import time

import pandas as pd

HERE = os.path.dirname(__file__)
REAL_CSV = os.path.join(HERE, "real_telemetry.csv")
CFG_JSON = os.path.join(HERE, "node_config.json")
COLUMNS = ["timestamp", "node_id", "node_name", "zone", "distance_m", "environment", "tx_power_dbm", "rsl_dbm",
           "fade_margin_db", "pdr_percent", "etx", "rpl_rank", "hop_count", "parent_changes", "link_grade",
           "latency_ms", "current_draw_ma", "power_mw"]
LOG_EVERY_S = 10
RETRAIN_EVERY_NEW = 50       # rows
RETRAIN_MIN_GAP_S = 300
REAL_WEIGHT = 10             # each real row counts as this many mock rows
_lock = threading.Lock()
_last_logged = {}
_kb = {"real_rows": 0, "trainable_rows": 0, "last_retrain": None, "rows_at_last_retrain": 0, "last_error": None}


def _load_cfg():
    try:
        return json.load(open(CFG_JSON))
    except Exception:
        return {}


def get_node_config(ip):
    return _load_cfg().get(ip, {"distance_m": 0, "environment": "LOS"})


def set_node_config(ip, upd):
    cfg = _load_cfg()
    cfg.setdefault(ip, {"distance_m": 0, "environment": "LOS"}).update(upd)
    json.dump(cfg, open(CFG_JSON, "w"), indent=2)


_MA = {10: 35.0, 14: 58.0, 20: 125.0}


def current_ma(dbm):
    """Active-TX current from the project's measured table, linearly interpolated (None if unknown)."""
    if dbm is None:
        return None
    pts = sorted(_MA.items())
    if dbm < pts[0][0]:
        return None           # below the measured 10-20 dBm range: no data, don't guess
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        if dbm <= x1:
            return round(y0 + (y1 - y0) * (dbm - x0) / (x1 - x0), 1)
    return pts[-1][1]


def power_saved_pct(dbm):
    ma = current_ma(dbm)
    return None if ma is None else round((125.0 - ma) / 125.0 * 100, 1)


def log_sample(ip, hops, rtt, m):
    now = time.time()
    if now - _last_logged.get(ip, 0) < LOG_EVERY_S or "rsl_dbm" not in m:
        return
    _last_logged[ip] = now
    cfg = get_node_config(ip)
    tx = m.get("tx_power_dbm")
    pdr, etx = m.get("mac_tx_success_pct"), m.get("etx", 1.0)
    churn = m.get("rpl_local_repair", 0) + m.get("rpl_global_repair", 0)
    ma = current_ma(tx)
    row = {
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%S", time.localtime(now)), "node_id": ip,
        "node_name": cfg.get("name", ip[-9:]), "zone": cfg.get("zone", ""),
        "distance_m": cfg.get("distance_m", 0), "environment": cfg.get("environment", "LOS"),
        "tx_power_dbm": tx, "rsl_dbm": m.get("rsl_dbm"),
        "fade_margin_db": None if m.get("rsl_dbm") is None else round(m["rsl_dbm"] + 96.0, 1),
        "pdr_percent": pdr, "etx": etx, "rpl_rank": "", "hop_count": hops, "parent_changes": churn,
        "link_grade": "A" if (pdr or 0) >= 95 and etx <= 1.2 else "B" if (pdr or 0) >= 85 else "C",
        "latency_ms": rtt, "current_draw_ma": ma, "power_mw": None if ma is None else round(ma * 3.3, 1),
    }
    with _lock:
        new = not os.path.exists(REAL_CSV)
        pd.DataFrame([row], columns=COLUMNS).to_csv(REAL_CSV, mode="a", header=new, index=False)


def real_rows():
    """Real rows usable for training: need a known distance (>0) and a Tx power."""
    if not os.path.exists(REAL_CSV):
        return pd.DataFrame(columns=COLUMNS), 0
    with _lock:
        df = pd.read_csv(REAL_CSV)
    ok = df[(df["distance_m"] > 0) & df["tx_power_dbm"].notna() & df["pdr_percent"].notna() & df["latency_ms"].notna()]
    return ok, len(df)


def status():
    ok, total = real_rows()
    _kb["real_rows"], _kb["trainable_rows"] = total, len(ok)
    mock = 0
    p = os.path.join(HERE, "experiment_results.csv")
    if os.path.exists(p):
        mock = sum(1 for _ in open(p)) - 1
    return {**_kb, "original_rows": mock, "real_weight": REAL_WEIGHT,
            "note": "real rows only train once a node's distance_m is set (>0)"}


def retrain(force=False):
    import train_ai
    ok, total = real_rows()
    if not force and len(ok) - _kb["rows_at_last_retrain"] < RETRAIN_EVERY_NEW:
        return {"skipped": True}
    try:
        train_ai.train_and_save_model(extra_df=ok, extra_weight=REAL_WEIGHT)
        _kb.update(last_retrain=time.strftime("%H:%M:%S"), rows_at_last_retrain=len(ok), last_error=None)
    except Exception as e:
        _kb["last_error"] = repr(e)
    return status()


def start_background_training():
    def loop():
        while True:
            time.sleep(RETRAIN_MIN_GAP_S)
            try:
                retrain()
            except Exception as e:
                _kb["last_error"] = repr(e)
    threading.Thread(target=loop, daemon=True).start()


async def coap_set_tx_power(ip, dbm, reconnect=True):
    """PUT tx_power_ddbm, save to NVM, then reconnect so the stack applies it (app.c sets it at join)."""
    from aiocoap import PUT, GET, Context, Message

    async def req(code, path, payload):
        ctx = await Context.create_client_context()
        r = await asyncio.wait_for(ctx.request(Message(code=code, uri=f"coap://[{ip}]:5683{path}",
                                                        payload=payload.encode())).response, 10)
        return r.payload.decode(errors="replace").strip()
    ddbm = int(round(dbm * 10))
    steps = {"set": await req(PUT, "/settings/parameter", f"tx_power_ddbm 0 {ddbm}"),
             "save": await req(PUT, "/settings/parameter", "save"),
             "readback": await req(GET, "/settings/parameter", "tx_power_ddbm 0")}
    if reconnect:
        steps["reconnect"] = await req(PUT, "/test/reconnect", "1000 3000")
    return {"ip": ip, "requested_dbm": dbm, "ddbm": ddbm, "steps": steps,
            "note": "node rejoins in a few seconds; the new Tx power appears on the dashboard after that"}
