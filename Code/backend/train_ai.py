import pandas as pd
import numpy as np
import os
import pickle
from sklearn.ensemble import RandomForestRegressor
from sklearn.model_selection import train_test_split
from sklearn.metrics import mean_squared_error

def train_and_save_model(extra_df=None, extra_weight=1):
    csv_path = os.path.join(os.path.dirname(__file__), "experiment_results.csv")
    if not os.path.exists(csv_path):
        print("CSV data not found. Please run generate_mock_data.py first.")
        return

    print("Loading comprehensive Wi-SUN Tx Power telemetry dataset...")
    df = pd.read_csv(csv_path)
    if extra_df is not None and len(extra_df):
        # real measurements from the live network, weighted so they matter next to the 2,500 original rows
        df = pd.concat([df] + [extra_df[df.columns.intersection(extra_df.columns)]] * int(extra_weight), ignore_index=True)
        print(f"Including {len(extra_df)} real samples x{extra_weight}")

    # Features: distance_m, tx_power_dbm, is_nlos (1 if NLOS, 0 if LOS)
    df["is_nlos"] = (df["environment"] == "NLOS").astype(int)
    X = df[["distance_m", "tx_power_dbm", "is_nlos"]]

    targets = {
        "pdr_model": df["pdr_percent"],
        "rsl_model": df["rsl_dbm"],
        "etx_model": df["etx"],
        "latency_model": df["latency_ms"],
        "parent_churn_model": df["parent_changes"],
        "hops_model": df["hop_count"],
    }

    trained_models = {}
    for name, y in targets.items():
        ok = y.notna()            # a value blanked as stale / missing is skipped for this target only, the row still trains the others
        X_t, y = X[ok], y[ok]
        X_train, X_test, y_train, y_test = train_test_split(X_t, y, test_size=0.2, random_state=42)
        model = RandomForestRegressor(n_estimators=100, random_state=42)
        model.fit(X_train, y_train)
        pred = model.predict(X_test)
        mse = mean_squared_error(y_test, pred)
        print(f"Trained {name}: MSE = {mse:.3f}")
        trained_models[name] = model

    if extra_df is not None and len(extra_df):
        # physics-guided model on the real field data (see field_model.py); used for predictions when present
        from field_model import FieldModel
        fm = FieldModel().fit(extra_df)
        trained_models["field_model"] = fm
        print(f"Trained field_model on {fm.n_rows} real rows, path-loss exponent {fm.path_loss_exponent()}")

    model_path = os.path.join(os.path.dirname(__file__), "wisun_tx_power_ai.pkl")
    with open(model_path, 'wb') as f:
        pickle.dump(trained_models, f)
    
    print(f"Adaptive Tx Power AI multi-output models saved successfully to {model_path}!")

def predict_optimal_tx_power(distance: float, target_pdr: float, environment: str = "LOS"):
    model_path = os.path.join(os.path.dirname(__file__), "wisun_tx_power_ai.pkl")
    models = {}
    if os.path.exists(model_path):
        try:
            with open(model_path, 'rb') as f:
                models = pickle.load(f)
        except Exception:
            pass

    tx_powers = [10, 14, 20] # in dBm
    tx_current_map = {10: 39.2, 14: 54.6, 20: 98.8}   # measured burst-top current (Energy Profiler)
    is_nlos = 1 if environment.upper() == "NLOS" else 0

    candidates = []

    field = models.get("field_model") if models else None
    measured = {}
    if field is not None:
        for r in field.predict(distance, environment, tx_powers):
            measured[r["tx_power"]] = r

    for tx in tx_powers:
        if tx in measured:
            r = measured[tx]
            pred_pdr, pred_rsl, pred_etx = r["pdr"], r["rsl"], r["etx"]
            pred_lat, pred_churn, pred_hops = r["latency"], r["churn"], r["hops"]
        elif models and "pdr_model" in models:
            inp = pd.DataFrame({
                "distance_m": [distance],
                "tx_power_dbm": [tx],
                "is_nlos": [is_nlos]
            })
            pred_pdr = float(models["pdr_model"].predict(inp)[0])
            pred_rsl = float(models["rsl_model"].predict(inp)[0])
            pred_etx = float(models["etx_model"].predict(inp)[0]) if "etx_model" in models else 1.1
            pred_lat = float(models["latency_model"].predict(inp)[0]) if "latency_model" in models else 75.0
            pred_churn = float(models["parent_churn_model"].predict(inp)[0]) if "parent_churn_model" in models else 1.0
            pred_hops = float(models["hops_model"].predict(inp)[0]) if "hops_model" in models else None
        else:
            # Physics-based log-distance path loss fallback
            n = 3.4 if is_nlos else 2.2
            pl = 38.0 + 10 * n * np.log10(max(10, distance))
            pred_rsl = tx - pl
            fade = pred_rsl - (-96.0)
            if fade >= 10:
                pred_pdr = 99.2
                pred_etx = 1.02
                pred_churn = 0.2
            elif fade >= 5:
                pred_pdr = 94.0
                pred_etx = 1.15
                pred_churn = 1.1
            else:
                pred_pdr = max(5.0, 50.0 + fade * 7)
                pred_etx = 2.2
                pred_churn = 4.0
            pred_lat = 65.0 + (pred_etx - 1.0) * 60
            pred_hops = None

        pred_pdr = max(0.0, min(100.0, round(pred_pdr, 1)))
        pred_rsl = round(pred_rsl, 1)
        pred_etx = max(1.0, round(pred_etx, 2))
        pred_lat = max(35.0, round(pred_lat, 1))
        pred_churn = max(0.0, round(pred_churn, 1))
        fade_margin = round(pred_rsl - (-96.0), 1)

        candidates.append({
            "tx_power": tx,
            "pdr": pred_pdr,
            "rsl": pred_rsl,
            "etx": pred_etx,
            "latency": pred_lat,
            "churn": pred_churn,
            "fade_margin": fade_margin,
            "hops": None if pred_hops is None else round(pred_hops, 1),
            "source": measured[tx]["source"] if tx in measured else "model",
            "rows": measured[tx]["rows"] if tx in measured else 0,
            "current_ma": tx_current_map[tx]
        })

    # Pick the optimum: lowest Tx power that satisfies target_pdr with minimal churn
    best = None
    for cand in candidates:
        if cand["pdr"] >= target_pdr:
            best = cand
            break

    # If none satisfies target_pdr, choose 20dBm
    if best is None:
        best = candidates[-1]

    # Goldilocks Zone rationale
    if best["tx_power"] == 10:
        goldilocks_reason = "Short-range Goldilocks Zone: 10 dBm comfortably satisfies SLA (>95%) while saving 60% of the transmit current and eliminating RF co-channel saturation."
    elif best["tx_power"] == 14:
        goldilocks_reason = "Balanced Goldilocks Zone: 14 dBm delivers rock-solid reliability (>95%) with 45% less transmit current compared to peak power, avoiding network churn."
    else:
        goldilocks_reason = "Maximum Reach Mode: 20 dBm required to penetrate dense obstruction / distance, trading energy consumption for link survival."

    # Link grade
    if best["pdr"] >= 95.0 and best["etx"] <= 1.2 and best["churn"] <= 1.5:
        link_grade = "A"
    elif best["pdr"] >= 85.0:
        link_grade = "B"
    else:
        link_grade = "C"

    # Topology stability score
    if best["churn"] <= 1.0:
        stability_desc = "Optimal (Zero Churn)"
        stability_color = "emerald"
    elif best["churn"] <= 2.5:
        stability_desc = "Good (Low Parent Flap)"
        stability_color = "amber"
    else:
        stability_desc = "Unstable (Frequent Reconnection)"
        stability_color = "rose"

    power_savings_pct = round(((98.8 - best["current_ma"]) / 98.8) * 100.0, 1)

    return {
        "distance_m": distance,
        "target_pdr_percent": target_pdr,
        "environment": environment,
        "recommended_tx_power_dbm": best["tx_power"],
        "predicted_pdr_percent": best["pdr"],
        "expected_rsl_dbm": best["rsl"],
        "predicted_etx": best["etx"],
        "predicted_latency_ms": best["latency"],
        "predicted_parent_changes": best["churn"],
        "predicted_hops": best["hops"],
        "fade_margin_db": best["fade_margin"],
        "current_draw_ma": best["current_ma"],
        "power_savings_pct": power_savings_pct,
        "link_grade": link_grade,
        "stability_desc": stability_desc,
        "stability_color": stability_color,
        "goldilocks_reason": goldilocks_reason,
        "all_candidates": candidates
    }

if __name__ == "__main__":
    train_and_save_model()
