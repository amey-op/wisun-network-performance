# T7

**Team 32 · 30 Nov 2026 · node `fd12:3456::eae:5fff:fe52:66da` · 20.1 m from the border router, line of sight**

## 1. Setup

| Item | Value |
|---|---|
| Border router | Raspberry Pi running `wsbrd` v2.10.3 with a Silicon Labs RCP (2.13.0), `fd12:3456::eae:5fff:fe52:6754` |
| Network | Wi-SUN FAN 1.1, "Wi-SUN Network", regulatory domain IN, channel plan 40, PHY mode ID 3, PAN ID 0x7028 |
| Node under test | `…fe52:66da`, Wi-SUN Node Monitoring firmware |
| Test point | T7, **20.1 m** from the border router (straight-line distance on the map), line of sight |
| Route | **2 hops via `…8063`** at 20 dBm (parent `8063`, 19:28 – 19:31); **1 hop**, directly to the border router, at 14, 10 and 5 dBm (parent `6754`) |
| TX power changes | Each one was saved on the node and followed by a reboot so it took effect (14 dBm 19:32, 10 dBm 19:38:41, 5 dBm 19:45:53) |

## 2. Results

| TX power | Rows | Window (IST) | RSL (dBm) mean (range) | MAC TX success % | ETX | Ping RTT ms mean (min–max) | Hops |
|---|---|---|---|---|---|---|---|
| 20 dBm | 6 | 19:28:22 – 19:30:44 | -70.0 (-71.0 … -69.0) | 98.4 | 2.0 | 829 (180.0 – 2352.0) | 2 (via `…8063`) |
| 14 dBm | 6 | 19:36:04 – 19:38:01 | -73.8 (-75.0 … -72.0) | 98.6 | 2.3 | 165 (62.2 – 377.0) | 1 |
| 10 dBm | 5 | 19:41:26 – 19:43:20 | -79.6 (-80.0 … -79.0) | 92.5 | 3.4 | 1198 (66.4 – 2217.0) | 1 |
| 5 dBm | 4 | 19:45:35 – 19:55:11 | -80.8 (-82.0 … -80.0) | 84.4 | 4.1 | 520 (62.4 – 1850.0) | 1 |

## 3. Notes

1. **At 20 dBm the route was 2 hops through `…8063`,** so RSL in those rows is for the link to `…8063`.
   From 14 dBm on, the node connected directly to the border router.
2. **5 dBm did not work properly.** Between 19:45:30 and 19:55:34 the node answered only 4 polls
   (19:45:35, 19:50:19, 19:51:36, 19:55:11). The other 7 ThingSpeak entries in that window are "no answer".
   The dashboard export for 5 dBm (19:51:55 – 19:53:33) contained no rows, so these 4 rows were taken from the Pi log and
   ThingSpeak, which agree.
3. **The first 5 dBm row (19:45:35) was recorded before the node's reboot at 19:45:53,** so the radio was most likely
   still at 10 dBm in that row. Only the last three rows are certainly at 5 dBm.
4. **Three of the 5 dBm rows have no MAC-success or ETX value** (replies lost on the weak link).
5. **`pdr_percent` / MAC TX success** is counted since the node last started; the node restarts at each power change.

## 4. Files

| File | Contents |
|---|---|
| `T7_20dBm.csv` | The 6 rows at 20 dBm |
| `T7_14dBm.csv` | The 6 rows at 14 dBm |
| `T7_10dBm.csv` | The 5 rows at 10 dBm |
| `T7_5dBm.csv` | The 4 rows at 5 dBm |
| `T7_ALL.csv` | All rows |
| `T7_summary.csv` | Averages per power |
| `README.md` | This file |

Original exports in `Resources/datasets/test_runs/raw_exports/2026-11-30/`: `192758_T7_20.1m_LOS_20dBm/`, `193554_T7_20.1m_LOS_14dBm/`, `194124_T7_20.1m_LOS_10dBm/`,
`194530_T7_20.1m_LOS_5dBm/` (5 dBm from the Pi log and ThingSpeak) and `195155_T7_20.1m_LOS_5dBm_dashboard_empty/` (your 5 dBm export, no rows).
