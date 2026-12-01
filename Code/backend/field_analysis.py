"""Analysis of the measured field data for the dashboard's Field Analysis page (GET /api/field-analysis).

Everything is computed from training_dataset.csv (every Pi sample, labelled with place and LOS/NLOS) and cached until
that file changes. The model-vs-measured comparison is leave-one-place-out: each place is predicted by a model trained
without it, so it shows how well the model does on a place it has never seen.
"""
import json
import os
import threading

import numpy as np
import pandas as pd

from field_model import SENSITIVITY_DBM, FieldModel

HERE = os.path.dirname(os.path.abspath(__file__))
DATASET = os.path.join(HERE, "training_dataset.csv")
CURRENT_MA = {0: 22.7, 5: 28.1, 10: 39.2, 14: 54.6, 20: 98.8}   # peak (burst-top) current per TX power, measured with the Energy Profiler
MAIN_POWERS = (10, 14, 20)
# test points where the node was set to a power and never rejoined (from the test notes)
NO_JOIN = {"T3": [0], "T4": [5], "T7": [10]}
HELD_OUT_CAP = 1500                                  # rows per place x power in the leave-one-out fits
CACHE_JSON = os.path.join(HERE, "field_analysis_cache.json")
STATIC_NAMES = {"8063": "8063", "6a4b": "6a4b", "4113": "4113", "695a": "695a", "86d0": "86d0"}
_cache = {"mtime": None, "data": None}
_lock = threading.Lock()


def _r(x, n=1):
    return None if x is None or (isinstance(x, float) and np.isnan(x)) else round(float(x), n)


def _load():
    d = pd.read_csv(DATASET)
    d["t"] = pd.to_datetime(d["timestamp"])
    d["node"] = d["node_id"].str[-4:]
    d = d[(d["distance_m"] > 1) & d["tx_power_dbm"].notna()].copy()
    d["is_test"] = d["zone"].astype(str).str.match(r"^(?:T|LL)\d+$")
    d["place"] = np.where(d["is_test"], d["zone"], d["node"])
    d["kind"] = np.where(d["is_test"], "test", "static")
    d["pl"] = d["tx_power_dbm"] - d["rsl_dbm"]
    d["fm"] = d["rsl_dbm"] - SENSITIVITY_DBM
    return d


def _places(d):
    g = (d.groupby(["place", "kind", "distance_m", "environment", "tx_power_dbm"])
         .agg(rows=("rsl_dbm", "size"), rsl=("rsl_dbm", "mean"), pdr=("pdr_percent", "mean"),
              pdr_cum=("pdr_cumulative_percent", "mean"), etx=("etx", "mean"), hops=("hop_count", "mean"),
              latency=("latency_ms", "median"), rank=("rpl_rank", "mean")).reset_index())
    out = []
    for r in g.itertuples():
        out.append({"place": r.place, "kind": r.kind, "distance_m": r.distance_m, "environment": r.environment,
                    "tx": int(r.tx_power_dbm), "rows": int(r.rows), "rsl": _r(r.rsl), "pdr": _r(r.pdr, 2),
                    "pdr_cumulative": _r(r.pdr_cum, 2), "etx": _r(r.etx, 2), "hops": _r(r.hops, 2),
                    "latency_ms": _r(r.latency, 0), "rank": _r(r.rank, 0),
                    "path_loss_db": _r(r.tx_power_dbm - r.rsl), "fade_margin_db": _r(r.rsl - SENSITIVITY_DBM)})
    return out


def _diagnosis(places):
    """Per test point: how much RSL and MAC success fell going from 20 dBm down to the lowest power measured."""
    df = pd.DataFrame(places)
    out = []
    for name, g in df[df["kind"] == "test"].groupby("place"):
        g = g[(g["rows"] >= 3) & g["tx"].isin([10, 14, 20])].set_index("tx")
        if 20 not in g.index or not ({10, 14} & set(g.index)):
            continue
        hi = g.loc[20]
        lo_tx = 10 if 10 in g.index else 14                 # same step for every point: 20 -> 10 dBm (else 14)
        lo = g.loc[lo_tx]
        dtx = 20 - lo_tx
        rsl_drop, pdr_drop = hi["rsl"] - lo["rsl"], hi["pdr"] - lo["pdr"]
        if rsl_drop / dtx < 0.3:
            verdict = "unclear: the signal did not follow the power change"
        elif pdr_drop < 3:
            verdict = "margin left: signal fell, delivery held (LOS-like)"
        else:
            verdict = "at the limit: delivery fell with the signal (NLOS-like)"
        hi = hi.copy(); hi["tx"] = 20; lo = lo.copy(); lo["tx"] = lo_tx
        out.append({"place": name, "environment": hi["environment"], "distance_m": hi["distance_m"],
                    "from_tx": int(hi["tx"]), "to_tx": int(lo["tx"]), "rsl_drop_db": _r(rsl_drop),
                    "rsl_drop_per_db": _r(rsl_drop / dtx, 2), "pdr_drop_pts": _r(pdr_drop),
                    "rsl_at_20": hi["rsl"], "pdr_at_20": hi["pdr"], "verdict": verdict})
    return sorted(out, key=lambda x: x["distance_m"])


def _fade_curve(d, model):
    """MAC success against fade margin: measured (2 dB bins, every place x power group weighted equally) + model curve."""
    d = d.copy()
    d["grp"] = d["place"] + "|" + d["tx_power_dbm"].astype(str)
    d["w"] = 1.0 / d.groupby("grp")["pdr_percent"].transform("size")
    d["bin"] = (d["fm"] // 2) * 2 + 1
    out = []
    for (env, b), g in d[d["pdr_percent"].notna()].groupby(["environment", "bin"]):
        if g["w"].sum() < 0.5:
            continue
        out.append({"environment": env, "fade_margin_db": float(b),
                    "pdr": _r(np.average(g["pdr_percent"], weights=g["w"]), 2), "groups": int(g["grp"].nunique())})
    curve = []
    for fm in range(0, 61, 2):
        curve.append({"fade_margin_db": fm,
                      "LOS": _r(model.pdr_curve.predict([[fm, 0]])[0], 2),
                      "NLOS": _r(model.pdr_curve.predict([[fm, 1]])[0], 2)})
    return out, curve


def _path_loss(places, model):
    df = pd.DataFrame(places)
    pts = (df.groupby(["place", "kind", "distance_m", "environment"])["path_loss_db"].median().reset_index())
    fit = []
    for dist in [5, 7, 10, 15, 20, 25, 30, 40, 50, 60, 70, 85]:
        row = {"distance_m": dist}
        for env, (a, b) in model.pl_fit.items():
            row[env] = _r(a + b * np.log10(dist))
        fit.append(row)
    return {"points": [{k: (_r(v) if k == "path_loss_db" else v) for k, v in r.items()} for r in pts.to_dict("records")],
            "fit": fit, "exponent": model.path_loss_exponent()}


def _energy(d):
    out = []
    for env, g in d[d["tx_power_dbm"].isin(MAIN_POWERS)].groupby("environment"):
        grp = g.groupby(["place", "tx_power_dbm"])["pdr_percent"].mean().reset_index()
        for tx, gg in grp.groupby("tx_power_dbm"):
            out.append({"environment": env, "tx": int(tx), "current_ma": CURRENT_MA[int(tx)],
                        "pdr_mean": _r(gg["pdr_percent"].mean(), 2), "pdr_worst": _r(gg["pdr_percent"].min(), 2),
                        "places": int(len(gg))})
    return out


def _timelines(d):
    s = d[d["kind"] == "static"]
    out = {}
    for node, g in s.groupby("node"):
        h = g.set_index("t").resample("1h").agg({"rsl_dbm": "mean", "tx_power_dbm": "median", "rpl_rank": "mean",
                                                 "hop_count": "mean", "pdr_percent": "mean", "etx": "mean"}).dropna(how="all")
        out[node] = [{"t": t.strftime("%Y-%m-%dT%H:00"), "rsl": _r(r.rsl_dbm), "tx": _r(r.tx_power_dbm, 0),
                      "rank": _r(r.rpl_rank, 0), "hops": _r(r.hop_count, 2), "pdr": _r(r.pdr_percent, 2),
                      "etx": _r(r.etx, 2)} for t, r in h.iterrows()]
    return out


def _held_out(d, places):
    """Leave-one-place-out: predict each place's measured powers with a model that never saw that place."""
    df = pd.DataFrame(places)
    out = []
    for (place, dist, env), g in df[df["tx"].isin(MAIN_POWERS)].groupby(["place", "distance_m", "environment"]):
        train = d[d["distance_m"] != dist]
        keep = train.groupby(["place", "tx_power_dbm"]).cumcount() < HELD_OUT_CAP   # groups are weighted equally anyway
        train = train[keep]
        m = FieldModel().fit(train)
        pred = {r["tx_power"]: r for r in m.predict(dist, env, sorted(g["tx"].unique()))}
        for r in g.itertuples():
            p = pred[r.tx]
            out.append({"place": place, "distance_m": dist, "environment": env, "tx": int(r.tx), "rows": int(r.rows),
                        "measured_rsl": r.rsl, "predicted_rsl": _r(p["rsl"]),
                        "measured_pdr": r.pdr, "predicted_pdr": _r(p["pdr"], 2)})
    return out


def analysis():
    if not os.path.exists(DATASET):
        return {"error": "training_dataset.csv not found: run build_training_dataset.py"}
    mtime = os.path.getmtime(DATASET)
    with _lock:
        if _cache["mtime"] == mtime:
            return _cache["data"]
        try:                                                   # saved result from an earlier run
            saved = json.load(open(CACHE_JSON))
            if saved.get("mtime") == mtime:
                _cache.update(mtime=mtime, data=saved["data"])
                return saved["data"]
        except Exception:
            pass
        d = _load()
        model = FieldModel().fit(d)
        places = _places(d)
        fade_points, fade_curve = _fade_curve(d, model)
        data = {
            "rows": int(len(d)),
            "period": [d["t"].min().strftime("%Y-%m-%d %H:%M"), d["t"].max().strftime("%Y-%m-%d %H:%M")],
            "places": places,
            "no_join": NO_JOIN,
            "diagnosis": _diagnosis(places),
            "fade": {"points": fade_points, "curve": fade_curve},
            "path_loss": _path_loss(places, model),
            "energy": _energy(d),
            "timelines": _timelines(d),
            "held_out": _held_out(d, places),
        }
        _cache.update(mtime=mtime, data=data)
        try:
            json.dump({"mtime": mtime, "data": data}, open(CACHE_JSON, "w"))
        except Exception:
            pass
        return data
