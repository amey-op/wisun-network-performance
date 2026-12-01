# T9

**Team 32 · 29 Nov 2026 · node `fd12:3456::eae:5fff:fe52:66da` · 46.2 m from the border router, line of sight**

## 1. Setup

| Item | Value |
|---|---|
| Border router | Raspberry Pi running `wsbrd` v2.10.3 with a Silicon Labs RCP (2.13.0), `fd12:3456::eae:5fff:fe52:6754` |
| Network | Wi-SUN FAN 1.1, "Wi-SUN Network", regulatory domain IN, channel plan 40, PHY mode ID 3, PAN ID 0x7028 |
| Node under test | `…fe52:66da`, Wi-SUN Node Monitoring firmware |
| Other nodes on the network | `…6a4b`, `…695a`, `…4113`, `…8063`, `…8870` |
| Test point | T9, **46.2 m** from the border router (straight-line distance on the map), line of sight |
| Data | Pi log of the node under test. The Pi polled all nodes in turn, so this node was read about once a minute. |

## 2. Timeline (IST)

| Time | Event |
|---|---|
| 19:39:02 | Last reading of the node at 0 dBm (RSL −73 dBm), before it was moved to T9 |
| ~19:40 | Node stops answering at T9 with 0 dBm, and loses its link |
| 19:41:27 – 19:47:05 | First T9 session: **no data**, node not connected (folder `194127_T9_46.2m_LOS_no_data_node_offline`) |
| ~20:18 | Node rejoins with 20 dBm (1 hop, directly to the border router) |
| **20:20:45 – 20:29:21** | **T9 session at 20 dBm** (6 rows) |
| 20:31:04 | TX power set to 14 dBm from the dashboard. Set and save went through; the read-back reply was lost, but the node reports 14 dBm from 20:35:11 |
| **20:34:00 – 20:40:50** | **T9 at 14 dBm** (5 rows). The dashboard export covered 20:36:16 – 20:40:50 (3 rows); this dataset uses the window from 20:34 |

## 3. Results

| TX power | Rows | Window | RSL (dBm) mean | MAC TX success % | ETX mean | Ping RTT ms mean (min–max) | Hops |
|---|---|---|---|---|---|---|---|
| 20 dBm | 6 | 20:21:26 – 20:29:09 | −80.7 (−82 … −79) | 65.4 (falling from 71.0 to 60.4) | 5.6 (3 of 6 rows) | 944 (67 – 3442) | 1 |
| 14 dBm | 5 | 20:35:11 – 20:38:49 | −80.0 (−82 … −78) | 58.4 (4 of 5 rows) | 6.7 (4 of 5 rows) | 751 (66 – 1486) | 1 |

Per-row values are in `T9_<P>dBm.csv`.

## 4. Notes

1. **Weak link at this point:** RSL −78 to −82 dBm, ETX 4.9–6.9 (about 5–7 transmissions per packet), at both powers.
   MAC transmit success fell from 71 % to 60 % during the 20 dBm window, and was about 58–59 % at 14 dBm.
2. **About half the polls got no answer.** Unanswered polls produce no row, which is why there are only 6 rows in 8.5 minutes at 20 dBm and 5 in 6.8 minutes at 14 dBm.
3. **Some rows are incomplete.** When a reply was lost, that value is empty. At 20 dBm, ETX is missing in 3 rows, RPL rank in 4 and MAC success in 1. At 14 dBm, the row at 20:38:16 has no MAC success, ETX or rank.
4. **`pdr_percent` / MAC TX success** is counted since the node last started, so it changes slowly.
5. **At 0 dBm the node could not stay connected at T9** (section 2).

## 5. Files

| File | Contents |
|---|---|
| `T9_20dBm.csv` | The 6 rows at 20 dBm |
| `T9_14dBm.csv` | The 5 rows at 14 dBm (20:34 – 20:40:50) |
| `T9_ALL.csv` | All rows of this dataset, to be extended with more powers |
| `T9_summary.csv` | Averages per power, with how many rows had each value |
| `README.md` | This file |

Original exports (with the laptop copy, Pi copy and ThingSpeak window) in `Resources/datasets/test_runs/raw_exports/2026-11-29/`:
`202045_T9_46.2m_LOS_20dBm/` (20 dBm), `203616_T9_46.2m_LOS_14dBm/` (14 dBm, your export) and `203400_T9_46.2m_LOS_14dBm_from_2034/` (14 dBm from 20:34).
