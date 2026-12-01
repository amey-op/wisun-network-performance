# Code

Setup and run instructions: [`setup.md`](setup.md).

```
Code/
├── backend/                       Python (FastAPI) – runs on the Pi and on the laptop
│   ├── api.py                     REST API + serves the built dashboard; test runner, map, AI endpoints
│   ├── br_collector.py            Pi: polls border router (D-Bus, ping) and every node (CoAP) every 10 s
│   ├── thingspeak_push.py         Pi: uploads samples to ThingSpeak (rate-limited, spooled when offline)
│   ├── tx_relay.py                Pi: reads TX-power commands from ThingSpeak and applies them over CoAP
│   ├── thingspeak_pull.py         Laptop: reads ThingSpeak and feeds the dashboard; keeps a raw archive
│   ├── thingspeak_map.py          Field layout shared by push and pull (node id <-> address)
│   ├── knowledge.py               Logs every sample to CSV, retrains the AI, sets TX power over CoAP
│   ├── train_ai.py                Trains the models + TX-power recommendation
│   ├── field_model.py             Physics-guided model on the real data (used for predictions)
│   ├── field_analysis.py          Measured results for the Field Analysis page (/api/field-analysis)
│   ├── build_training_dataset.py  Builds training_dataset.csv from all collected data (see below)
│   ├── test_runs.py               Test-route sessions: start at a point, export per-power CSVs and summaries
│   ├── node_tracker.py            Node online/offline and reconnect tracking
│   ├── connection_monitor.py      Connection self-test page and optional UDP listener
│   ├── generate_mock_data.py      Generates the simulated starter dataset experiment_results.csv
│   ├── simulate_source.py         Fake data source for running without hardware
│   ├── run_dashboard.py           One-command launcher (any OS) for the laptop dashboard
│   ├── start.sh                   Dashboard + collector on the machine that has the border router
│   ├── start_remote.sh            Dashboard fed from ThingSpeak (border router elsewhere)
│   ├── training_dataset.csv       AI training data (102,503 rows), built from Resources/datasets
│   ├── real_telemetry.csv         Older samples logged by the laptop dashboard (also used for training)
│   ├── experiment_results.csv     Simulated starter dataset
│   ├── map_nodes.json             Campus map: border router, static nodes, test points T1–T9 with LOS/NLOS
│   ├── thingspeak.env.example     Template for ThingSpeak channel IDs and keys
│   └── static/index.html          Minimal fallback page (/live) that needs no frontend build
├── frontend/                      React + Vite dashboard (src/, public/); FieldAnalysis.jsx = graphs of the measured data
├── pi/                            Raspberry Pi deployment
│   ├── bin/wisun                  Status / logs / restart helper (`wisun help`)
│   ├── bin/set_tx_power.py        Set a node's TX power directly from the Pi
│   └── deploy/                    systemd units for backend + collector, overrides for cpcd and wsbrd
└── serial_bridge.py               Optional: forwards serial-port lines to the API
```

## Data flow

1. `br_collector.py` (Pi) reads each node every 10 s: RSL in/out, RPL rank, parent, hops, ETX, MAC counters,
   ping RTT, TX power and the sensor (if present). It posts the sample to `api.py`, which appends it to
   `real_telemetry.csv`, and hands it to `thingspeak_push.py`.
2. `thingspeak_pull.py` (laptop) reads the ThingSpeak channels and replays the samples into the laptop's `api.py`.
3. Changing TX power in the dashboard writes a command to the ThingSpeak *Commands* channel; `tx_relay.py` on the Pi
   picks it up, sets `tx_power_ddbm` on the node over CoAP, saves it and reboots the node so the new power applies.
4. The campus map gives every test point and static node a distance (border-router pin to point) and LOS/NLOS. When a
   test starts at a point, the node's samples are labelled with that distance and become training data.

## AI model

- Inputs: distance (m), TX power (dBm), LOS/NLOS. Outputs: RSL, MAC success, ETX, latency, parent changes, hops.
- `field_model.py` (trained by `train_ai.py` on every real row with a known place, saved in `wisun_tx_power_ai.pkl`):
  1. Path loss (TX − RSL) belongs to the place, not the power: per measured place the median over its powers;
     for other distances a log-distance fit per environment (PL = A + 10·n·log10 d). RSL(tx) = tx − path loss.
  2. MAC success and ETX are learned against fade margin (RSL above −96 dBm) and LOS/NLOS with monotonic gradient
     boosting, every place × power group weighted equally.
  3. A power measured at a place (≥ 3 rows) uses the measurement; an unmeasured one uses the curve shifted by how
     that place did at its measured powers. Across powers, success can only rise and ETX only fall.
  4. Hops, latency and parent changes: gradient boosting on (log distance, TX power, LOS/NLOS).
- `predict_optimal_tx_power()` tries 10, 14 and 20 dBm and returns the lowest that meets the target success rate;
  each candidate says whether it was measured or estimated. The API limits the distance to 5–85 m. The older random
  forests (with the simulated `experiment_results.csv`) are kept only as a fallback.
- `field_analysis.py` computes the Field Analysis page: diagnosis (RSL drop vs delivery drop when lowering the
  power), path loss vs distance, delivery vs fade margin, MAC-success heatmap, per-point charts, energy vs
  reliability, model vs measured on unseen places, static timelines. Cached in `field_analysis_cache.json`.

### Training dataset (`build_training_dataset.py`)

Takes every row of the Pi's 10 s log and labels it with the node's place (map distance + LOS/NLOS):
static nodes by their deployment period, the test node by its time at each test point (`all_runs.csv`;
old point names T7–T10 are translated to T6–T9).

- Static rows are kept exactly as recorded.
- Test-route rows: the node reports MAC success cumulatively since it started, so in a 5-sample window at a new power
  it still mostly reflects the previous powers. The script rebuilds it per interval (last 2 min, same power, same
  boot) from the cumulative failed-frame counter and uptime stored on ThingSpeak. The original value is kept in
  `pdr_cumulative_percent`, and `pdr_method` records how each row was computed.
- Rows without a known place (node being moved) are kept with distance 0 and not used for training.
