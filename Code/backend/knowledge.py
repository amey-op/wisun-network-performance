"""Real-data knowledge base for the AI Tx-power model + Tx power control of the node.

* log_sample()      every real node observation (throttled) is appended to real_telemetry.csv
                    in the same schema as experiment_results.csv.
* retrain()         trains the AI on original experiment data + real rows (real rows weighted x REAL_WEIGHT).
* Background thread retrains automatically as new real rows arrive.
* coap_set_tx_power() sets tx_power_ddbm on the Node Monitoring firmware over CoAP.
"""
import asyncio
import csv
import json
import os
import threading
import time

import pandas as pd

HERE = os.path.dirname(__file__)
REAL_CSV = os.path.join(HERE, "real_telemetry.csv")
CFG_JSON = os.path.join(HERE, "node_config.json")
DATASET_CSV = os.path.join(HERE, "training_dataset.csv")   # every Pi row, labelled, interval MAC success (build_training_dataset.py)
DATASET_FROM = "2026-11-19"    # REAL_CSV rows before this (old 86d0 rows) are kept; later ones come from the dataset
COLUMNS = ["timestamp", "node_id", "node_name", "zone", "distance_m", "environment", "tx_power_dbm", "rsl_dbm",
           "fade_margin_db", "pdr_percent", "etx", "rpl_rank", "hop_count", "parent_changes", "link_grade",
           "latency_ms", "current_draw_ma", "power_mw"]
LOG_EVERY_S = 10
RETRAIN_EVERY_NEW = 50       # rows
RETRAIN_MIN_GAP_S = 300
REAL_WEIGHT = 1              # ~100k real rows now; no up-weighting needed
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


_MA = {0: 22.7, 5: 28.1, 10: 39.2, 14: 54.6, 20: 98.8}   # peak (burst-top) current per TX power, measured with the Energy Profiler (power_analysis/)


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
    return None if ma is None else round((_MA[20] - ma) / _MA[20] * 100, 1)


def log_sample(ip, hops, rtt, m, ts=None):
    now = ts or time.time()
    if (ts and ts <= _csv_last.get(ip, 0)) or now - _last_logged.get(ip, 0) < LOG_EVERY_S or "rsl_dbm" not in m:
        return        # (a replayed sample at or before the newest CSV row was already logged)
    _last_logged[ip] = now
    _csv_last[ip] = max(_csv_last.get(ip, 0), now)
    cfg = get_node_config(ip)
    tx = m.get("tx_power_dbm")
    pdr, etx = m.get("mac_tx_success_pct"), m.get("etx")      # missing stays empty (never a fake 1.0)
    churn = m.get("rpl_local_repair", 0) + m.get("rpl_global_repair", 0)
    ma = current_ma(tx)
    row = {
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%S", time.localtime(now)), "node_id": ip,
        "node_name": cfg.get("name", ip[-9:]), "zone": cfg.get("zone", ""),
        "distance_m": cfg.get("distance_m", 0), "environment": cfg.get("environment", "LOS"),
        "tx_power_dbm": tx, "rsl_dbm": m.get("rsl_dbm"),
        "fade_margin_db": None if m.get("rsl_dbm") is None else round(m["rsl_dbm"] + 96.0, 1),
        "pdr_percent": pdr, "etx": etx, "rpl_rank": m.get("rpl_rank", ""), "hop_count": hops, "parent_changes": churn,
        "link_grade": "A" if (pdr or 0) >= 95 and etx is not None and etx <= 1.2 else "B" if (pdr or 0) >= 85 else "C",
        "latency_ms": rtt, "current_draw_ma": ma, "power_mw": None if ma is None else round(ma * 3.3, 1),
    }
    with _lock:
        new = not os.path.exists(REAL_CSV)
        pd.DataFrame([row], columns=COLUMNS).to_csv(REAL_CSV, mode="a", header=new, index=False)


SENSOR_CSV = os.path.join(HERE, "sensor_readings.csv")
SENSOR_COLUMNS = ["timestamp", "node_id", "temp_c", "humidity_pct"]
_last_sensor_logged = {}
_csv_last, _csv_last_sensor = {}, {}     # newest timestamp per node already in each CSV (stops replays logging twice)


def _preload_csv_last():
    for path, store in ((REAL_CSV, _csv_last), (SENSOR_CSV, _csv_last_sensor)):
        try:
            with open(path, newline="") as f:
                for row in csv.DictReader(f):
                    try:
                        t = time.mktime(time.strptime(row["timestamp"], "%Y-%m-%dT%H:%M:%S"))
                    except (ValueError, KeyError, TypeError):
                        continue
                    if t > store.get(row.get("node_id"), 0):
                        store[row["node_id"]] = t
        except FileNotFoundError:
            pass


_preload_csv_last()


def log_sensor(ip, m, ts=None):
    """Append the node's Si7021 temperature/humidity reading to sensor_readings.csv (kept separate from the ML data)."""
    if m.get("temp_c") is None and m.get("humidity_pct") is None:
        return
    now = ts or time.time()
    if (ts and ts <= _csv_last_sensor.get(ip, 0)) or now - _last_sensor_logged.get(ip, 0) < LOG_EVERY_S:
        return
    _last_sensor_logged[ip] = now
    _csv_last_sensor[ip] = max(_csv_last_sensor.get(ip, 0), now)
    row = {"timestamp": time.strftime("%Y-%m-%dT%H:%M:%S", time.localtime(now)), "node_id": ip,
           "temp_c": m.get("temp_c"), "humidity_pct": m.get("humidity_pct")}
    with _lock:
        new = not os.path.exists(SENSOR_CSV)
        pd.DataFrame([row], columns=SENSOR_COLUMNS).to_csv(SENSOR_CSV, mode="a", header=new, index=False)


def sensor_rows(limit=500):
    if not os.path.exists(SENSOR_CSV):
        return []
    with _lock:
        df = pd.read_csv(SENSOR_CSV)
    return df.tail(limit).where(df.tail(limit).notna(), None).to_dict("records")


_ds_cache = {"mtime": None, "df": None}


def _dataset():
    """training_dataset.csv, read once and kept until the file changes (it is ~19 MB; /api/stats asks every few seconds)."""
    m = os.path.getmtime(DATASET_CSV)
    if _ds_cache["mtime"] != m:
        _ds_cache.update(mtime=m, df=pd.read_csv(DATASET_CSV, usecols=lambda c: c in COLUMNS, low_memory=False))
    return _ds_cache["df"]


def real_rows():
    """Real rows usable for training: need a known distance (>0) and a Tx power."""
    if not os.path.exists(REAL_CSV):
        return pd.DataFrame(columns=COLUMNS), 0
    with _lock:
        df = pd.read_csv(REAL_CSV)
    if os.path.exists(DATASET_CSV):
        ds = _dataset()
        end = ds["timestamp"].max()
        keep = (df["timestamp"] < DATASET_FROM) | (df["timestamp"] > end)     # rows the dataset does not cover
        df = pd.concat([df[keep], ds[[c for c in ds.columns if c in COLUMNS]]], ignore_index=True)
    ok = df[(df["distance_m"] > 0) & df["tx_power_dbm"].notna() & df["pdr_percent"].notna() & df["latency_ms"].notna() & df["etx"].notna()]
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
