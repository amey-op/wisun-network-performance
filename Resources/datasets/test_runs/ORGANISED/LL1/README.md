# Wi-SUN FAN 1.1: test point LL1, node `…66da`

**Team 32 · 1 Dec 2026 · node `fd12:3456::eae:5fff:fe52:66da` · 72.9 m from the border router, line of sight**

## 1. Setup

| Item | Value |
|---|---|
| Border router | Raspberry Pi running `wsbrd` v2.10.3 with a Silicon Labs RCP (2.13.0), `fd12:3456::eae:5fff:fe52:6754` |
| Network | Wi-SUN FAN 1.1, "Wi-SUN Network", regulatory domain IN, channel plan 40, PHY mode ID 3, PAN ID 0x7028 |
| Node under test | `…fe52:66da`, Wi-SUN Node Monitoring firmware |
| Test point | LL1, **72.9 m** from the border router (straight-line distance on the map), line of sight |
| Route | **3 hops** at every power (RPL rank 587–595), not directly to the border router |
| Data | The Pi's own log of the node under test, one recording window per TX power (the 20 dBm window was run twice, see note 2) |

## 2. Results

| TX power | Rows | Window (IST) | RSL (dBm) mean (range) | Fade margin (dB) | MAC TX success % | ETX | Ping RTT ms mean (min–max) | RPL rank | Hops | Link grade |
|---|---|---|---|---|---|---|---|---|---|---|
| 20 dBm | 9 | 14:36:22 – 14:44:12 | −69.2 (−75 … −65) | 26.8 | 100 | 1.64 | 374 (195 – 736) | 595 | 3 | B |
| 14 dBm | 8 | 14:54:40 – 14:57:35 | −81.8 (−82 … −81) | 14.2 | 76.1 (67.3 – 82.0) | 1.07 (7 of 8 rows) | 574 (188 – 1409) | 589 | 3 (2 in first row) | C |
| 10 dBm | 9 | 15:00:56 – 15:04:42 | −79.8 (−84 … −78) | 16.2 | 96.4 (95.2 – 97.5) | 1.19 | 685 (189 – 1539) | 589 | 3 | A/B |
| 5 dBm | 6 | 15:08:10 – 15:10:28 | −88.5 (−90 … −87) | 7.5 | 97.6 (96.9 – 98.2) | 1.08 | 586 (244 – 1029) | 592 | 3 | A |
| 0 dBm | 7 | 15:14:46 – 15:17:26 | −92.9 (−96 … −90) | 3.1 | 100 | 1.00 | 957 (232 – 2101) | 587 | 3 | A |

All five powers (20, 14, 10, 5, 0 dBm) are covered, 39 rows in total.

## 3. Notes

1. **The node was 3 hops from the border router at every power.** RSL, ETX and MAC TX success describe the node's link to
   its parent (a relay), not a direct link to the border router. They are not directly comparable with the 1-hop test
   points (T1, T8 at 20 dBm).
2. **20 dBm was recorded in two windows:** 14:36:22 – 14:37:11 (3 rows, RSL −75 … −72, ETX 1.61) and 14:42:10 – 14:44:12
   (6 rows, RSL −69 … −65, ETX 1.56–1.70). Both are merged here; the second window reads about 6 dB stronger.
3. **RSL falls with TX power as expected** (−69 → −82/−80 → −88.5 → −93 dBm), except that the 14 dBm mean (−81.8) is about
   2 dB *below* the 10 dBm mean (−79.8). The two are within the spread of a 3-hop link; do not read it as a TX-power effect.
4. **At 0 dBm the link was at the edge.** Fade margin (RSL + 96) went from 6 dB to 0 dB over the window (last row −96 dBm),
   yet every poll was answered and the node stayed at 3 hops.
5. **`pdr_percent` / MAC TX success** is counted since the node's counter started, so it changes slowly. At 14 dBm it starts at
   67 % and climbs to 82 % over the window. The low 14 dBm value comes from that counter, not from a worse link at 14 dBm.
6. **First 14 dBm row (14:54:40) is incomplete:** `pdr_percent`, `etx` and `rpl_rank` were not yet reported and are left empty,
   and `hop_count` shows 2 instead of 3. It was kept as logged.
7. **Ping RTT is not a TX-power effect.** It is dominated by the 3-hop path and collector load (0.2–2.1 s at every power).
8. **`current_draw_ma` / `power_mw` are estimated** from a lookup table (20, 14, 10 dBm only; empty at 5 and 0 dBm), not measured.
9. No temperature/humidity data (no sensor fitted).

## 4. Files

| File | Contents |
|---|---|
| `LL1_20dBm.csv` | The 9 rows at 20 dBm (two windows merged) |
| `LL1_14dBm.csv` | The 8 rows at 14 dBm |
| `LL1_10dBm.csv` | The 9 rows at 10 dBm |
| `LL1_5dBm.csv` | The 6 rows at 5 dBm |
| `LL1_0dBm.csv` | The 7 rows at 0 dBm |
| `LL1_ALL.csv` | All 39 rows |
| `LL1_summary.csv` | Averages per power |
| `README.md` | This file |

Original exports in `backend/test_runs/2026-12-01/`: `143611_` and `144151_LL1_72.9m_LOS` (20 dBm), `145430_` (14 dBm),
`150042_` (10 dBm), `150749_` (5 dBm), `151444_` (0 dBm).
