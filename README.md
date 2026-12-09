# Performance Analysis of Wi-SUN Networks

Team 32 (Illuminati) measured how transmit power, distance, and line of sight affect a Wi-SUN FAN 1.1 mesh on the IIIT Hyderabad campus. A Raspberry Pi border router collected link data, ThingSpeak carried telemetry and commands, and a React dashboard brought together the field results, power profiles, and a TX-power recommendation model.

This repository preserves the work and commit history of Team 32's [original course submission](https://github.com/ESW-M26/esw-m26-32_illuminati).

| Start here | What you'll find |
|---|---|
| [Final presentation](Presentation/Illuminati_End_Evaluation.pptx) | System design, experiments, and results |
| [Dashboard screenshots and deployment photos](Demos/README.md) | Dashboard views and the field setup |
| [Final demo video](https://drive.google.com/file/d/1bft7GYXYXQvf_B9uLTKsErCvH4MOOKwb/view?usp=sharing) | Team submission video |
| [Run the dashboard offline](INSTALL.md#2-run-the-dashboard) | Explore the field results using the included data, without a Pi or ThingSpeak account |
| [Dataset guide](Resources/datasets/README.md) | Telemetry, test points, and data columns |

## 1. Problem Statement
Wi-SUN field networks usually run at a fixed, guessed transmit (TX) power. A high TX power extends range but costs
energy, adds interference and can make the mesh reorganise; a low one saves energy but risks packet loss. This project
measures a real Wi-SUN FAN 1.1 network on the IIIT Hyderabad campus while TX power is changed, and uses the data to
find the lowest TX power that still gives reliable delivery at a given distance and line-of-sight condition.

## 2. System

```
 Wi-SUN nodes (xG28, BRD4401C)  ──RF sub-GHz──►  Border router on the terrace            ──►  ThingSpeak  ──►  Dashboard (any laptop)
 Node Monitoring firmware                        Raspberry Pi 5 + xG28 RCP (USB)               4 channels       FastAPI + React
 CoAP: stats, TX power, sensor                   cpcd + wsbrd, collector, backend,             (link, health,   live view, map, tests,
                                                 CSV log, upload scheduler                      BR, commands)    Field Analysis, AI optimizer
                                                          ▲                                          │
                                                          └──── TX-power and scheduler commands ◄────┘
```

![Border router and mesh architecture](Resources/diagrams/wisun_software_architecture.png)

| Part | Hardware / software |
|---|---|
| Border router | Raspberry Pi 5 (Debian), Silicon Labs xG28 board as RCP over USB, `cpcd` + `wsbrd` 2.10, region IN, channel plan 40, PHY mode 3 (configuration in `Code/pi/config/`) |
| Nodes | xG28 Dual Band +20 dBm radio boards (BRD4401C) on our own carrier PCB, running *Wi-SUN Node Monitoring*; one with an Si7021 temperature/humidity sensor |
| Collector (Pi) | `br_collector.py`: every 10 s pings each node, reads its statistics, rank, parent and TX power over CoAP, saves every sample to CSV and hands it to the uploader |
| Cloud link | ThingSpeak, four channels: link quality, node health, border router, commands (`thingspeak_push.py` on the Pi, `thingspeak_pull.py` on the laptop) |
| TX-power control | Dashboard → ThingSpeak *Commands* channel → `tx_relay.py` on the Pi → CoAP to the node (saved to NVM, node rebooted so the new power is applied) |
| Upload scheduler | C queue program + Python worker on the Pi: decides which node uses each 20 s ThingSpeak upload slot |
| Dashboard | `api.py` (FastAPI) + React frontend, seven pages (section 3) |
| AI model | Physics-guided model on the real data (`field_model.py`), plus an older random-forest fallback (`train_ai.py`) |

## 3. What Is Implemented

**Border router and nodes**
- Raspberry Pi 5 border router with `cpcd` + `wsbrd` and an xG28 RCP, run as systemd services that start at boot (`Code/pi/deploy/`, config in `Code/pi/config/`).
- Nodes running a modified *Wi-SUN Node Monitoring* firmware that serves statistics, rank, parent, TX power and sensor data over CoAP.
- `wisun` command-line helper on the Pi: `status`, `nodes`, `logs`, `radio`, `upload`, `errors`, `data`, `roles`, `test`/`normal`/`ignore`, `mode`, `sched`, `restart` (`Code/pi/bin/`).

**Data collection and cloud pipeline**
- Collector reads every node every 10 s (RSL in/out, RPL rank, parent, hops, ETX, MAC counters, ping RTT, TX power, sensor) and logs it on the Pi first, so no data is lost if the internet is down.
- ThingSpeak upload with rate limiting and an offline spool; the laptop pulls the channels and keeps a raw archive.
- TX-power changes and scheduler changes travel from the dashboard to the Pi through the Commands channel.

**Upload scheduler** (`Code/pi/scheduler/`)
- Two FIFO queues, *testing* and *normal*, served by weighted round robin (default 2 : 1) in 20 s slots; modes *mixed* and *testing-only*; node roles *testing*, *normal*, *ignore*.
- The queue logic is C11; a Python worker adds SQLite persistence, retries and the ThingSpeak transport. Controlled from the Pi (`wisun roles`, `wisun mode`, …) or from the dashboard's Upload Control page.

**Dashboard** (`Code/frontend/`, served by `Code/backend/api.py`)

| Page | What it does |
|---|---|
| Overview | Plain-language verdict and four health cards (signal, delivery, tries per packet, response time) |
| Live Telemetry & Signals | Detailed live measurements, node cards, Transmit power control with reconnect tracking, connection log |
| Campus Mesh Topology | Map with the border router, static nodes and the test route (T1–T9, LL1–LL4); starts, labels and exports a test at a point |
| Field Analysis | Graphs of the measured data: diagnosis, path loss vs distance, signal to spare and delivery at each power (LOS and NLOS), delivery heatmap, per-point charts, the power profile (transmit bursts and measured current), a simple AI prediction check (measured against predicted) and a static-nodes chart (powers used and what they gave) |
| Upload Control | Scheduler mode and each node's role (testing / normal / ignore) |
| AI Optimizer | Recommends the lowest TX power for a distance, environment and delivery target, with the predicted delivery, signal and ETX for each candidate power |
| Guide | Glossary, page guide and a guided tour |

**Data pipeline and AI**
- `build_training_dataset.py` labels every Pi row with its place (map distance + LOS/NLOS), rebuilds MAC success per interval for the test-route rows, and corrects documented problems (stale RSL, a hop-count bug, missing TX power) without dropping rows.
- `field_model.py`: the signal level at each place is learned from the measurements; MAC success and ETX are learned from the signal level with monotonic gradient boosting, each place × power group weighted equally; measured values are used where they exist.
- Predicts RSL, MAC success, ETX, latency, parent changes and hops, and recommends the lowest TX power that meets a target success rate. Retrains itself as labelled rows arrive.

**Power profiling**
- The node's current draw was captured with an Energy Profiler at every test point and TX power, then matched to the link data and checked against the TX power (`Resources/datasets/test_runs/ORGANISED/COVERAGE.md`).
- The measured current (peak of the transmit bursts) is used across the dashboard instead of an estimate: 22.7 / 28.1 / 39.2 / 54.6 / 98.8 mA at 0 / 5 / 10 / 14 / 20 dBm (`Resources/power_analysis/`).

## 4. Repository Structure

```
.
├── README.md                          this file: overview, what is implemented, where things are
├── INSTALL.md                         installation, running, retraining, troubleshooting
├── Code/
│   ├── README.md                      module-by-module description of the code
│   ├── backend/                       Python (FastAPI); runs on the Pi and on the laptop
│   │   ├── api.py                     REST API, serves the built dashboard, test runner, map, AI and scheduler endpoints
│   │   ├── br_collector.py            Pi: polls the border router and every node every 10 s
│   │   ├── thingspeak_push.py         Pi: uploads to ThingSpeak (rate-limited, spooled; uses the scheduler when on)
│   │   ├── tx_relay.py                Pi: applies TX-power and scheduler commands from the Commands channel
│   │   ├── thingspeak_pull.py         Laptop: reads ThingSpeak and feeds the dashboard; raw archive
│   │   ├── thingspeak_map.py          Channel field layout shared by push and pull
│   │   ├── knowledge.py               Sample logging to CSV, retraining, measured current table, TX power over CoAP
│   │   ├── train_ai.py                Trains the models and recommends a TX power
│   │   ├── field_model.py             Physics-guided model (used for predictions)
│   │   ├── field_analysis.py          Numbers behind the Field Analysis page
│   │   ├── build_training_dataset.py  Builds training_dataset.csv from all collected data
│   │   ├── test_runs.py               Test-route sessions: start at a point, export per-power CSVs
│   │   ├── node_tracker.py, connection_monitor.py   Online/offline tracking, connection self-test
│   │   ├── generate_mock_data.py, simulate_source.py, experiment_results.csv   Simulated starter data and fake source
│   │   ├── start.sh, start_remote.sh, run_dashboard.py   Launchers
│   │   ├── training_dataset.csv, real_telemetry.csv, map_nodes.json   Data used by the code
│   │   └── thingspeak.env.example     Template for channel IDs and keys
│   ├── frontend/                      React + Vite dashboard
│   │   └── src/                       App.jsx, one file per page (OverviewPage, LivePanel, CampusMap, FieldAnalysis,
│   │                                  UploadControl, GuidePage), glossary.js, verdicts.js, powerData.json
│   ├── pi/                            Raspberry Pi deployment
│   │   ├── bin/                       wisun (helper), wisun_roles.py (scheduler commands), set_tx_power.py
│   │   ├── config/                    wsbrd.conf and cpcd.conf as used on the Pi
│   │   ├── deploy/                    systemd units and overrides, cheatsheet, data pull script
│   │   ├── scheduler/                 Upload scheduler: C queues (c/), Python worker, tests, replay tool
│   │   └── commands.txt               Commands used while bringing up the border router
│   └── serial_bridge.py               Optional: forwards serial-port lines to the API
├── Resources/
│   ├── datasets/                      All collected data (below)
│   ├── power_analysis/                Power profile analysis and its tables
│   ├── analysis/                      Parameters and good/bad ranges used in the analysis
│   ├── diagrams/                      Architecture diagram and the script that draws it
│   └── README.md                      References
├── Demos/                             Photos of the deployment; Mid Eval video link
└── Presentation/                      Slides and supporting material
```

**`Resources/datasets/`**

| Path | Content |
|---|---|
| `archive/pi/real_telemetry.csv` | The complete record: every 10 s sample of every node, logged by the Pi (109k rows, 19 Nov → 1 Dec) |
| `archive/thingspeak_*.csv` | Raw ThingSpeak channels (link, health, border router) |
| `test_runs/ORGANISED/<point>/` | One folder per test point (`T1 … T10`, `LL1 … LL4`, `T9_60.5m_1Dec`): link data and power capture per TX power |
| `test_runs/ORGANISED/COVERAGE.md` | Which link files and power captures exist for every point and power, and how they were matched |
| `test_runs/ORGANISED/STATIC/` | Static deployment exports |
| `test_runs/all_runs.csv`, `raw_exports/` | Index and original dashboard exports of every test |

## 5. Experiments and Data

**Static deployment (20 Nov → 1 Dec 2026):** nodes left in place for days, every 10 s sample kept.

| Node | Distance to BR | Environment | TX power over time |
|---|---|---|---|
| 8063 | 6.2 m | LOS | 20 → 14 → 10 dBm |
| 6a4b | 28.0 m | LOS | 20 dBm (0 dBm 22–29 Nov) |
| 4113 | 85.0 m | LOS | 20 → 14 dBm |
| 695a | 65.0 m | NLOS (always 2 hops via 6a4b) | 20 dBm |
| 86d0 | 65.0 m (695a's spot, 20–29 Nov) | NLOS | 20 dBm |

**Test route (dynamic, 20 Nov – 1 Dec 2026):** one node carried to each point; at each point the TX power was stepped
(20, 14, 10, 5, 0 dBm) with about 5 to 9 samples per power. 13 points, 54 point-and-power combinations.

| Point | Distance | Env | | Point | Distance | Env |
|---|---|---|---|---|---|---|
| T1 | 83.1 m | LOS | | T4 | 36.5 m | NLOS |
| T2 | 68.1 m | LOS | | T5 | 21.5 m | NLOS |
| T3 | 52.0 m | LOS | | T6 | 20.1 m | NLOS |
| T9 | 60.5 m | LOS | | T7 | 30.6 m | NLOS |
| LL1 | 72.9 m | LOS | | T8 | 46.2 m | NLOS |
| LL2 | 95.9 m | LOS | | LL3 | 73 m | LOS |
| LL4 | 96 m | LOS | | | | |

The points are numbered T1–T9 and LL1–LL4 in the dashboard and analysis; the export folders keep the names used on the day
(T7–T10 there are T6–T9 here, see `Resources/datasets/README.md`). The LL points (1 Dec) are the far points and were all
reached through a relay (3 hops, LL2 2 hops at 20 dBm). Distances are measured from the border-router pin to each point on the
campus map. The border router is on a terrace: the far points look at it at a shallow angle (LOS), while the nearer points look
up steeply past the building edge and trees (NLOS).

**Power profile:** an Energy Profiler capture of the node's current at each point and power (46 captures verified against the
TX power, 8 kept aside because their peak did not match; see `COVERAGE.md`).

## 6. Results

- **LOS links work at 10 dBm.** At T1–T3 and for the static LOS nodes, MAC success stayed at 96–100 % at 10 dBm, so
  20 dBm is not needed. The transmit current is 39.2 mA at 10 dBm against 98.8 mA at 20 dBm (about 60 % less).
- **NLOS links need 14–20 dBm**, and distance matters less than obstruction. The closest test points
  (T5 at 21.5 m, T7 at 30.6 m) were weaker than T1 at 83 m, and T8 (46.2 m) did not reach 95 % at 14 or 20 dBm.
- **Telling LOS from NLOS by lowering the power (20 → 10 dBm):** at most LOS points (T2, T3, LL2–LL4) the signal fell 7–12 dB but
  delivery held; at NLOS points delivery fell with the signal; at T1 the signal barely followed the power change.
- **The far points work at very low power because they are relayed.** At LL1–LL4 (73–96 m) delivery stayed at 95 % or
  more down to 0–10 dBm, but the node reached the border router through relays, so the signal there is the link to the
  relay, not to the border router. At LL4 the signal fell to −99 dBm at 0 dBm and
  delivery was still about 96 %.
- **The mesh routes around weak links.** Nodes choose parents by total path cost (ETX), not by "direct if possible":
  some points went through other nodes (2–3 hops) at some powers, 695a always routes through 6a4b.
- **Transmit current falls with power.** In the power captures the peak of each transmit burst is 98.8 mA at 20 dBm,
  54.6 at 14, 39.2 at 10, 28.1 at 5 and 22.7 at 0 dBm. Energy per transmitted packet falls by 51 % (14 dBm) to 84 %
  (0 dBm) against 20 dBm. The node transmits only 2–3 % of the time, so the whole node's average power falls by only
  7–15 %. Details: `Resources/power_analysis/POWER_ANALYSIS.md`.
- **Lowest power that still delivers 95 %** is 0–10 dBm at most places, which saves about 56 % of the transmit energy on
  average against always using 20 dBm; T5 and T7 need 20 dBm and T8 did not reach 95 % at the powers measured there.
- **Measurement detail:** the node reports MAC success cumulatively since it started, so in the short test windows the
  value still carried the previous power level. For the test-route data the success rate is rebuilt per interval
  (`Code/backend/build_training_dataset.py`). Example: T1 at 20 dBm reads 96.7 % cumulative but 100 % per interval.

**AI model.** On places it has never seen (each place predicted by a model trained without it) the model is off by about
9 dB in RSL and 6 points in MAC success. In the same test the physics-guided model predicts signal strength with roughly
half the error of the random forest (7.7 against 16.3 dB), and weighting the random forest by place did not help. Delivery
at NLOS places is hard to predict for every model (about 15 points of error). The **Field Analysis** page shows these results as graphs.

## 7. Assumptions and Constraints
- A new TX power is applied only when the node (re)joins, so every change reboots the node (1–3 min away).
- MAC success is cumulative since the node started; per-interval values are derived for the test-route data.
- In multi-hop rows the RSL is the link to the parent node, not to the border router.
- ThingSpeak's free plan allows one write per channel every 20 s, so ThingSpeak holds about one sample per node every
  1–2 min; the Pi's own CSV keeps every 10 s sample.
- The current table is the peak of the transmit bursts measured on the whole board (10 ms samples), not the radio alone.
- Only node 4113 carried a working Si7021 sensor (22–29 Nov); later firmware on it did not include the sensor.
- The AI Optimizer's starting dataset (`experiment_results.csv`) is simulated (87–321 m); all real predictions in the
  measured range (5–96 m) come from the collected data.

**Documentation:**

| File | Content |
|---|---|
| [`INSTALL.md`](INSTALL.md) | Installation, running, the Pi setup, scheduler, retraining, troubleshooting |
| [`Code/README.md`](Code/README.md) | Module-by-module description of the code, data flow and the AI model |
| [`Code/pi/scheduler/README.md`](Code/pi/scheduler/README.md) | The upload scheduler |
| [`Resources/datasets/README.md`](Resources/datasets/README.md) | The data, its columns and the test point names |
| [`Resources/datasets/test_runs/ORGANISED/COVERAGE.md`](Resources/datasets/test_runs/ORGANISED/COVERAGE.md) | Link data and power captures for every point and power |
| [`Resources/power_analysis/POWER_ANALYSIS.md`](Resources/power_analysis/POWER_ANALYSIS.md) | Power profile analysis |
| [`Resources/analysis/ANALYSIS_PARAMETERS_AND_RANGES.md`](Resources/analysis/ANALYSIS_PARAMETERS_AND_RANGES.md) | Parameters and good/bad ranges used in the analysis |

## 8. AI Usage Declaration
An AI assistant was used to write the dashboard software in `Code/`: the FastAPI backend and the React frontend.
It also helped analyse the collected data. We reviewed this code, ran it on our hardware, and tested and verified
that it works as described.

The rest of the project was done by us:
- **Custom PCB:** the carrier PCB for the node was designed and built entirely by us, by hand, without any AI assistance.
- **Hardware and firmware:** setting up the border router (RCP) and node projects in Simplicity Studio, configuring
  and flashing them, and modifying the flashed Wi-SUN Node Monitoring code.
- **Network bring-up and debugging:** getting `cpcd` and `wsbrd` running, joining the nodes to the network, and
  diagnosing the many failures along the way, using the Silicon Labs official documentation.
- **Raspberry Pi border router and ThingSpeak:** moving the border router to the Raspberry Pi on the terrace,
  creating and configuring the ThingSpeak channels, and running the data upload and remote TX-power control through them.
- **Field work:** deploying the static nodes, carrying out the test route (T1–T9) and collecting all the data.

## 9. References
- Silicon Labs, Wi-SUN Linux Border Router with CPCd: https://docs.silabs.com/wisun/latest/wisun-linux-border-router/cpcd-uart-with-wsbrd
- Silicon Labs `wisun-br-linux`: https://github.com/SiliconLabs/wisun-br-linux
- Silicon Labs Simplicity Studio / Wi-SUN SDK example projects (RCP, Node Monitoring)
- ThingSpeak REST API: https://www.mathworks.com/help/thingspeak/
