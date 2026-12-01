# Wi-SUN FAN 1.1: test point LL2, node `…66da`

**Team 32 · 1 Dec 2026 · node `fd12:3456::eae:5fff:fe52:66da` · 95.9 m from the border router, line of sight**

## 1. Setup

| Item | Value |
|---|---|
| Border router | Raspberry Pi running `wsbrd` v2.10.3 with a Silicon Labs RCP (2.13.0), `fd12:3456::eae:5fff:fe52:6754` |
| Network | Wi-SUN FAN 1.1, "Wi-SUN Network", regulatory domain IN, channel plan 40, PHY mode ID 3, PAN ID 0x7028 |
| Node under test | `…fe52:66da`, Wi-SUN Node Monitoring firmware |
| Test point | LL2, **95.9 m** from the border router (straight-line distance on the map), line of sight |
| Route | **2 hops** at 20 dBm (RPL rank 410); **3 hops** at 14 and 10 dBm (rank 595 / 592) |
| Data | The Pi's own log of the node under test, one recording window per TX power |

## 2. Results

| TX power | Rows | Window (IST) | RSL (dBm) mean (range) | Fade margin (dB) | MAC TX success % | ETX | Ping RTT ms mean (min–max) | RPL rank | Hops | Link grade |
|---|---|---|---|---|---|---|---|---|---|---|
| 20 dBm | 7 | 15:27:10 – 15:30:41 | −76.1 (−80 … −75) | 19.9 | 98.3 (96.9 – 100) | 1.29 | 562 (189 – 1193) | 410 (6 of 7 rows) | 2 | A/B |
| 14 dBm | 8 | 15:34:36 – 15:38:00 | −78.8 (−80 … −76) | 17.2 | 98.4 (97.6 – 99.0) | 1.13 | 290 (183 – 509) | 595 | 3 | A |
| 10 dBm | 6 | 15:43:51 – 15:45:57 | −81.3 (−88 … −77) | 14.7 | 95.5 (94.7 – 96.0) | 1.29 | 706 (189 – 1256) | 592 | 3 | B |
| 5 dBm | — | — | — | — | — | — | — | — | — | — |
| 0 dBm | — | — | — | — | — | — | — | — | — | — |

**5 and 0 dBm: no data.** Those two settings were not run at LL2.

## 3. Notes

1. **The route changed between powers.** At 20 dBm the node was 2 hops away (rank 410); at 14 and 10 dBm it was 3 hops
   (rank 595 / 592). RSL, ETX and MAC TX success describe the link to the node's parent, which differs between the
   2-hop and 3-hop routes, so the 20 dBm rows are not strictly comparable with the others.
2. **RSL falls with TX power** (−76.1 → −78.8 → −81.3 dBm), with a spread of 3–11 dB inside each window.
   The first 10 dBm row (−88 dBm) is an outlier.
3. **The link stayed healthy:** fade margin 15–20 dB on average, MAC TX success 95–98 %, no parent changes.
4. **`pdr_percent` / MAC TX success** is counted since the node's counter started, so it changes slowly.
5. **Last 20 dBm row (15:30:41):** `rpl_rank` was not reported and is left empty; RSL dropped to −80 dBm there.
6. **Ping RTT is not a TX-power effect.** It is dominated by the multi-hop path and collector load (0.2–1.3 s at every power).
7. **`current_draw_ma` / `power_mw` are estimated** from a lookup table for 20, 14 and 10 dBm, not measured.
8. No temperature/humidity data (no sensor fitted).

## 4. Files

| File | Contents |
|---|---|
| `LL2_20dBm.csv` | The 7 rows at 20 dBm |
| `LL2_14dBm.csv` | The 8 rows at 14 dBm |
| `LL2_10dBm.csv` | The 6 rows at 10 dBm |
| `LL2_ALL.csv` | All 21 rows |
| `LL2_summary.csv` | Averages per power |
| `README.md` | This file |

Original exports in `backend/test_runs/2026-12-01/`: `152653_LL2_95.9m_LOS` (20 dBm), `153427_` (14 dBm), `154335_` (10 dBm).
