import pandas as pd
import numpy as np
import random
import os

# Set seed for reproducibility
np.random.seed(42)
random.seed(42)

NUM_SAMPLES = 2500

# Campus Nodes for Team Illuminati Wi-SUN Deployment at IIIT Hyderabad
nodes_config = [
    {
        "id": "node-v1",
        "name": "Vindhya Corridor Node",
        "zone": "Vindhya Academic Corridor",
        "distance_m": 120,
        "env": "NLOS",
        "hop": 1
    },
    {
        "id": "node-n1",
        "name": "Nilgiri Academic Node",
        "zone": "Nilgiri West Wing",
        "distance_m": 185,
        "env": "NLOS",
        "hop": 2
    },
    {
        "id": "node-bb1",
        "name": "Sports Arena Field Station",
        "zone": "Sports Field (Open LOS)",
        "distance_m": 95,
        "env": "LOS",
        "hop": 1
    },
    {
        "id": "node-hl1",
        "name": "Himalaya Lecture Hall Station",
        "zone": "Auditorium Corridor",
        "distance_m": 240,
        "env": "NLOS",
        "hop": 2
    },
    {
        "id": "node-rs1",
        "name": "Research Street Deep Test Point",
        "zone": "Deep Corridor (Multipath)",
        "distance_m": 310,
        "env": "NLOS",
        "hop": 2
    }
]

# Tx power levels available on Silicon Labs EFR32xG28
tx_powers = [10, 14, 20] # in dBm
# Current draw in active Tx mode: 10dBm ~ 35mA, 14dBm ~ 58mA, 20dBm ~ 125mA
tx_current_map = {10: 35.0, 14: 58.0, 20: 125.0}

timestamps = pd.date_range(start="2026-09-08 00:00:00", periods=NUM_SAMPLES, freq="1.2min")

rows = []
for ts in timestamps:
    node = random.choice(nodes_config)
    tx_power = random.choice(tx_powers)
    dist = node["distance_m"] + np.random.randint(-8, 12)
    dist = max(15, dist)
    env = node["env"]

    # Log-distance path loss model:
    # PL(d) = PL(d0) + 10 * n * log10(d/d0) + X_sigma
    # Path loss exponent n: 2.2 for LOS, 3.4 for campus NLOS corridor
    n = 2.2 if env == "LOS" else 3.4
    pl0 = 38.0 # path loss at 1m for 868MHz
    shadowing = np.random.normal(0, 2.5)
    path_loss = pl0 + 10 * n * np.log10(dist) + shadowing

    rsl = tx_power - path_loss
    rsl = round(float(np.clip(rsl, -108, -35)), 1)

    # Receiver sensitivity threshold for Wi-SUN 2-FSK 50kbps is ~ -96 dBm
    rx_sens = -96.0
    fade_margin = round(rsl - rx_sens, 1)

    # Packet Delivery Ratio (PDR)
    # High Tx power (20dBm) at close distances introduces slight packet collision penalty due to RF saturation
    rf_saturation_penalty = 0.0
    if tx_power == 20 and dist < 80:
        rf_saturation_penalty = np.random.uniform(1.5, 4.0)

    if fade_margin >= 14.0:
        pdr = np.random.uniform(98.8, 100.0) - rf_saturation_penalty
    elif fade_margin >= 8.0:
        pdr = np.random.uniform(94.0, 99.0) - rf_saturation_penalty
    elif fade_margin >= 2.0:
        pdr = np.random.uniform(75.0, 92.0)
    elif fade_margin >= -4.0:
        pdr = np.random.uniform(35.0, 68.0)
    else:
        pdr = np.random.uniform(0.0, 20.0)

    pdr = round(float(np.clip(pdr, 0.0, 100.0)), 1)

    # Expected Transmission Count (ETX)
    # ETX = 1 / (PDR_f * PDR_r) where PDR is packet delivery ratio
    if pdr >= 99.0:
        etx = round(float(np.random.uniform(1.00, 1.04)), 2)
    elif pdr >= 95.0:
        etx = round(float(np.random.uniform(1.04, 1.15)), 2)
    elif pdr >= 85.0:
        etx = round(float(np.random.uniform(1.18, 1.45)), 2)
    elif pdr >= 70.0:
        etx = round(float(np.random.uniform(1.48, 1.95)), 2)
    elif pdr >= 40.0:
        etx = round(float(np.random.uniform(2.10, 3.20)), 2)
    else:
        etx = round(float(np.random.uniform(3.50, 5.00)), 2)

    # Wi-SUN RPL Rank calculation (MinHopRankIncrease = 256)
    hop = node["hop"]
    base_rank = 256 * (hop + 1)
    rpl_rank = int(base_rank + (etx - 1.0) * 256 + np.random.randint(-20, 20))

    # Parent Changes / Stability:
    # Modeled according to Slide 2: High power (20dBm) leads to devices talking over each other (interference),
    # causing parent flapping. Weak power (10dBm at >180m) causes signal dropouts and reconnects.
    if tx_power == 20 and dist < 120:
        parent_changes = np.random.choice([2, 3, 4, 5], p=[0.3, 0.4, 0.2, 0.1])
    elif tx_power == 10 and dist > 180:
        parent_changes = np.random.choice([3, 4, 5, 6], p=[0.2, 0.4, 0.3, 0.1])
    elif fade_margin >= 10.0:
        parent_changes = np.random.choice([0, 1], p=[0.85, 0.15])
    elif fade_margin >= 4.0:
        parent_changes = np.random.choice([1, 2], p=[0.65, 0.35])
    else:
        parent_changes = np.random.choice([3, 4, 5, 7], p=[0.2, 0.3, 0.3, 0.2])

    # Link Quality Grade (inspired by Poojitha's benchmark evaluation)
    if pdr >= 95.0 and etx <= 1.20 and parent_changes <= 1:
        link_grade = "A"
    elif pdr >= 85.0 and etx <= 1.60:
        link_grade = "B"
    else:
        link_grade = "C"

    current_ma = tx_current_map[tx_power] + np.random.uniform(-1.0, 1.0)
    power_mw = round(3.3 * current_ma, 1)
    latency_ms = round(45 + (hop * 28) + (etx - 1.0) * 55 + np.random.uniform(2, 12), 1)

    rows.append({
        "timestamp": ts.isoformat(),
        "node_id": node["id"],
        "node_name": node["name"],
        "zone": node["zone"],
        "distance_m": dist,
        "environment": env,
        "tx_power_dbm": tx_power,
        "rsl_dbm": rsl,
        "fade_margin_db": fade_margin,
        "pdr_percent": pdr,
        "etx": etx,
        "rpl_rank": rpl_rank,
        "hop_count": hop,
        "parent_changes": int(parent_changes),
        "link_grade": link_grade,
        "latency_ms": latency_ms,
        "current_draw_ma": round(current_ma, 1),
        "power_mw": power_mw
    })

df = pd.DataFrame(rows)

output_path = os.path.join(os.path.dirname(__file__), "experiment_results.csv")
df.to_csv(output_path, index=False)
print(f"Generated comprehensive Wi-SUN telemetry dataset at {output_path} with {len(df)} records.")
