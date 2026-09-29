# Setup and Run Guide

Wi-SUN performance-analysis dashboard for Team ILLUMINATI: a FastAPI backend that collects live data from a Wi-SUN
border router and node, and a React dashboard that shows it.

```
Code/
├── backend/            FastAPI server, live-data collector, AI Tx-power model
│   ├── api.py                  API + serves the built frontend
│   ├── br_collector.py         reads border router (D-Bus, ping) and node (CoAP) and feeds the API
│   ├── connection_monitor.py   connection self-test page (/connection-test) and optional UDP listener
│   ├── knowledge.py            logs real samples, retrains the AI, changes node Tx power over CoAP
│   ├── train_ai.py             trains the Tx-power model (random forest)
│   ├── generate_mock_data.py   generates the synthetic dataset experiment_results.csv
│   ├── simulate_source.py      fake data source for testing without hardware
│   ├── static/index.html       minimal fallback page (/live) that needs no build
│   ├── requirements.txt
│   └── start.sh                starts the API and the collector together
├── frontend/           React + Vite dashboard
├── serial_bridge.py    optional: forwards serial-port lines to the API
└── setup.md
```

## 1. Requirements

| For | Needs |
|---|---|
| Dashboard only (demo mode) | Python 3.10+, Node.js 18+ and npm |
| Live data | Also: the Wi-SUN border router running on this Linux machine (`cpcd` + `wsbrd`, see Silicon Labs' *Wi-SUN Linux Border Router* guide), `busctl` and `ping`, and a node running the *Wi-SUN Node Monitoring* firmware that has joined the network |
| Map | A Google Maps JavaScript API key |

## 2. Install

```bash
cd Code/backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt

cd ../frontend
cp .env.example .env          # then put your Google Maps API key in .env
npm install
npm run build                 # creates frontend/dist, which the backend serves
```

Optional: train the AI model file (otherwise the API uses a physics-based fallback for predictions):

```bash
cd Code/backend && .venv/bin/python train_ai.py
```

## 3. Run

```bash
cd Code/backend
./start.sh
```

Open **http://localhost:8000/**. `start.sh` runs `api.py` (port 8000) and `br_collector.py` together; Ctrl+C stops both.

- Without a border router the collector reports errors and the live panels stay empty; the rest of the dashboard still works.
- To try the connection path without hardware: `.venv/bin/python simulate_source.py`, then open http://localhost:8000/connection-test.
- To develop the frontend with hot reload: `cd Code/frontend && npm run dev` (the API must be running on port 8000).

## 3.1 Data written at runtime (not in git)

`backend/real_telemetry.csv` (real samples for the AI), `backend/node_config.json` (per-node distance and environment),
`backend/map_nodes.json` (map pins) and `backend/wisun_tx_power_ai.pkl` (trained model) are created on each machine.

## 4. What is real and what is simulated

- **Live Telemetry, Overview, connection status, Campus Mesh map**: real data from the border router and node.
- **Tx Power & Routing Studio** and the base of the **AI Optimizer**: computed from a model and the synthetic dataset `experiment_results.csv`. Real samples are added to the AI only after a node's true distance is set in the dashboard.

## 5. Troubleshooting

| Symptom | Fix |
|---|---|
| Banner: *Backend unreachable* | `api.py` is not running. Run `./start.sh`. |
| Banner: *No data from the collector* | `br_collector.py` stopped, or `wsbrd_cli status` fails. Check `cpcd` and `wsbrd` are running. |
| Map shows an error | `VITE_GOOGLE_MAPS_API_KEY` missing in `frontend/.env`; rebuild with `npm run build`. |
| `ModuleNotFoundError` | Use the venv: `.venv/bin/python …` or `./start.sh`. |
| Node offline after changing Tx power | It reconnects; this normally takes 20–60 s. |
