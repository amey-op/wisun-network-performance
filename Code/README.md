# Code

Installation and run instructions: [`../INSTALL.md`](../INSTALL.md). Overview of the whole project: [`../README.md`](../README.md).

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
│   ├── training_dataset.csv       AI training data (109,360 rows), built from Resources/datasets
│   ├── real_telemetry.csv         Older samples logged by the laptop dashboard (also used for training)
│   ├── experiment_results.csv     Simulated starter dataset
│   ├── map_nodes.json             Campus map: border router, static nodes, test points T1–T9 and LL1–LL4 with LOS/NLOS
│   ├── thingspeak.env.example     Template for ThingSpeak channel IDs and keys
│   └── static/index.html          Minimal fallback page (/live) that needs no frontend build
├── frontend/                      React + Vite dashboard (src/, public/); FieldAnalysis.jsx = graphs of the measured data
├── pi/                            Raspberry Pi deployment
│   ├── bin/wisun                  Status / logs / restart helper (`wisun help`)
│   ├── bin/wisun_roles.py         Upload scheduler commands: roles, mode, on/off (called by `wisun`)
│   ├── bin/set_tx_power.py        Set a node's TX power directly from the Pi
│   ├── config/                    wsbrd.conf and cpcd.conf as used on the Pi
│   ├── deploy/                    systemd units for backend + collector, overrides for cpcd and wsbrd, cheatsheet
│   ├── scheduler/                 Upload scheduler: C queues (c/), Python worker, tests, replay tool (own README)
│   └── commands.txt               Commands used while bringing up the border router
└── serial_bridge.py               Optional: forwards serial-port lines to the API
```

## Data flow

1. `br_collector.py` (Pi) reads each node every 10 s: RSL in/out, RPL rank, parent, hops, ETX, MAC counters,
   ping RTT, TX power and the sensor (if present). It posts the sample to `api.py`, which appends it to
   `real_telemetry.csv`, and hands it to `thingspeak_push.py`.
2. `thingspeak_pull.py` (laptop) reads the ThingSpeak channels and replays the samples into the laptop's `api.py`.
3. The upload scheduler (when switched on with `wisun sched on`) replaces the plain uploader: it gives each node a share of
   the 20 s ThingSpeak slots according to its role (testing / normal / ignore) and the mode (mixed / testing-only).
   The Upload Control page and `wisun roles` change it. Everything is still stored on the Pi.
4. Changing TX power in the dashboard writes a command to the ThingSpeak *Commands* channel; `tx_relay.py` on the Pi
   picks it up, sets `tx_power_ddbm` on the node over CoAP, saves it and reboots the node so the new power applies.
5. The campus map gives every test point and static node a distance (border-router pin to point) and LOS/NLOS. When a
   test starts at a point, the node's samples are labelled with that distance and become training data.

## AI model

- Inputs: distance (m), TX power (dBm), LOS/NLOS. Outputs: RSL, MAC success, ETX, latency, parent changes, hops.
- `field_model.py` (trained by `train_ai.py` on every real row with a known place, saved in `wisun_tx_power_ai.pkl`):
  1. The signal level at a place is learned from the measurements, so it follows the TX power: RSL(tx) = tx − the loss
     measured at that place. Distances that were not measured use a fit over the measured places, per environment.
  2. MAC success and ETX are learned from the signal level and LOS/NLOS with monotonic gradient
     boosting, every place × power group weighted equally.
  3. A power measured at a place (≥ 3 rows) uses the measurement; an unmeasured one uses the curve shifted by how
     that place did at its measured powers. Across powers, success can only rise and ETX only fall.
  4. Hops, latency and parent changes: gradient boosting on (log distance, TX power, LOS/NLOS).
- `predict_optimal_tx_power()` tries 10, 14 and 20 dBm and returns the lowest that meets the target success rate;
  each candidate says whether it was measured or estimated. The API limits the distance to 5–96 m (the range measured). The older random
  forests (with the simulated `experiment_results.csv`) are kept only as a fallback.
- `field_analysis.py` computes the Field Analysis page: diagnosis (RSL drop vs delivery drop when lowering the
  power), path loss vs distance, delivery vs fade margin, MAC-success heatmap, per-point charts, power profile,
  an AI prediction check (measured against predicted for each place, built from the model-vs-measured data), static timelines. Cached in `field_analysis_cache.json`.

### Training dataset (`build_training_dataset.py`)

Takes every row of the Pi's 10 s log (109,360 rows, 19 Nov → 1 Dec) and labels it with the node's place (map distance + LOS/NLOS):
static nodes by their deployment period, the test node by its time at each test point (`all_runs.csv`;
old point names T7–T10 are translated to T6–T9).

- Static rows are kept exactly as recorded.
- Test-route rows: the node reports MAC success cumulatively since it started, so in a 5-sample window at a new power
  it still mostly reflects the previous powers. The script rebuilds it per interval (last 2 min, same power, same
  boot) from the cumulative failed-frame counter and uptime stored on ThingSpeak. The original value is kept in
  `pdr_cumulative_percent`, and `pdr_method` records how each row was computed.
- Documented problems in the raw log are fixed without dropping rows (the `fix_note` column says what changed): stale
  RSL values are blanked (the border router's cached −85 dBm for a 2-hop node, 20 Nov T10 run; three rows of the 30 Nov T8 run at
  14 dBm), a collector bug that wrote 3 hops for a 2-hop node is corrected, and a missing TX power inside a test window is filled
  from its neighbours.
- Rows without a known place (node being moved) are kept with distance 0 and not used for training.
- Run names from before 1 Dec use the old point names (T7–T10 → T6–T9); the 1 Dec runs (T9 at 60.5 m, LL1–LL4) use the new ones.
  A run with no rows (an accidentally started test) is ignored.
