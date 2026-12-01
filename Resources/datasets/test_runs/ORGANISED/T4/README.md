# T4

**Team 32 · 30 Nov 2026 · node `fd12:3456::eae:5fff:fe52:66da` · 37.5 m from the border router, line of sight**

## 1. Setup

| Item | Value |
|---|---|
| Border router | Raspberry Pi running `wsbrd` v2.10.3 with a Silicon Labs RCP (2.13.0), `fd12:3456::eae:5fff:fe52:6754` |
| Network | Wi-SUN FAN 1.1, "Wi-SUN Network", regulatory domain IN, channel plan 40, PHY mode ID 3, PAN ID 0x7028 |
| Node under test | `…fe52:66da`, Wi-SUN Node Monitoring firmware |
| Test point | T4, **37.5 m** from the border router (straight-line distance on the map), line of sight |
| Route | **2 hops via node `…8063`** at 20 and 14 dBm (border router → `…8063` → `…66da`); **1 hop**, directly to the border router, at 10 dBm |
| TX power changes | Sent from the dashboard; each one was saved, read back and followed by a node reboot so it took effect |

## 2. Results

| TX power | Rows | Window (IST) | RSL (dBm) mean (range) | MAC TX success % | ETX | Ping RTT ms mean (min–max) | Hops |
|---|---|---|---|---|---|---|---|
| 20 dBm | 5 | 18:03:52 – 18:05:38 | -61.2 (-62.0 … -61.0) | 98.3 | 1.3 | 951 (159.0 – 1578.0) | 2 |
| 14 dBm | 5 | 18:09:21 – 18:10:59 | -66.0 (-67.0 … -65.0) | 98.3 | 1.2 | 308 (96.9 – 819.0) | 2 |
| 10 dBm | 6 | 18:14:20 – 18:21:01 | -77.7 (-80.0 … -75.0) | 82.6 | 4.7 | 166 (69.4 – 300.0) | 1 |
| 5 dBm | — | — | — | — | — | — | — |

**5 dBm: no data, the node did not connect.** It was set to 5 dBm at 18:21:34, rebooted, and did not rejoin at T4
(no answer to any poll afterwards).

Per-row values are in `T4_<P>dBm.csv`.

## 3. Notes

1. **At 10 dBm the link was already weak:** RSL about −78 dBm and ETX rising to about 5. Between 18:15 and 18:20 the node
   stopped answering for a few minutes, so the 10 dBm export (18:14:15 – 18:21:07) has only 6 rows.
2. **`pdr_percent` / MAC TX success** is counted since the node last started; the node restarts at each power change.
3. **This is the first test point where the node hopped.** At 20 and 14 dBm its parent was `…8063` (the Pi's poll
   reported `parent: 8063`; at 14 dBm it had 2 neighbours). After the reboot at 10 dBm its parent was the border router
   itself (`parent: 6754`, 1 neighbour). RSL in the 20/14 dBm rows is the link to `…8063`; at 10 dBm it is the link to
   the border router.

## 4. Files

| File | Contents |
|---|---|
| `T4_20dBm.csv` | The 5 rows at 20 dBm |
| `T4_14dBm.csv` | The 5 rows at 14 dBm |
| `T4_10dBm.csv` | The 6 rows at 10 dBm |
| `T4_ALL.csv` | All rows of this dataset |
| `T4_summary.csv` | Averages per power |
| `README.md` | This file |

Original dashboard exports: `Resources/datasets/test_runs/raw_exports/2026-11-30/180337_T4_37.5m_LOS_20dBm/`, `Resources/datasets/test_runs/raw_exports/2026-11-30/180905_T4_37.5m_LOS_14dBm/`, `Resources/datasets/test_runs/raw_exports/2026-11-30/181415_T4_37.5m_LOS_10dBm/`.
