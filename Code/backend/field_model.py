"""Physics-guided, data-anchored TX-power model (trained on the real field data only).

Why: a plain model on (distance, TX power, LOS/NLOS) copies results between places and can "predict" that a lower
power is better, e.g. where a power was never tried or the reported TX power was wrong. This model follows the radio
physics and keeps every measurement:

1. Path loss (PL = TX power − RSL) belongs to the place, not to the power. Each measured place gets its PL (median over
   its power levels, so a mislabeled period cannot dominate). Unknown distances use a log-distance fit per
   environment: PL = A + 10·n·log10(d), where n is the path-loss exponent.  RSL(tx) = tx − PL.
2. MAC success and ETX depend on the fade margin (RSL − (−96 dBm)) and on LOS/NLOS. They are learned as curves that
   can only improve with more margin (monotonic gradient boosting, every place × power group weighted equally).
3. At a place, a power that was measured (≥ MIN_ROWS rows) uses the measurement. A power that was not measured
   uses the curve, shifted by how this place did compared with the curve at the powers that were measured.
4. Across powers at one place, success can only stay level or rise with power, and ETX can only stay level or fall
   (pool-adjacent-violators, weighted by rows), so noise cannot make 10 dBm look better than 20 dBm.
Hops, latency and parent changes come from gradient boosting on (log distance, TX power, NLOS), hops non-increasing in power.
"""
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor

SENSITIVITY_DBM = -96.0
MIN_ROWS = 3
PLACE_TOL_M = 1.5


def _pav(values, weights, increasing=True):
    """Weighted isotonic regression (pool adjacent violators) over the given order."""
    v = list(values if increasing else [-x for x in values]); w = list(weights)
    blocks = [[v[i], w[i], 1] for i in range(len(v))]
    i = 0
    while i < len(blocks) - 1:
        if blocks[i][0] > blocks[i + 1][0] + 1e-9:
            a, b = blocks[i], blocks[i + 1]
            tw = a[1] + b[1]
            blocks[i] = [(a[0] * a[1] + b[0] * b[1]) / tw, tw, a[2] + b[2]]
            del blocks[i + 1]
            i = max(i - 1, 0)
        else:
            i += 1
    out = []
    for val, _, cnt in blocks:
        out += [val] * cnt
    return out if increasing else [-x for x in out]


class FieldModel:
    def fit(self, df):
        d = df[(df["distance_m"] > 1) & df["tx_power_dbm"].notna() & df["rsl_dbm"].notna()].copy()
        d["nlos"] = (d["environment"] == "NLOS").astype(int)
        d["dist"] = d["distance_m"].round(1)
        d["pl"] = d["tx_power_dbm"] - d["rsl_dbm"]
        d["fm"] = d["rsl_dbm"] - SENSITIVITY_DBM
        d["grp"] = d["dist"].astype(str) + "|" + d["environment"] + "|" + d["tx_power_dbm"].astype(str)
        d["w"] = 1.0 / d.groupby("grp")["pl"].transform("size")
        self.groups = (d.groupby(["dist", "environment", "tx_power_dbm"])
                       .agg(n=("pl", "size"), pl=("pl", "median"), rsl=("rsl_dbm", "mean"), pdr=("pdr_percent", "mean"),
                            etx=("etx", "mean"), hops=("hop_count", "mean"), latency=("latency_ms", "median"),
                            churn=("parent_changes", "mean")).reset_index())
        self.places = self.groups.groupby(["dist", "environment"])["pl"].median().reset_index()
        self.pl_fit = {}
        for env, p in self.places.groupby("environment"):
            x = np.log10(p["dist"].values)
            if len(p) >= 2 and np.ptp(x) > 0:
                b, a = np.polyfit(x, p["pl"].values, 1)
                b = max(b, 0.0)                      # path loss cannot fall with distance
                a = float(np.mean(p["pl"].values - b * x))
            else:
                a, b = float(p["pl"].mean()), 0.0
            self.pl_fit[env] = (float(a), float(b))
        X = np.c_[d["fm"], d["nlos"]]
        self.pdr_curve = HistGradientBoostingRegressor(max_iter=200, min_samples_leaf=5, monotonic_cst=[1, 0]).fit(
            X, d["pdr_percent"].fillna(d["pdr_percent"].median()), sample_weight=d["w"])
        e = d[d["etx"].notna()]
        self.etx_curve = HistGradientBoostingRegressor(max_iter=200, min_samples_leaf=5, monotonic_cst=[-1, 0]).fit(
            np.c_[e["fm"], e["nlos"]], e["etx"], sample_weight=e["w"])
        Xg = np.c_[np.log10(d["distance_m"]), d["tx_power_dbm"], d["nlos"]]
        self.side = {}
        for col, mono in (("hop_count", -1), ("latency_ms", 0), ("parent_changes", 0)):
            ok = d[col].notna().values
            self.side[col] = HistGradientBoostingRegressor(max_iter=200, min_samples_leaf=5, monotonic_cst=[0, mono, 0]).fit(
                Xg[ok], d[col].values[ok], sample_weight=d["w"].values[ok])
        self.n_rows = len(d)
        return self

    def path_loss_exponent(self):
        return {env: round(b / 10.0, 2) for env, (a, b) in self.pl_fit.items()}

    def _place(self, distance, env):
        p = self.places[self.places["environment"] == env]
        if not len(p):
            return None
        i = (p["dist"] - distance).abs().idxmin()
        return p.loc[i] if abs(p.loc[i, "dist"] - distance) <= PLACE_TOL_M else None

    def predict(self, distance, environment="LOS", powers=(10, 14, 20)):
        env = "NLOS" if str(environment).upper() == "NLOS" else "LOS"
        nlos = int(env == "NLOS")
        powers = sorted(powers)
        place = self._place(distance, env)
        if place is not None:
            pl, dist_key = float(place["pl"]), float(place["dist"])
            g = self.groups[(self.groups["dist"] == dist_key) & (self.groups["environment"] == env)].set_index("tx_power_dbm")
        else:
            a, b = self.pl_fit.get(env, (90.0, 25.0))
            pl, g = a + b * np.log10(max(distance, 1.0)), None
        # how this place does compared with the curves, at the powers that were measured
        off_pdr = off_etx = 0.0
        if g is not None:
            m = g[g["n"] >= MIN_ROWS]
            if len(m):
                fm = (m.index.values - pl) - SENSITIVITY_DBM
                w = np.sqrt(m["n"].values)
                off_pdr = float(np.average(m["pdr"].values - self.pdr_curve.predict(np.c_[fm, [nlos] * len(m)]), weights=w))
                me = m[m["etx"].notna()]
                if len(me):
                    fme = (me.index.values - pl) - SENSITIVITY_DBM
                    off_etx = float(np.average(me["etx"].values - self.etx_curve.predict(np.c_[fme, [nlos] * len(me)]),
                                               weights=np.sqrt(me["n"].values)))
        rows = []
        for tx in powers:
            rsl = tx - pl
            fm = rsl - SENSITIVITY_DBM
            Xg = np.c_[[np.log10(max(distance, 1.0))], [tx], [nlos]]
            r = {"tx_power": tx, "rows": 0, "source": "estimated",
                 "rsl": rsl, "pdr": float(self.pdr_curve.predict([[fm, nlos]])[0]) + off_pdr,
                 "etx": float(self.etx_curve.predict([[fm, nlos]])[0]) + off_etx,
                 "hops": float(self.side["hop_count"].predict(Xg)[0]),
                 "latency": float(self.side["latency_ms"].predict(Xg)[0]),
                 "churn": float(self.side["parent_changes"].predict(Xg)[0])}
            if g is not None and tx in g.index and g.loc[tx, "n"] >= MIN_ROWS:
                s = g.loc[tx]
                r.update(rows=int(s["n"]), source="measured", rsl=float(s["rsl"]), pdr=float(s["pdr"]))
                for k, c in (("etx", "etx"), ("hops", "hops"), ("latency", "latency"), ("churn", "churn")):
                    if pd.notna(s[c]):
                        r[k] = float(s[c])
            rows.append(r)
        w = [max(r["rows"], 1) for r in rows]
        for key, inc in (("pdr", True), ("rsl", True), ("etx", False)):
            for r, v in zip(rows, _pav([r[key] for r in rows], w, increasing=inc)):
                r[key] = v
        for r in rows:
            r["pdr"] = float(np.clip(r["pdr"], 0, 100))
            r["etx"] = max(1.0, r["etx"])
            r["hops"] = max(1.0, r["hops"])
            r["path_loss_db"] = pl
            r["fade_margin"] = r["rsl"] - SENSITIVITY_DBM
        return rows
