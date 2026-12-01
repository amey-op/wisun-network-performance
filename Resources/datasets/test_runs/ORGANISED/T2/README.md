# T2

**Team 32 · 30 Nov 2026 · node `fd12:3456::eae:5fff:fe52:66da` · 65.8 m from the border router, line of sight**

## 1. Setup

| Item | Value |
|---|---|
| Border router | Raspberry Pi running `wsbrd` v2.10.3 with a Silicon Labs RCP (2.13.0), `fd12:3456::eae:5fff:fe52:6754` |
| Network | Wi-SUN FAN 1.1, "Wi-SUN Network", regulatory domain IN, channel plan 40, PHY mode ID 3, PAN ID 0x7028 |
| Node under test | `…fe52:66da`, Wi-SUN Node Monitoring firmware |
| Test point | T2, **65.8 m** from the border router (straight-line distance on the map), line of sight |
| Route | **1 hop**, directly to the border router, at every power (parent `6754`, the node's only neighbour) |
| Data | The Pi's own log of the node under test. ThingSpeak was set to upload only this node during the test. |

## 2. Results

| TX power | Rows | Window (IST) | RSL (dBm) mean (range) | MAC TX success % | ETX | Ping RTT ms mean (min–max) | RPL rank | Hops |
|---|---|---|---|---|---|---|---|---|
| 20 dBm | 5 | 16:13:32 – 16:15:16 | -65.6 (-66.0 … -65.0) | 100.0 | 1.7 | 418 (93.3 – 1117.0) | 128.0 | 1 |
| 14 dBm | 6 | 16:29:04 – 16:30:58 | -72.0 (-75.0 … -69.0) | 100.0 | 2.0 | 89 (61.5 – 157.0) | 128.0 | 1 |
| 10 dBm | 5 | 16:18:32 – 16:20:21 | -76.8 (-79.0 … -75.0) | 99.4 | 1.5 | 603 (436.0 – 837.0) | 128.0 | 1 |
| 5 dBm | 5 | 16:34:27 – 16:36:24 | -77.2 (-79.0 … -76.0) | 89.9 | 1.9 | 452 (62.2 – 1193.0) | 128.0 | 1 |

Rows are listed from the highest to the lowest power; the order they were tested in is in the time column.
Per-row values are in `T2_<P>dBm.csv`.

## 3. Notes

1. **`pdr_percent` / MAC TX success** is counted since the node last started, so it changes slowly. The node restarts at each power change.
2. **The node stayed at 1 hop,** directly to the border router, at every power.

## 4. Files

| File | Contents |
|---|---|
| `T2_20dBm.csv` | The 5 rows at 20 dBm |
| `T2_14dBm.csv` | The 6 rows at 14 dBm |
| `T2_10dBm.csv` | The 5 rows at 10 dBm |
| `T2_5dBm.csv` | The 5 rows at 5 dBm |
| `T2_ALL.csv` | All rows of this dataset |
| `T2_summary.csv` | Averages per power |
| `README.md` | This file |

Original dashboard exports (with the laptop copy, Pi copy and ThingSpeak window): `Resources/datasets/test_runs/raw_exports/2026-11-30/161319_T2_65.8m_LOS_20dBm/`, `Resources/datasets/test_runs/raw_exports/2026-11-30/162856_T2_65.8m_LOS_14dBm/`, `Resources/datasets/test_runs/raw_exports/2026-11-30/161817_T2_65.8m_LOS_10dBm/`, `Resources/datasets/test_runs/raw_exports/2026-11-30/163426_T2_65.8m_LOS_5dBm/`.
