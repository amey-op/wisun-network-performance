"""Build the AI training set from ALL real data (Pi 10 s log + every ThingSpeak export).

Static rows are kept exactly as recorded. Only the dynamic test rows (T-points) get the interval fix below.

Why: the node only reports MAC success cumulatively since it started (and ETX/RSL are smoothed). In the tests we changed
power every ~5 samples, often without a reboot, so the cumulative value still carried the earlier power levels. Here the
success rate is rebuilt PER INTERVAL, only inside one power level of one boot:

  ThingSpeak gives, per node sample: cumulative failed frames (health field5), cumulative MAC success % (link field7) and
  uptime (health field8). Per boot the frame rate r = failed / (1 - mac/100) / uptime (median over precise points).
  For every Pi row: frames(t) = r * (t - boot), failed(t) = frames * (1 - pdr_cum/100);
  pdr_percent = 1 - d(failed) / d(frames) over the last WINDOW_S seconds at the same power in the same boot.
  The first row after a boot uses the cumulative value (it is exact then); otherwise a row with no earlier row in its
  window takes the next row's value. pdr_method says which applied; pdr_cumulative_percent keeps the original.

Locations (map distances, LOS/NLOS) come from the static deployment and the test windows in test_runs/all_runs.csv.
Rows with no known location are kept with distance_m = 0 (not trainable). The other team's node (…8870) is left out.
Usage: python build_training_dataset.py   ->  training_dataset.csv
"""
import glob
import os

import numpy as np
import pandas as pd

from thingspeak_map import MIN_VALID_ID, ip_from_node_id

HERE = os.path.dirname(os.path.abspath(__file__))
WINDOW_S = 120
OUT = os.path.join(HERE, "training_dataset.csv")
# where the raw data lives: $WISUN_DATA, else next to this file (lab laptop), else the repository's Resources/datasets
DATA = os.environ.get("WISUN_DATA") or (HERE if os.path.exists(os.path.join(HERE, "archive", "pi", "real_telemetry.csv"))
                                        else os.path.normpath(os.path.join(HERE, "..", "..", "Resources", "datasets")))

# Test points as numbered on the map (T6 was never tested, so the later points were renumbered on 1 Dec).
POINTS = {"T1": (83.1, "LOS"), "T2": (68.1, "LOS"), "T3": (52.0, "LOS"), "T9": (60.5, "LOS"),
          "T4": (36.5, "NLOS"), "T5": (21.5, "NLOS"), "T6": (20.1, "NLOS"), "T7": (30.6, "NLOS"), "T8": (46.2, "NLOS"),
          # 1 Dec runs, all with node 66da (map distances as set in all_runs.csv)
          "LL1": (72.9, "LOS"), "LL2": (95.9, "LOS"), "LL3": (73.0, "LOS"), "LL4": (96.0, "LOS")}
# names used at test time (in all_runs.csv and the export folders) -> current names
OLD_NAMES = {"T7": "T6", "T8": "T7", "T9": "T8", "T10": "T9"}
RENUMBERED_ON = pd.Timestamp("2026-12-01")   # runs that started before this still carry the old names; later runs use the new ones
# Old runs left out of training (none now). The 20 Nov "T10" run (node 4113, 2 hops, same place as the new T9) and the new T9
# (1 Dec, node 66da, 3 hops) are BOTH used: add "T10" here to drop the old one again.
EXCLUDE_OLD = set()
# static spots: (node suffix, from, to, distance, env, zone)
STATIC = [("86d0", "2026-11-20 00:52", "2026-11-29 10:53", 65.0, "NLOS", "STATIC (695a spot)"),
          ("4113", "2026-11-20 01:25", "2099-01-01", 85.0, "LOS", "STATIC"),
          ("6a4b", "2000-01-01", "2099-01-01", 28.0, "LOS", "STATIC"),
          ("8063", "2000-01-01", "2099-01-01", 6.2, "LOS", "STATIC"),
          ("695a", "2000-01-01", "2099-01-01", 65.0, "NLOS", "STATIC")]
IGNORE = ("8870",)


def load_thingspeak():
    files = sorted(set(glob.glob(os.path.join(DATA, "archive", "thingspeak_link.csv")) +
                       glob.glob(os.path.join(DATA, "test_runs/ORGANISED/STATIC/*/raw_thingspeak/*linkquality.csv"))))
    out = []
    for lf in files:
        hf = lf.replace("thingspeak_link", "thingspeak_health").replace("linkquality", "nodehealth")
        if not os.path.exists(hf):
            continue
        L, H = pd.read_csv(lf), pd.read_csv(hf)
        for d in (L, H):
            d["t"] = pd.to_datetime(d.created_at, utc=True).dt.tz_convert("Asia/Kolkata").dt.tz_localize(None)
        m = pd.merge_asof(L.sort_values("t"), H.sort_values("t")[["t", "field4", "field5", "field8"]], on="t",
                          tolerance=pd.Timedelta("5s"), direction="nearest", suffixes=("", "_h"))
        m = m[pd.to_numeric(m.field8, errors="coerce") >= MIN_VALID_ID]
        out.append(pd.DataFrame({"t": m.t, "node_id": [ip_from_node_id(int(x)) for x in m.field8],
                                 "mac": pd.to_numeric(m.field7, errors="coerce"),
                                 "failed": pd.to_numeric(m.field5_h, errors="coerce"),
                                 "retries": pd.to_numeric(m.field4_h, errors="coerce"),
                                 "uptime": pd.to_numeric(m.field8_h, errors="coerce")}))
    ts = pd.concat(out).dropna(subset=["uptime"]).drop_duplicates(["t", "node_id"]).sort_values(["node_id", "t"])
    return ts


def boots_and_rates(ts):
    """Per node: list of (boot_time, frames_per_s)."""
    res = {}
    for nid, g in ts.groupby("node_id"):
        g = g.copy()
        g["boot"] = g.t - pd.to_timedelta(g.uptime, unit="s")
        g = g.sort_values("boot")
        g["bid"] = (g.boot.diff() > pd.Timedelta("120s")).cumsum()      # same boot within 2 min of jitter
        node_rates = []
        segs = []
        for _, s in g.groupby("bid"):
            ok = s[(s.failed > 0) & (s.mac < 100) & (s.uptime > 60)]
            precise = ok[(100 - ok.mac) >= 0.5]
            use = precise if len(precise) else ok
            r = float(np.median(use.failed / (1 - use.mac / 100) / use.uptime)) if len(use) else np.nan
            segs.append([s.boot.min(), r])
            if not np.isnan(r):
                node_rates.append(r)
        fallback = float(np.median(node_rates)) if node_rates else np.nan
        res[nid] = [(b, r if not np.isnan(r) else fallback) for b, r in segs]
    return res


def label(pi):
    pi["distance_m"], pi["environment"], pi["zone"] = 0.0, "LOS", ""
    suf = pi.node_id.str[-4:]
    for n, a, b, d, e, z in STATIC:
        m = (suf == n) & (pi.t >= a) & (pi.t < b)
        pi.loc[m, ["distance_m", "environment", "zone"]] = [d, e, z]
    # all_runs.csv has two layouts (with/without duration_s); the node stays at a point from its first to its last
    # export there, including the minutes spent waiting for a power change, so the whole span is labelled
    import csv
    spans = {}
    with open(os.path.join(DATA, "test_runs", "all_runs.csv")) as f:
        for row in list(csv.reader(f))[1:]:
            point = row[3] if row[2].isdigit() else row[2]
            a, b = pd.Timestamp(row[0]), pd.Timestamp(row[1])
            if a < RENUMBERED_ON:
                if point in EXCLUDE_OLD:
                    continue
                point = OLD_NAMES.get(point, point)
            elif row[7].isdigit() and int(row[7]) == 0:
                continue                      # an accidentally started run with no rows must not stretch a point's time span
            node = next((x for x in row if x.startswith("fd12:")), None)
            if point not in POINTS or not node:
                continue
            s = spans.setdefault((node, point), [a, b])
            s[0], s[1] = min(s[0], a), max(s[1], b)
    for (node, point), (a, b) in spans.items():
        d, e = POINTS[point]
        m = (pi.node_id == node) & (pi.t >= a) & (pi.t <= b)
        pi.loc[m, ["distance_m", "environment", "zone"]] = [d, e, point]
    return pi


def interval_pdr(pi, boots):
    pi["pdr_cumulative_percent"] = pi.pdr_percent
    pi["pdr_method"] = "cumulative (no counter data)"
    pi["boot"] = pd.NaT
    pi["rate"] = np.nan
    for nid, idx in pi.groupby("node_id").groups.items():
        bl = boots.get(nid)
        if not bl:
            continue
        bt = pd.Series([b for b, _ in bl]); rt = [r for _, r in bl]
        t = pi.loc[idx, "t"]
        k = np.searchsorted(bt.values, t.values, side="right") - 1
        valid = k >= 0
        pi.loc[idx[valid], "boot"] = bt.values[k[valid]]
        pi.loc[idx[valid], "rate"] = np.array(rt)[k[valid]]
    pi.loc[~pi.zone.isin(list(POINTS)), "pdr_method"] = "as recorded (static / not at a test point)"
    has = pi.boot.notna() & pi.rate.notna() & pi.pdr_percent.notna() & pi.zone.isin(list(POINTS))   # dynamic tests only
    p = pi[has].copy()
    p["frames"] = p.rate * (p.t - p.boot).dt.total_seconds()
    p["failed"] = p.frames * (1 - p.pdr_percent / 100)
    p["grp"] = p.node_id + "|" + p.boot.astype(str) + "|" + p.tx_power_dbm.astype(str)
    p = p.sort_values(["grp", "t"])
    newv, meth = pd.Series(np.nan, index=p.index), pd.Series("", index=p.index)
    for _, g in p.groupby("grp", sort=False):
        tt = g.t.values; fr = g.frames.values; fa = g.failed.values
        j0 = np.searchsorted(tt, tt - np.timedelta64(WINDOW_S, "s"), side="left")
        vals = np.full(len(g), np.nan); ms = np.array([""] * len(g), dtype=object)
        for i in range(len(g)):
            j = j0[i]
            if j < i and fr[i] - fr[j] > 0:
                vals[i] = 100 * (1 - (fa[i] - fa[j]) / (fr[i] - fr[j])); ms[i] = "interval"
        first = (g.t.iloc[0] - g.boot.iloc[0]).total_seconds() < 300
        if np.isnan(vals[0]) and first:
            vals[0] = g.pdr_percent.iloc[0]; ms[0] = "since boot (exact)"
        s = pd.Series(vals).bfill()
        filled = np.isnan(vals) & s.notna().values
        ms[filled] = "interval (next row)"
        s = s.fillna(g.pdr_percent.reset_index(drop=True))
        ms[ms == ""] = "cumulative (single row)"
        newv.loc[g.index] = s.clip(0, 100).round(2).values
        meth.loc[g.index] = ms
    pi.loc[newv.index, "pdr_percent"] = newv
    pi.loc[meth.index, "pdr_method"] = meth
    return pi.drop(columns=["boot", "rate"])


def fix_known_issues(pi):
    """Corrections for documented problems in the raw Pi log. Nothing is dropped: a stale value is blanked (left empty) so the
    models skip that one value but still learn from the rest of the row; `fix_note` says what was changed.

    1. Stale RSL, 20 Nov test T10 (node 4113, 2 hops via 86d0): until about 00:45 the border router could not hear the 2-hop node and
       kept reporting a cached -85 dBm, whatever the power. From 00:45 the RSL is the node's own report of its parent link.
    2. Stale RSL, 30 Nov test T8 (now T7), 14 dBm: the last three rows had no parent-link reading (no rank either), so the value
       (-79 dBm) is the border router's older reading of the node. The first rows of that window (-103 dBm) are real.
    3. Hop count, 20 Nov test T10: a parsing bug in the collector (fixed about 00:44) wrote 3 for a node that was 2 hops away.
    4. Missing TX power inside a test window: filled when the nearest known power before and after (same node and point, within
       10 minutes) is the same.
    """
    pi["fix_note"] = ""

    def note(mask, text):
        pi.loc[mask, "fix_note"] = pi.loc[mask, "fix_note"].where(pi.loc[mask, "fix_note"] == "", pi.loc[mask, "fix_note"] + "; ") + text

    n4113 = pi.node_id.str.endswith("4113") & (pi.zone == "T9")
    stale = n4113 & (pi.t < "2026-11-20 00:45:00") & pi.rsl_dbm.notna()
    note(stale, "stale RSL blanked (border router's cached -85 dBm for a 2-hop node)")
    pi.loc[stale, ["rsl_dbm", "fade_margin_db"]] = np.nan
    node66 = pi.node_id.str.endswith("66da") & (pi.zone == "T7")
    stale8 = (node66 & (pi.t >= "2026-11-30 20:09:00") & (pi.t <= "2026-11-30 20:14:00") & (pi.tx_power_dbm == 14)
              & pi.rpl_rank.isna() & pi.rsl_dbm.notna())
    note(stale8, "stale RSL blanked (no parent-link reading; border router's older value)")
    pi.loc[stale8, ["rsl_dbm", "fade_margin_db"]] = np.nan
    badhop = n4113 & (pi.t <= "2026-11-20 00:46:10") & (pi.hop_count == 3)
    note(badhop, "hop count 3 -> 2 (collector parsing bug)")
    pi.loc[badhop, "hop_count"] = 2
    # missing TX power inside a test window
    for (node, zone), g in pi[pi.zone.isin(list(POINTS))].groupby(["node_id", "zone"]):
        g = g.sort_values("t")
        prev = g.tx_power_dbm.ffill(); nxt = g.tx_power_dbm.bfill()
        tprev = g.t.where(g.tx_power_dbm.notna()).ffill(); tnext = g.t.where(g.tx_power_dbm.notna()).bfill()
        ok = (g.tx_power_dbm.isna() & (prev == nxt) & ((g.t - tprev) <= pd.Timedelta("10min")) & ((tnext - g.t) <= pd.Timedelta("10min")))
        idx = g.index[ok]
        pi.loc[idx, "tx_power_dbm"] = prev[ok]
        note(pi.index.isin(idx), "TX power filled from the neighbouring rows")
    print("fixes:", pi.fix_note[pi.fix_note != ""].value_counts().to_string())
    return pi


def build():
    pi = pd.read_csv(os.path.join(DATA, "archive", "pi", "real_telemetry.csv"))
    pi["t"] = pd.to_datetime(pi.timestamp)
    pi = pi[~pi.node_id.str[-4:].isin(IGNORE)].copy()
    pi = label(pi)
    pi = interval_pdr(pi, boots_and_rates(load_thingspeak()))
    pi = fix_known_issues(pi)
    pi["link_grade"] = np.where((pi.pdr_percent >= 95) & (pi.etx <= 1.2), "A", np.where(pi.pdr_percent >= 85, "B", "C"))
    pi = pi.sort_values("t").drop(columns=["t"])
    pi.to_csv(OUT, index=False)
    return pi


if __name__ == "__main__":
    d = build()
    print(f"{len(d)} rows -> {OUT}")
    print(d.pdr_method.value_counts().to_string())
    print(d[d.distance_m > 0].groupby([d.node_id.str[-4:], "zone", "distance_m", "environment", "tx_power_dbm"])
          .agg(rows=("pdr_percent", "size"), pdr_interval=("pdr_percent", "mean"),
               pdr_cumulative=("pdr_cumulative_percent", "mean"), hops=("hop_count", "mean")).round(2).to_string())
