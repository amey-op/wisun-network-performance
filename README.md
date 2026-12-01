# Performance Analysis of Wi-SUN Networks

### Team Details
- Team Number: 12
- Team Name: ILLUMINATI
- Course/Module: esw

---

## 1. Problem Statement
Wi-SUN field networks usually run at a fixed, guessed transmit (TX) power. A high TX power extends range but costs
energy, adds interference and can make the mesh reorganise; a low one saves energy but risks packet loss. This project
measures a real Wi-SUN FAN 1.1 network on the IIIT Hyderabad campus while TX power is changed, and uses the data to
find the lowest TX power that still gives reliable delivery at a given distance and line-of-sight condition.

## 2. System

```
 Wi-SUN nodes (xG28, BRD4401C)  ──RF 865 MHz──►  Border router on the terrace           ──►  ThingSpeak  ──►  Dashboard (any laptop)
 Node Monitoring firmware                         Raspberry Pi 5 + xG28 RCP (USB)              4 channels       FastAPI + React
 CoAP: stats, TX power, sensor                    cpcd + wsbrd, collector, backend, CSV log   (link, health,   map, live view, tests,
                                                                                                BR, commands)    AI TX-power optimizer
```

| Part | Hardware / software |
|---|---|
| Border router | Raspberry Pi 5 (Debian), Silicon Labs xG28 board as RCP over USB, `cpcd` + `wsbrd` 2.10, region IN, channel plan 40, PHY mode 3 |
| Nodes | xG28 Dual Band +20 dBm radio boards (BRD4401C) running *Wi-SUN Node Monitoring*; one with an Si7021 temperature/humidity sensor |
| Collector (Pi) | `br_collector.py`: every 10 s pings each node, reads its statistics, rank, parent and TX power over CoAP, saves every sample to CSV and uploads to ThingSpeak |
| TX-power control | Dashboard → ThingSpeak *Commands* channel → `tx_relay.py` on the Pi → CoAP to the node (saved to NVM, node rebooted so the new power is applied) |
| Dashboard | `api.py` (FastAPI) + React frontend: live telemetry, campus map with test route, test runner/exporter, Field Analysis (graphs of the measured data), AI optimizer, guide |
| AI model | Physics-guided model on the real data (`field_model.py`): path loss learned per place and per environment, MAC success and ETX learned against fade margin with monotonic gradient boosting, measurements used where they exist → predicts RSL, MAC success, ETX, latency, parent changes and hops; recommends the lowest TX power that meets a target success rate |

## 3. Experiments

**Static deployment (20 Nov → 1 Dec 2026):** nodes left in place for days, every 10 s sample kept.

| Node | Distance to BR | Environment | TX power over time |
|---|---|---|---|
| 8063 | 6.2 m | LOS | 20 → 14 → 10 dBm |
| 6a4b | 28.0 m | LOS | 20 dBm (0 dBm 22–29 Nov) |
| 4113 | 85.0 m | LOS | 20 → 14 dBm |
| 695a | 65.0 m | NLOS (always 2 hops via 6a4b) | 20 dBm |
| 86d0 | 65.0 m (695a's spot, 20–29 Nov) | NLOS | 20 dBm |

**Test route (dynamic, 20–30 Nov 2026):** one node carried to each point; at each point the TX power was stepped
(20, 14, 10, 5, 0 dBm) with about 5 samples per power.

| Point | Distance | Env | | Point | Distance | Env |
|---|---|---|---|---|---|---|
| T1 | 83.1 m | LOS | | T4 | 36.5 m | NLOS |
| T2 | 68.1 m | LOS | | T5 | 21.5 m | NLOS |
| T3 | 52.0 m | LOS | | T6 | 20.1 m | NLOS |
| T9 | 60.5 m | LOS | | T7 | 30.6 m | NLOS |
| | | | | T8 | 46.2 m | NLOS |

Distances are measured from the border-router pin to each point on the campus map. The border router is on a
terrace: the far points look at it at a shallow angle and see it clearly (LOS), while the nearer points look up
steeply past the building edge and trees (NLOS). The points are numbered T1–T9 in the dashboard and analysis; the
export folders keep the names used on the day (T7–T10 there are T6–T9 here, see `Resources/datasets/README.md`).

## 4. Results

- **LOS links work at 10 dBm.** At T1–T3 and for the static LOS nodes, MAC success stayed at 96–100 % at 10 dBm,
  so 20 dBm is not needed. 10 dBm draws 35 mA against 125 mA at 20 dBm (72 % less).
- **NLOS links need 14–20 dBm**, and distance matters less than obstruction. LOS path loss grows with distance
  (path-loss exponent n ≈ 2.7), while NLOS path loss is about 90 dB whether 20 m or 65 m away. The closest test points
  (T5 at 21.5 m, T7 at 30.6 m) were weaker than T1 at 83 m, and T8 (46 m) stayed below 70 % success even at 20 dBm.
- **Telling LOS from NLOS by lowering the power (20 → 10 dBm):** at LOS points the signal fell 6–11 dB but delivery
  held; at NLOS points delivery fell with the signal (5–24 points). This matches the site labels at every point where
  the power change took effect.
- **The mesh routes around weak links.** Nodes choose parents by total path cost (ETX), not by "direct if possible":
  T4, T6 and T7 went through other nodes (2–3 hops) at some powers, 695a always routes through 6a4b, and lowering
  8063 to 10 dBm made nearby nodes re-route briefly while it rejoined.
- **Measurement detail:** the node reports MAC success cumulatively since it started, so in the short test windows
  the value still carried the previous power level. For the test-route data the success rate is rebuilt per interval
  (see `Code/backend/build_training_dataset.py`). Example: T1 at 20 dBm reads 96.7 % cumulative but 100 % per interval.

Model recommendations (target ≥ 95 % success):

| Where | Recommended TX power |
|---|---|
| T1, T2, T3, T9, static LOS nodes | 10 dBm |
| T4, T6 (NLOS) | 14 dBm |
| T5, T7, T8, 65 m NLOS spot | 20 dBm (T7, T8 and the 65 m spot still fall short) |

Tested on places it has never seen (leave-one-place-out), the model is off by about 9 dB in RSL and 6 points in MAC
success. Where a power was not measured at a place it estimates it from that place's path loss, so more power never
predicts worse delivery. The **Field Analysis** page of the dashboard shows all of these results as graphs.

## 5. Repository Layout

| Folder | Content |
|---|---|
| [`Code/`](Code/) | All source code: backend, frontend, Raspberry Pi services. See [`Code/README.md`](Code/README.md) |
| [`Code/setup.md`](Code/setup.md) | Installation, running, retraining and troubleshooting |
| [`Resources/datasets/`](Resources/datasets/) | All collected data: test-route exports, static deployment, raw ThingSpeak exports, the Pi's full 10 s log |
| [`Resources/`](Resources/) | References |
| [`Demos/`](Demos/) | Photos of the deployment; Mid Eval video: https://drive.google.com/file/d/1bkGA7WjEMqApzHAsKB4sdjB_QnvEjpNY/view?usp=sharing |
| [`Presentation/`](Presentation/) | Presentations (PDF), including the Mid Eval |

## 6. How to Run (short version; details in [`Code/setup.md`](Code/setup.md))

```bash
# backend
cd Code/backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python -c "import knowledge; print(knowledge.retrain(force=True))"   # trains the AI model

# frontend
cd ../frontend
cp .env.example .env          # put a Google Maps API key in it (map only)
npm install
npm run build

# dashboard reading live data from ThingSpeak
cd ../backend
cp thingspeak.env.example thingspeak.env    # fill in channel IDs and keys
./start_remote.sh                           # open http://localhost:8000/
```

## 7. Assumptions and Constraints
- A new TX power is applied only when the node (re)joins, so every change reboots the node (1–3 min away).
- MAC success is cumulative since the node started; per-interval values are derived for the test-route data.
- In multi-hop rows the RSL is the link to the parent node, not to the border router.
- ThingSpeak's free plan allows one write per channel every 20 s, so ThingSpeak holds about one sample per node every
  1–2 min; the Pi's own CSV keeps every 10 s sample.
- Only node 4113 carried a working Si7021 sensor (22–29 Nov); later firmware on it did not include the sensor.
- The AI Optimizer's starting dataset (`experiment_results.csv`) is simulated (87–321 m); all real predictions in the
  measured range (5–85 m) come from the collected data.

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
