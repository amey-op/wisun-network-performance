# Datasets

> **Test point names:** T6 was never tested, so the dashboard and analysis number the points T1–T9. In these
> folders and in `all_runs.csv` the names used on the day remain: `T7` = **T6** (20.1 m), `T8` = **T7** (30.6 m),
> `T9` = **T8** (46.2 m), `T10` = **T9** (60.5 m). `training_dataset.csv` uses the new names.

Everything collected from the Wi-SUN network on the IIIT Hyderabad campus, 19 Nov → 1 Dec 2026 (23:25). Times are IST
unless a file says UTC (ThingSpeak `created_at` is UTC).

| Path | What it is |
|---|---|
| `archive/pi/real_telemetry.csv` | **The complete record.** Every 10 s sample of every node logged by the Raspberry Pi border router (109k rows, 19 Nov → 1 Dec 23:25) |
| `archive/pi/sensor_readings.csv` | Temperature / humidity from the Si7021 on node 4113 (22–29 Nov); the 66da rows are not real readings |
| `archive/thingspeak_link.csv`, `thingspeak_health.csv`, `thingspeak_br.csv` | Raw ThingSpeak channels (link quality, node health incl. cumulative failed frames and uptime, border router) as archived by the laptop |
| `test_runs/ORGANISED/<point>/` | One folder per test point (`T1 … T10`, `LL1 … LL4`, `T9_60.5m_1Dec`): link data `<point>_<P>dBm.csv` and power capture `<point>_<P>dBm_power.csv` per TX power; `COVERAGE.md` shows what exists |
| `test_runs/ORGANISED/STATIC/01 … 04/` | Static deployment exports (first, final, 14 dBm, 10 dBm) with raw ThingSpeak CSVs and analysis READMEs |
| `test_runs/all_runs.csv` | Index of every test export (start, end, point, node, power, averages) |
| `test_runs/raw_exports/2026-11-*/` | Original dashboard exports of each test run (laptop copy, Pi copy, ThingSpeak window) |

The AI training set built from these files is `Code/backend/training_dataset.csv` (`Code/backend/build_training_dataset.py`).

## Columns of `real_telemetry.csv` / `training_dataset.csv`

| Column | Meaning |
|---|---|
| `timestamp`, `node_id` | Sample time (IST) and node IPv6 address |
| `zone`, `distance_m`, `environment` | Where the node was: test point or STATIC, distance to the border router (map), LOS/NLOS (0 = unknown place) |
| `tx_power_dbm` | TX power reported by the node |
| `rsl_dbm`, `fade_margin_db` | Received signal level (to the parent for multi-hop rows) and margin over −96 dBm |
| `pdr_percent` | MAC TX success. Raw files: cumulative since the node started. Training set: per interval for test-route rows (see `pdr_method`, `pdr_cumulative_percent`) |
| `etx`, `rpl_rank`, `hop_count`, `parent_changes` | Routing: expected transmissions to the parent, RPL rank (128 = direct to BR), hops, repairs |
| `latency_ms` | Ping round-trip time from the border router |
| `link_grade`, `current_draw_ma`, `power_mw` | Derived: grade A/B/C, radio current from the TX-power table, power |

## Nodes and places

| Node | Role | Place |
|---|---|---|
| 66da | Test node | T1–T8, the new T9 (60.5 m) and LL1–LL4 (see `all_runs.csv`) |
| 4113 | T9 test (old T10, 20 Nov), then static | 60.5 m LOS → 85.0 m LOS |
| 86d0 | T9 test (old T10, 20 Nov), then static | 65.0 m NLOS (later 695a's spot), retired 29 Nov |
| 6a4b | Static | 28.0 m LOS |
| 8063 | Static | 6.2 m LOS |
| 695a | Static | 65.0 m NLOS, 2 hops via 6a4b |
| 8870 | Another team's node, ignore | — |

Distances are from the border-router pin to each place on the campus map (`Code/backend/map_nodes.json`). Folder
and file names keep the distance shown at test time, before the pins were corrected (T1 80.9 → 83.1 m,
T2 65.8 → 68.1, T3 51.3 → 52.0, T4 37.5 → 36.5, T5 20.3/21.5 → 21.5, T10 60.1 → 60.5); the names also say `LOS` for
every point, but T4, T5, T6, T7 and T8 (folders T4, T5, T7, T8, T9) are NLOS.
