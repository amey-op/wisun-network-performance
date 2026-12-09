# Installation and Run Guide

How to install and run the project. For what the project is, what is implemented and where everything lives, see the
[README](README.md).

There are four ways to run it:

| Mode | Where | What you need |
|---|---|---|
| **A. Dashboard + data only** (review, analysis) | Any computer | Python 3.10+, Node.js 20.19+ on the 20.x line or 22.12+, and npm |
| **B. Remote dashboard** (how the project ran) | Laptop, border router on a Raspberry Pi elsewhere | A + ThingSpeak channel IDs and keys in `Code/backend/thingspeak.env` |
| **C. Border router + collector** | Raspberry Pi 5 / Linux machine with the RCP on USB | `cpcd` + `wsbrd` from Silicon Labs, nodes running *Wi-SUN Node Monitoring* |
| **D. Upload scheduler** (optional, on the Pi) | The same Pi | C compiler (`make`), mode C running |

Dependencies are not in the repository; install them with the commands below.

## 1. Install (all modes)

```bash
git clone https://github.com/amey-op/wisun-network-performance.git
cd wisun-network-performance/Code

# Python backend
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt          # fastapi uvicorn pandas numpy scikit-learn requests pyserial aiocoap

# Train the AI model (creates wisun_tx_power_ai.pkl, about 10 s)
.venv/bin/python -c "import knowledge; print(knowledge.retrain(force=True))"

# Frontend
cd ../frontend
npm ci
npm run build                   # creates frontend/dist, which the backend serves
```

## 2. Run the dashboard

**A. Dashboard with the included data**

```bash
cd Code/backend
.venv/bin/python -m uvicorn api:app --host 127.0.0.1 --port 8000
```

Open http://localhost:8000/. Use **Field Analysis** to browse measured link and power results, then try
**AI Optimizer** with the recorded distances and LOS/NLOS conditions. Live panels require a telemetry source.
To enable the campus basemap, copy `Code/frontend/.env.example` to `Code/frontend/.env`, set
`VITE_GOOGLE_MAPS_API_KEY` to your own browser-restricted Google Maps JavaScript key, then rebuild the frontend.

**B. Remote dashboard (live data through ThingSpeak)**

```bash
cd Code/backend
cp thingspeak.env.example thingspeak.env      # fill in the channel IDs, the READ keys and the commands WRITE key
./start_remote.sh                             # or, on any OS:  python run_dashboard.py
```

Open http://localhost:8000/. `start_remote.sh` starts the dashboard backend (`api.py`) and the ThingSpeak puller
(`thingspeak_pull.py`). The frontend is already built, so nothing else needs to start. Samples arrive about every 1 to 2
minutes per node (ThingSpeak free-plan limit). TX-power and scheduler changes are sent through the Commands channel and
applied by the Pi after about 10 to 25 s.

**Without hardware, with fake samples:** `cd Code/backend && ./start.sh` in one terminal and
`.venv/bin/python simulate_source.py` in another (see http://localhost:8000/connection-test).

## 3. Raspberry Pi: border router and collector (mode C)

The Pi keeps the project in `~/32_WISUN/` with this layout (it mirrors the repository):

| On the Pi | In the repository |
|---|---|
| `~/32_WISUN/backend/` | `Code/backend/` |
| `~/32_WISUN/bin/` (`wisun`, `wisun_roles.py`, `set_tx_power.py`) | `Code/pi/bin/` |
| `~/32_WISUN/deploy/` (systemd units and overrides) | `Code/pi/deploy/` |
| `~/32_WISUN/config/` (links to the two config files below) | `Code/pi/config/` |
| `~/32_WISUN/scheduler/` | `Code/pi/scheduler/` |

1. Build and install `cpcd` and `wsbrd` following Silicon Labs' *Wi-SUN Linux Border Router* guide, with the xG28
   board running the RCP firmware on USB.
2. Use the project's configuration files: `Code/pi/config/wsbrd.conf` goes to `/etc/wsbrd.conf` (FAN 1.1, region IN,
   channel plan 40, PHY mode 3, prefix `fd12:3456::/64`) and `Code/pi/config/cpcd.conf` goes to
   `/usr/local/etc/cpcd.conf`. Check `uart_device_file` against `ls /dev/ttyACM*`.
3. Copy the repository folders to `~/32_WISUN/` as in the table, create the venv as in section 1 and create
   `~/32_WISUN/backend/thingspeak.env` with the **write** keys for the three data channels and the **read** key for the
   commands channel (template: `thingspeak.env.example`).
4. Install the services:

```bash
cd ~/32_WISUN/deploy
sudo cp 32wisun-backend.service 32wisun-collector.service /etc/systemd/system/
sudo mkdir -p /etc/systemd/system/cpcd.service.d /etc/systemd/system/wisun-borderrouter.service.d
sudo cp cpcd-override.conf /etc/systemd/system/cpcd.service.d/override.conf
sudo cp wisun-borderrouter-override.conf /etc/systemd/system/wisun-borderrouter.service.d/override.conf
sudo systemctl daemon-reload
sudo systemctl enable --now cpcd wisun-borderrouter 32wisun-backend 32wisun-collector
echo "alias wisun='$HOME/32_WISUN/bin/wisun'" >> ~/.bashrc && source ~/.bashrc
```

5. Check with `wisun status`. Other commands: `wisun help`.

| Command | What it does |
|---|---|
| `wisun status` | Services, radio USB, internet, upload queue, last sample, scheduler, backend |
| `wisun nodes` | Nodes that joined the border router (the network keys are not printed) |
| `wisun logs`, `radio`, `cpcd`, `backend`, `upload` | Live logs of the collector, wsbrd, cpcd, backend, ThingSpeak upload |
| `wisun errors`, `wisun data` | Recent errors; the last rows saved on the Pi |
| `wisun roles` | Upload scheduler mode and each node's role |
| `wisun test`, `normal`, `ignore` `<node>` | Set a node's role (node = last hex group, for example `66da`) |
| `wisun mode mixed`, `testing-only` | Upload mode |
| `wisun sched on`, `off` | Switch the scheduler on, or back to the old uploader |
| `wisun restart` | Restart cpcd, wsbrd, backend and collector in the right order |

## 4. Upload scheduler (mode D, optional)

The scheduler decides which node uses each 20 s ThingSpeak upload slot (see `Code/pi/scheduler/README.md`).

```bash
cd ~/32_WISUN/scheduler/c
make all                    # builds the C queue program for this machine (the Pi is aarch64)
make test                   # optional self-test
wisun sched on              # switch the collector over to the scheduler
wisun roles                 # check
```

The sample policy starts in mixed mode with a 2:1 testing-to-normal split. All nodes enter the normal queue until you assign a role. Without the scheduler, the collector uses the original uploader. `wisun sched off` goes back to it.

## 5. Rebuild the training data and retrain

All raw data is in `Resources/datasets/`. To rebuild `Code/backend/training_dataset.csv` from it and retrain:

```bash
cd Code/backend
.venv/bin/python build_training_dataset.py
.venv/bin/python -c "import knowledge; print(knowledge.retrain(force=True))"
```

`build_training_dataset.py` reads `../../Resources/datasets` by default; set `WISUN_DATA=/path` to use another copy.
The Field Analysis page caches its result against the dataset's modification time. After rebuilding the dataset,
restart `api.py` (or `touch` the dataset) so the page recomputes; the first build takes a minute or more.

## 6. Running a test at a point (dashboard)

1. Campus Mesh Topology → Test route → choose the node under test.
2. Put the node at the point and click **Start test here** on that point. Its samples are now labelled with the
   point's distance and LOS/NLOS.
3. Set the TX power in Live Telemetry & Signals. The node is rebooted to apply it and is away for 1 to 3 min.
4. Wait for 5+ samples per power, then click **Finish & export**. The CSVs go to `backend/test_runs/<date>/` and a row is
   added to `all_runs.csv`, which the training builder uses to label the Pi's rows. Do not export a demo run on a
   node that stays at its place.

## 7. Troubleshooting

| Symptom | Fix |
|---|---|
| Banner *Backend unreachable* | `api.py` is not running: start it as in section 2 |
| Port 8000 already in use | An old `api.py` is still running: stop it with Ctrl+C in its terminal |
| No live data (mode B) | Check the keys in `thingspeak.env`, and on the Pi `wisun status` and `wisun logs` |
| Pi hears no nodes for a long time | `sudo systemctl restart cpcd && sleep 8 && sudo systemctl restart wisun-borderrouter` |
| Node offline after a TX-power change | Normal for 1 to 3 min (reboot). At very low power it may not rejoin: bring it near the border router, set 20 dBm, power-cycle |
| Map shows an error | Missing or over-quota `VITE_GOOGLE_MAPS_API_KEY` in `frontend/.env`; rebuild with `npm run build`. The rest of the page still works |
| `ModuleNotFoundError` | Use the venv: `.venv/bin/python …` |
| AI predictions look generic | The model file is missing: run the retrain command in section 1 |
| Field Analysis shows old places only, or "Building the analysis…" for long | The saved analysis is out of date: restart `api.py`, or `touch Code/backend/training_dataset.csv`, and wait a minute or two |
| Scheduler changes do nothing | They travel through ThingSpeak and take 10 to 25 s; use `wisun test <node>` on the Pi for an instant change |
