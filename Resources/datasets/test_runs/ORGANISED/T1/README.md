# T1

**Team 32 · 30 Nov 2026 · node `fd12:3456::eae:5fff:fe52:66da` · 80.9 m from the border router, line of sight**

## 1. Setup

| Item | Value |
|---|---|
| Border router | Raspberry Pi running `wsbrd` v2.10.3 with a Silicon Labs RCP (2.13.0), `fd12:3456::eae:5fff:fe52:6754` |
| Network | Wi-SUN FAN 1.1, "Wi-SUN Network", regulatory domain IN, channel plan 40, PHY mode ID 3, PAN ID 0x7028 |
| Node under test | `…fe52:66da`, Wi-SUN Node Monitoring firmware |
| Test point | T1, **80.9 m** from the border router (straight-line distance on the map), line of sight |
| Route | **1 hop**, directly to the border router, for the whole window (no relay) |
| Data | The Pi's own log of the node under test. ThingSpeak was set to upload only this node during the test. |

## 2. Results

| TX power | Rows | Window (IST) | RSL (dBm) | MAC TX success % | ETX | Ping RTT ms mean (min–max) | RPL rank | Hops |
|---|---|---|---|---|---|---|---|---|
| 20 dBm | 7 | 15:02:17 – 15:04:34 | −70.3 (−71 … −70) | 96.4 (95.9 – 96.8) | 1.59 | 199 (68 – 609) | 128 | 1 |
| 14 dBm | 6 | 15:07:51 – 15:09:55 | −71.3 (−72 … −71) | 97.8 (97.7 – 98.0) | 1.44 | 108 (64 – 242) | 128 | 1 |
| 10 dBm | 20 | 15:32:48 – 15:39:50 | −72.7 (−75 … −71) | 96.5 (87.5 – 98.7) | 1.44 | 128 (63 – 395) | 128 | 1 |
| 5 dBm | 22 | 15:42:11 – 15:51:12 | −77.6 (−79 … −76) | 98.7 (97.6 – 100) | 1.68 | 331 (62 – 1521) | 128 | 1 |
| 0 dBm | 8 | 15:51:39 – 15:56:40 | −81.3 (−82 … −81) | 77.3 (72.6 – 88.6) | 4.71 (6 of 8 rows) | 828 (66 – 2204) | 128 | 1 |

Dashboard test windows: 20 dBm 15:02:15 – 15:04:37, 14 dBm 15:07:30 – 15:10:00. The 10, 5 and 0 dBm rows are the
windows right after the node was restarted with that power (15:32:30 – 15:40:30, 15:42:00 – 15:51:20, 15:51:30 – 15:59:15),
taken from the Pi's log. Per-row values are in `T1_<P>dBm.csv`.

## 3. Notes

1. **Every row is complete.** No values are missing and every poll was answered.
2. **`pdr_percent` / MAC TX success** is counted since the node last started, so it changes slowly.
3. **The node stayed at 1 hop, directly to the border router,** at every power.
4. **The node restarted at each of the 10, 5 and 0 dBm changes,** so its MAC-success counter starts again in each of those
   windows (for example 87.5 % in the first 10 dBm row).
5. **At 0 dBm the last probe at about 15:57 got no answer.** The data ends at 15:56:40.

## 4. Files

| File | Contents |
|---|---|
| `T1_20dBm.csv` | The 7 rows at 20 dBm |
| `T1_14dBm.csv` | The 6 rows at 14 dBm |
| `T1_10dBm.csv` | The 20 rows at 10 dBm |
| `T1_5dBm.csv` | The 22 rows at 5 dBm |
| `T1_0dBm.csv` | The 8 rows at 0 dBm |
| `T1_ALL.csv` | All rows of this dataset, to be extended with more powers |
| `T1_summary.csv` | Averages per power |
| `README.md` | This file |

Original dashboard exports (with the laptop copy, Pi copy and ThingSpeak window) are in `Resources/datasets/test_runs/raw_exports/2026-11-30/150215_T1_80.9m_LOS_20dBm/` and `Resources/datasets/test_runs/raw_exports/2026-11-30/150730_T1_80.9m_LOS_14dBm/`; the 10/5/0 dBm windows in `Resources/datasets/test_runs/raw_exports/2026-11-30/153230_…_10dBm_after_restart/`, `154200_…_5dBm_after_restart/` and `155130_…_0dBm_after_restart/`.

Other T1 exports in `Resources/datasets/test_runs/raw_exports/2026-11-30/`: `153425_…_10dBm`, `154429_…_5dBm` and `155239_…_0dBm` (your exports inside the restart windows above), and `151152_…_10dBm_not_applied` / `151700_…_5dBm_not_applied` (power saved but not yet applied: the signal there equals the 20 dBm level).
