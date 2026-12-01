# T3

**Team 32 · 30 Nov 2026 · node `fd12:3456::eae:5fff:fe52:66da` · 51.3 m from the border router, line of sight**

## 1. Setup

| Item | Value |
|---|---|
| Border router | Raspberry Pi running `wsbrd` v2.10.3 with a Silicon Labs RCP (2.13.0), `fd12:3456::eae:5fff:fe52:6754` |
| Network | Wi-SUN FAN 1.1, "Wi-SUN Network", regulatory domain IN, channel plan 40, PHY mode ID 3, PAN ID 0x7028 |
| Node under test | `…fe52:66da`, Wi-SUN Node Monitoring firmware |
| Test point | T3, **51.3 m** from the border router (straight-line distance on the map), line of sight |
| Route | **1 hop**, directly to the border router, at every power (parent `6754`, the node's only neighbour) |
| Data | The Pi's own log of the node under test. ThingSpeak was set to upload only this node during the test. |

## 2. Results

| TX power | Rows | Window (IST) | RSL (dBm) mean (range) | MAC TX success % | ETX | Ping RTT ms mean (min–max) | RPL rank | Hops |
|---|---|---|---|---|---|---|---|---|
| 20 dBm | 8 | 16:44:26 – 16:46:58 | -67.4 (-69.0 … -66.0) | 99.3 | 1.4 | 376 (62.8 – 982.0) | 128.0 | 1 |
| 14 dBm | 7 | 16:52:06 – 16:54:12 | -70.4 (-71.0 … -70.0) | 94.4 | 2.0 | 117 (66.4 – 319.0) | 128.0 | 1 |
| 10 dBm | 6 | 16:57:48 – 16:59:43 | -77.3 (-78.0 … -77.0) | 96.7 | 1.7 | 95 (63.3 – 160.0) | 128.0 | 1 |
| 5 dBm | 7 | 17:47:43 – 17:50:18 | -79.7 (-80.0 … -79.0) | 83.5 | 3.6 | 170 (64.8 – 527.0) | 128.0 | 1 |

Rows are listed from the highest to the lowest power; the order they were tested in is in the time column.
Per-row values are in `T3_<P>dBm.csv`.

## 3. Notes

1. **`pdr_percent` / MAC TX success** is counted since the node last started, so it changes slowly. The node restarts at each power change.
2. **The node stayed at 1 hop,** directly to the border router, at every power.
3. **0 dBm: no data.** At 0 dBm the node could not join the network at T3, so this point ends at 5 dBm.

## 4. Files

| File | Contents |
|---|---|
| `T3_20dBm.csv` | The 8 rows at 20 dBm |
| `T3_14dBm.csv` | The 7 rows at 14 dBm |
| `T3_10dBm.csv` | The 6 rows at 10 dBm |
| `T3_5dBm.csv` | The 7 rows at 5 dBm |
| `T3_ALL.csv` | All rows of this dataset |
| `T3_summary.csv` | Averages per power |
| `README.md` | This file |

Original dashboard exports (with the laptop copy, Pi copy and ThingSpeak window): `Resources/datasets/test_runs/raw_exports/2026-11-30/164410_T3_51.3m_LOS_20dBm/`, `Resources/datasets/test_runs/raw_exports/2026-11-30/165143_T3_51.3m_LOS_14dBm/`, `Resources/datasets/test_runs/raw_exports/2026-11-30/165721_T3_51.3m_LOS_10dBm/`, `Resources/datasets/test_runs/raw_exports/2026-11-30/174707_T3_51.3m_LOS_5dBm/`.
