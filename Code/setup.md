# Setup and Run Guide

There are three ways to run it:

| Mode | Where | What you need |
|---|---|---|
| **A. Dashboard + data only** (review / analysis) | Any computer | Python 3.10+, Node.js 18+ (22 tested) and npm |
| **B. Remote dashboard** (how the project ran) | Laptop, border router on a Raspberry Pi elsewhere | A + ThingSpeak channel IDs/keys in `backend/thingspeak.env` |
| **C. Border router + collector** | Raspberry Pi 5 / Linux machine with the RCP on USB | `cpcd` + `wsbrd` built from Silicon Labs, nodes running *Wi-SUN Node Monitoring* |

Dependencies are not in the repository; install them with the commands below.

## 1. Install (all modes)

```bash
git clone git@github.com:ESW-M26/esw-m26-32_illuminati.git
cd esw-m26-32_illuminati/Code

# Python backend
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt          # fastapi uvicorn pandas numpy scikit-learn requests pyserial aiocoap

# Train the AI model (creates wisun_tx_power_ai.pkl, ~10 s)
.venv/bin/python -c "import knowledge; print(knowledge.retrain(force=True))"

# Frontend
cd ../frontend
cp .env.example .env            # put a Google Maps JavaScript API key in .env (only the map needs it)
npm install
npm run build                   # creates frontend/dist, which the backend serves
```

## 2. Run

**A. Dashboard only**

```bash
cd Code/backend
.venv/bin/python api.py
```

Open http://localhost:8000/. The AI Optimizer, campus map (test points, distances, LOS/NLOS) and guide work without
any hardware. Live panels stay empty.

**B. Remote dashboard (live data via ThingSpeak)**

```bash
cd Code/backend
cp thingspeak.env.example thingspeak.env      # fill in the channel IDs, read keys and the commands write key
./start_remote.sh                             # or, on any OS:  python run_dashboard.py
```

Open http://localhost:8000/. Samples arrive about every 1–2 min per node (ThingSpeak free-plan limit). TX-power
changes are sent through the Commands channel and applied by the Pi.

**C. Raspberry Pi (border router + collector)**

1. Build and install `cpcd` and `wsbrd` following Silicon Labs' *Wi-SUN Linux Border Router* guide. Use region IN,
   channel plan 40, PHY mode 3, FAN 1.1 and prefix `fd12:3456::/64` in `/etc/wsbrd.conf`.
2. Copy `Code/backend` to `~/32_WISUN/backend` on the Pi, create the venv as in step 1 and put the **write** keys and
   the commands read key in `thingspeak.env`.
3. Install the services:

```bash
sudo cp ~/32_WISUN/pi/deploy/32wisun-backend.service ~/32_WISUN/pi/deploy/32wisun-collector.service /etc/systemd/system/
sudo mkdir -p /etc/systemd/system/cpcd.service.d /etc/systemd/system/wisun-borderrouter.service.d
sudo cp ~/32_WISUN/pi/deploy/cpcd-override.conf /etc/systemd/system/cpcd.service.d/override.conf
sudo cp ~/32_WISUN/pi/deploy/wisun-borderrouter-override.conf /etc/systemd/system/wisun-borderrouter.service.d/override.conf
sudo systemctl daemon-reload
sudo systemctl enable --now cpcd wisun-borderrouter 32wisun-backend 32wisun-collector
```

4. Check with `~/32_WISUN/pi/bin/wisun status` (other commands: `wisun help`).

**Without hardware:** `cd Code/backend && ./start.sh` in one terminal and `.venv/bin/python simulate_source.py` in
another sends fake samples (see http://localhost:8000/connection-test).

## 3. Rebuild the training data and retrain

All raw data is in `Resources/datasets/`. To rebuild `backend/training_dataset.csv` from it and retrain:

```bash
cd Code/backend
.venv/bin/python build_training_dataset.py
.venv/bin/python -c "import knowledge; print(knowledge.retrain(force=True))"
```

`build_training_dataset.py` reads `../../Resources/datasets` by default; set `WISUN_DATA=/path` to use another copy.
The running dashboard also retrains by itself when new labelled rows arrive. You can also use the AI Optimizer
page or `POST /api/knowledge-base/retrain`.

## 4. Running a test at a point (dashboard)

1. Campus Mesh Topology → Test route → choose the node under test.
2. Put the node at the point and click **Start test here** on that point. Its samples are now labelled with the
   point's distance and LOS/NLOS.
3. Set the TX power. The node is rebooted to apply it and is away for 1–3 min.
4. Wait for 5+ samples per power, then click **Finish & export**. The CSVs go to `backend/test_runs/<date>/`.

## 5. Troubleshooting

| Symptom | Fix |
|---|---|
| Banner *Backend unreachable* | `api.py` is not running: start it as in section 2 |
| No live data (mode B) | Check `thingspeak.env` keys, and on the Pi `wisun status` / `wisun logs` |
| Pi hears no nodes for a long time | `sudo systemctl restart cpcd && sleep 8 && sudo systemctl restart wisun-borderrouter` |
| Node offline after a TX-power change | Normal for 1–3 min (reboot). At very low power it may not rejoin: bring it near the border router, set 20 dBm, power-cycle |
| Map shows an error | Missing or over-quota `VITE_GOOGLE_MAPS_API_KEY` in `frontend/.env`; rebuild with `npm run build`. The rest of the page still works |
| `ModuleNotFoundError` | Use the venv: `.venv/bin/python …` |
| AI predictions look generic | The model file is missing: run the retrain command in section 1 |
