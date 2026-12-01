# 1 Dec runs: LL1, LL2, LL3, LL4 and the new T9 (60.5 m)

All runs used node `…66da`. Each point folder holds the per-power link files (`<point>_<power>dBm.csv`) and the power captures (`<point>_<power>dBm_power.csv`). `1Dec_runs_summary.csv` has the averages per power for every point. The notes for each point follow.
The matching power (current) measurements are in `<point>/` (`_power.csv` files).

---

## Wi-SUN FAN 1.1: test point LL1, node `…66da`

**Team 32 · 1 Dec 2026 · node `fd12:3456::eae:5fff:fe52:66da` · 72.9 m from the border router, line of sight**

### 1. Setup

| Item | Value |
|---|---|
| Border router | Raspberry Pi running `wsbrd` v2.10.3 with a Silicon Labs RCP (2.13.0), `fd12:3456::eae:5fff:fe52:6754` |
| Network | Wi-SUN FAN 1.1, "Wi-SUN Network", regulatory domain IN, channel plan 40, PHY mode ID 3, PAN ID 0x7028 |
| Node under test | `…fe52:66da`, Wi-SUN Node Monitoring firmware |
| Test point | LL1, **72.9 m** from the border router (straight-line distance on the map), line of sight |
| Route | **3 hops** at every power (RPL rank 587–595), not directly to the border router |
| Data | The Pi's own log of the node under test, one recording window per TX power (the 20 dBm window was run twice, see note 2) |

### 2. Results

| TX power | Rows | Window (IST) | RSL (dBm) mean (range) | Fade margin (dB) | MAC TX success % | ETX | Ping RTT ms mean (min–max) | RPL rank | Hops | Link grade |
|---|---|---|---|---|---|---|---|---|---|---|
| 20 dBm | 9 | 14:36:22 – 14:44:12 | −69.2 (−75 … −65) | 26.8 | 100 | 1.64 | 374 (195 – 736) | 595 | 3 | B |
| 14 dBm | 8 | 14:54:40 – 14:57:35 | −81.8 (−82 … −81) | 14.2 | 76.1 (67.3 – 82.0) | 1.07 (7 of 8 rows) | 574 (188 – 1409) | 589 | 3 (2 in first row) | C |
| 10 dBm | 9 | 15:00:56 – 15:04:42 | −79.8 (−84 … −78) | 16.2 | 96.4 (95.2 – 97.5) | 1.19 | 685 (189 – 1539) | 589 | 3 | A/B |
| 5 dBm | 6 | 15:08:10 – 15:10:28 | −88.5 (−90 … −87) | 7.5 | 97.6 (96.9 – 98.2) | 1.08 | 586 (244 – 1029) | 592 | 3 | A |
| 0 dBm | 7 | 15:14:46 – 15:17:26 | −92.9 (−96 … −90) | 3.1 | 100 | 1.00 | 957 (232 – 2101) | 587 | 3 | A |

All five powers (20, 14, 10, 5, 0 dBm) are covered, 39 rows in total.

### 3. Notes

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

### Files

One file per TX power in `LL1/` (`LL1_<power>dBm.csv`). Averages per power are in `1Dec_runs_summary.csv`; the matching power measurements are in `LL1/` (`_power.csv` files).

Original exports in `Resources/datasets/test_runs/raw_exports/2026-12-01/`: `143611_` and `144151_LL1_72.9m_LOS` (20 dBm), `145430_` (14 dBm),
`150042_` (10 dBm), `150749_` (5 dBm), `151444_` (0 dBm).


---

## Wi-SUN FAN 1.1: test point LL2, node `…66da`

**Team 32 · 1 Dec 2026 · node `fd12:3456::eae:5fff:fe52:66da` · 95.9 m from the border router, line of sight**

### 1. Setup

| Item | Value |
|---|---|
| Border router | Raspberry Pi running `wsbrd` v2.10.3 with a Silicon Labs RCP (2.13.0), `fd12:3456::eae:5fff:fe52:6754` |
| Network | Wi-SUN FAN 1.1, "Wi-SUN Network", regulatory domain IN, channel plan 40, PHY mode ID 3, PAN ID 0x7028 |
| Node under test | `…fe52:66da`, Wi-SUN Node Monitoring firmware |
| Test point | LL2, **95.9 m** from the border router (straight-line distance on the map), line of sight |
| Route | **2 hops** at 20 dBm (RPL rank 410); **3 hops** at 14 and 10 dBm (rank 595 / 592) |
| Data | The Pi's own log of the node under test, one recording window per TX power |

### 2. Results

| TX power | Rows | Window (IST) | RSL (dBm) mean (range) | Fade margin (dB) | MAC TX success % | ETX | Ping RTT ms mean (min–max) | RPL rank | Hops | Link grade |
|---|---|---|---|---|---|---|---|---|---|---|
| 20 dBm | 7 | 15:27:10 – 15:30:41 | −76.1 (−80 … −75) | 19.9 | 98.3 (96.9 – 100) | 1.29 | 562 (189 – 1193) | 410 (6 of 7 rows) | 2 | A/B |
| 14 dBm | 8 | 15:34:36 – 15:38:00 | −78.8 (−80 … −76) | 17.2 | 98.4 (97.6 – 99.0) | 1.13 | 290 (183 – 509) | 595 | 3 | A |
| 10 dBm | 6 | 15:43:51 – 15:45:57 | −81.3 (−88 … −77) | 14.7 | 95.5 (94.7 – 96.0) | 1.29 | 706 (189 – 1256) | 592 | 3 | B |
| 5 dBm | — | — | — | — | — | — | — | — | — | — |
| 0 dBm | — | — | — | — | — | — | — | — | — | — |

**5 and 0 dBm: no data.** Those two settings were not run at LL2.

### 3. Notes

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

### Files

One file per TX power in `LL2/` (`LL2_<power>dBm.csv`). Averages per power are in `1Dec_runs_summary.csv`; the matching power measurements are in `LL2/` (`_power.csv` files).

Original exports in `Resources/datasets/test_runs/raw_exports/2026-12-01/`: `152653_LL2_95.9m_LOS` (20 dBm), `153427_` (14 dBm), `154335_` (10 dBm).


---

## Wi-SUN FAN 1.1: test point LL3, node `…66da`

**Team 32 · 1 Dec 2026 · node `fd12:3456::eae:5fff:fe52:66da` · 73 m from the border router, line of sight**

### 1. Setup

| Item | Value |
|---|---|
| Border router | Raspberry Pi running `wsbrd` v2.10.3 with a Silicon Labs RCP (2.13.0), `fd12:3456::eae:5fff:fe52:6754` |
| Network | Wi-SUN FAN 1.1, "Wi-SUN Network", regulatory domain IN, channel plan 40, PHY mode ID 3, PAN ID 0x7028 |
| Node under test | `…fe52:66da` (ThingSpeak `node_id` 13943063078618), Wi-SUN Node Monitoring firmware |
| Test point | LL3, **73 m** from the border router (straight-line distance on the map), line of sight |
| Route | **3 hops** at every power (RPL rank 585–599) |
| Data | The Pi's log of each recording window, **plus 8 extra readings from ThingSpeak** that fall between the windows (section 3) |

### 2. Results

| TX power | Rows (Pi + ThingSpeak) | Window (IST) | RSL (dBm) mean (range) | Fade margin (dB) | MAC TX success % | ETX | Ping RTT ms mean (min–max) | RPL rank | Hops | Link grade |
|---|---|---|---|---|---|---|---|---|---|---|
| 20 dBm | 7 (6 + 1) | 15:53:55 – 15:56:32 | −60.9 (−65 … −57) | 35.1 | 97.6 (96.9 – 98.2) | 1.08 | 687 (192 – 1805) | 585 | 3 | A |
| 14 dBm | 8 (6 + 2) | 15:59:34 – 16:02:33 | −70.0 (−73 … −67) | 26.0 | 94.7 (93.1 – 96.2) | 1.08 | 427 (226 – 723) | 599 | 3 | A/B |
| 10 dBm | 8 (6 + 2) | 16:06:44 – 16:11:07 | −72.5 (−78 … −69) | 23.5 | 100 | 1.58 | 629 (188 – 962) | 594 | 3 | A/B |
| 5 dBm | 8 (6 + 2) | 16:13:05 – 16:16:56 | −78.9 (−84 … −75) | 17.1 | 86.6 (84.4 – 89.7) | 1.12 | 680 (183 – 1779) | 595 | 3 | B (one C) |
| 0 dBm | 8 (7 + 1) | 16:18:12 – 16:23:00 | −82.6 (−87 … −80) | 13.4 | 96.0 (86.7 – 98.1) | 1.23 | 658 (246 – 861) | 595 | 3 | B |

All five powers (20, 14, 10, 5, 0 dBm) are covered, 39 rows in total (31 from the Pi, 8 from ThingSpeak). The `source` column in
every CSV says which.

### 3. The extra ThingSpeak rows

The Pi window exports miss some readings that the node still pushed to ThingSpeak. They were added when **all** of these held:

- ThingSpeak `node_id` is `13943063078618` (`…66da`), so it is the same node. The channel also holds the other node, `…9258`, which was left out.
- The row falls between the first LL3 window start (15:53:47) and the last window end (16:23:02).
- The row has an RSL reading, and the **TX power the node itself reported** in that row (ThingSpeak `tx_power_dbm`) is the power of the
  window just before or just after it. The row is filed under the power the node reported.
- It is not a duplicate of a Pi row (same ping RTT within 10 s).

Rows added: 15:56:32 (20 dBm), 15:59:34 and 16:02:33 (14), 16:06:44 and 16:11:07 (10), 16:13:05 and 16:16:56 (5), 16:18:12 (0).

Fields come from the ThingSpeak link channel: `rsl_in` → `rsl_dbm`, `mac_tx_success_pct` → `pdr_percent`, `etx`, `rpl_rank`, `rtt_ms` →
`latency_ms`. Fade margin, link grade and the estimated current draw use the same rules as the Pi rows.

**Left out:**

- 5 rows with no RSL (15:57:31, 15:58:14, 16:04:00, 16:05:29, 16:12:21): the node answered the ping but sent no link data.
- Rows before 15:53:47 (15:46 – 15:53). The node was still being moved from LL2, e.g. −44 dBm at 15:52:07 with the same rank.
- Rows after 16:23:02 (16:23:49 – 16:29:29). The 0 dBm RSL there falls to −92 … −102 dBm with ETX rising to 2.07, which is not the
  LL3 reading; whether the node was still at LL3 after the window closed is not recorded, so they are not included.

### 4. Notes

1. **`hop_count` is 3 for every row.** The Pi rows report 3. The ThingSpeak health channel has no node id, so its hop count could
   not be matched to this node reliably; for the 8 ThingSpeak rows 3 is inferred because their RPL rank is identical to the Pi rows at the same power.
2. **RSL is the node's link to its parent (3 hops)**, not the border router's own reading of the node. It falls with TX power
   (−61 → −70 → −72.5 → −79 → −83 dBm).
3. **`pdr_percent` / MAC TX success** is counted since the node's counter started, so it changes slowly. It is lowest at 5 dBm (84–90 %).
4. **ETX at 10 dBm (1.58 mean)** is pulled up by the first two rows (2.0) before it settled to 1.17.
5. **Ping RTT is not a TX-power effect** (0.2–1.8 s at every power, 3 hops).
6. **`current_draw_ma` / `power_mw` are estimated** from a lookup table (20, 14, 10 dBm only; empty at 5 and 0 dBm), not measured.
7. No temperature/humidity data (no sensor fitted).

### Files

One file per TX power in `LL3/` (`LL3_<power>dBm.csv`). Averages per power are in `1Dec_runs_summary.csv`; the matching power measurements are in `LL3/` (`_power.csv` files).

Original exports in `Resources/datasets/test_runs/raw_exports/2026-12-01/`: `155347_` (20 dBm), `155941_` (14), `160735_` (10), `161346_` (5), `162002_` (0), all `LL3_73m_LOS`.
ThingSpeak rows are from `backend/archive/thingspeak_link.csv` (link channel 3569978).


---

## Wi-SUN FAN 1.1: test point LL4, node `…66da`

**Team 32 · 1 Dec 2026 · node `fd12:3456::eae:5fff:fe52:66da` · 96 m from the border router, line of sight**

### 1. Setup

| Item | Value |
|---|---|
| Border router | Raspberry Pi running `wsbrd` v2.10.3 with a Silicon Labs RCP (2.13.0), `fd12:3456::eae:5fff:fe52:6754` |
| Network | Wi-SUN FAN 1.1, "Wi-SUN Network", regulatory domain IN, channel plan 40, PHY mode ID 3, PAN ID 0x7028 |
| Node under test | `…fe52:66da` (ThingSpeak `node_id` 13943063078618), Wi-SUN Node Monitoring firmware |
| Test point | LL4, **96 m** from the border router (straight-line distance on the map), line of sight |
| Route | **3 hops** at every power (RPL rank 589–595) |
| Data | The Pi's log of each recording window, **plus 8 extra readings from ThingSpeak** that fall between the windows (section 3) |

### 2. Results

| TX power | Rows (Pi + ThingSpeak) | Window (IST) | RSL (dBm) mean (range) | Fade margin (dB) | MAC TX success % | ETX | Ping RTT ms mean (min–max) | RPL rank | Hops | Link grade |
|---|---|---|---|---|---|---|---|---|---|---|
| 20 dBm | 8 (7 + 1) | 16:32:47 – 16:36:16 | −82.4 (−86 … −76) | 13.6 | 98.8 (98.0 – 99.5) | 1.00 | 923 (202 – 1763) | 595 | 3 | A |
| 14 dBm | 8 (6 + 2) | 16:38:18 – 16:43:14 | −88.5 (−90 … −87) | 7.5 | 87.5 (77.6 – 91.1) | 1.23 | 520 (191 – 2179) | 595 | 3 | B (one C) |
| 10 dBm | 8 (6 + 2) | 16:47:06 – 16:50:50 | −91.4 (−95 … −88) | 4.6 | 96.0 (92.6 – 97.5) | 1.51 | 1023 (279 – 2063) | 589 | 3 | B |
| 5 dBm | 9 (7 + 2) | 16:51:26 – 16:56:24 | −95.9 (−98 … −93) | 0.1 | 96.7 (92.9 – 98.0) | 1.77 | 877 (190 – 2252) | 594 | 3 | B |
| 0 dBm | 8 (7 + 1) | 16:56:58 – 17:00:56 | −98.9 (−101 … −94) | −2.9 | 96.4 (93.8 – 98.2) | 2.24 | 1068 (666 – 1649) | 593 (594 in first row) | 3 | B |

All five powers (20, 14, 10, 5, 0 dBm) are covered, 41 rows in total (33 from the Pi, 8 from ThingSpeak). The `source` column in
every CSV says which.

### 3. The extra ThingSpeak rows

Added with the same rules as LL3. A ThingSpeak row was added when **all** of these held:

- ThingSpeak `node_id` is `13943063078618` (`…66da`). The other node on the channel (`…9258`) was left out.
- The row falls between the first LL4 window start (16:32:21) and the last window end (17:00:58).
- The row has an RSL reading, and the **TX power the node itself reported** in that row matches the power of the window just before
  or just after it. The row is filed under the power the node reported.
- It is not a duplicate of a Pi row (same ping RTT within 10 s).

Rows added: 16:36:16 (20 dBm), 16:42:32 and 16:43:14 (14), 16:47:06 and 16:50:50 (10), 16:51:26 and 16:51:57 (5), 16:56:58 (0).

Fields: `rsl_in` → `rsl_dbm`, `mac_tx_success_pct` → `pdr_percent`, `etx`, `rpl_rank`, `rtt_ms` → `latency_ms`. Fade margin,
link grade and the estimated current draw use the same rules as the Pi rows.

**Left out:**

- 3 rows with no RSL (16:37:29, 16:45:41, 16:46:34): the node answered the ping but sent no link data.
- Before the first window: 16:30:55 and 16:31:22 (20 dBm, −85 dBm). The node was still being moved from LL3, so its position is not confirmed.
- After the last window: 17:01:27 (0 dBm, −99 dBm, ETX 2.34), 29 s after the window closed. It looks like an LL4 reading but the position
  after the window is not recorded.

### 4. Notes

1. **`hop_count` is 3 for every row.** The Pi rows report 3. The ThingSpeak health channel has no node id, so for the 8 ThingSpeak
   rows 3 is inferred because their RPL rank matches the Pi rows (589–595).
2. **RSL is the node's link to its parent (3 hops)**, not the border router's own reading of the node. It falls with every power step
   (−82 → −88.5 → −91 → −96 → −99 dBm).
3. **The link was at the edge from 5 dBm down.** Fade margin (RSL + 96) is about 0 dB at 5 dBm and negative at 0 dBm (down to −5), below
   the assumed −96 dBm sensitivity, yet the node stayed joined at 3 hops with MAC TX success above 92 %.
4. **ETX rises as power falls** (1.00 → 1.23 → 1.51 → 1.77 → 2.24): more retransmissions on the weaker link.
5. **`pdr_percent` / MAC TX success** is counted since the node's counter started, so it changes slowly. The lowest values (77.6 % at the
   start of 14 dBm) come from that counter, not from the link.
6. **Ping RTT is not a TX-power effect** (0.2–2.3 s at every power, 3 hops).
7. **`current_draw_ma` / `power_mw` are estimated** from a lookup table (20, 14, 10 dBm only; empty at 5 and 0 dBm), not measured.
8. No temperature/humidity data (no sensor fitted).

### Files

One file per TX power in `LL4/` (`LL4_<power>dBm.csv`). Averages per power are in `1Dec_runs_summary.csv`; the matching power measurements are in `LL4/` (`_power.csv` files).

Original exports in `Resources/datasets/test_runs/raw_exports/2026-12-01/`: `163221_` (20 dBm), `163759_` (14), `164712_` (10), `165248_` (5), `165754_` (0), all `LL4_96m_LOS`.
ThingSpeak rows are from `backend/archive/thingspeak_link.csv` (link channel 3569978).


---

## Wi-SUN FAN 1.1: test point T9 (60.5 m), node `…66da`, 1 Dec 2026

**Team 32 · 1 Dec 2026 (18:03 – 18:36 IST) · node `fd12:3456::eae:5fff:fe52:66da` · 60.5 m from the border router, line of sight**

> This is the **new** T9 (map distance 60.5 m). It is the same place as the old **T10** of 20 Nov (60.1 m, node `…4113`), which
> after the 1 Dec renumbering is also called T9. The old folder `DATASET_T10_60.1m_LOS_node4113` is kept unchanged. The old T9 of
> 29 Nov (46.2 m) is now T8 and is a different place.

### 1. Setup

| Item | Value |
|---|---|
| Border router | Raspberry Pi running `wsbrd` v2.10.3 with a Silicon Labs RCP (2.13.0), `fd12:3456::eae:5fff:fe52:6754` |
| Network | Wi-SUN FAN 1.1, "Wi-SUN Network", regulatory domain IN, channel plan 40, PHY mode ID 3, PAN ID 0x7028 |
| Node under test | `…fe52:66da` (ThingSpeak `node_id` 13943063078618), Wi-SUN Node Monitoring firmware |
| Test point | T9, **60.5 m** from the border router (map distance), line of sight |
| Route | **3 hops** at every power |
| Data | The Pi's log of each recording window, **plus 8 extra readings from ThingSpeak** that fall between the windows (same rules as LL3 and LL4) |

### 2. Results

| TX power | Rows (Pi + ThingSpeak) | Window (IST) | RSL (dBm) mean (range) | MAC TX success % mean (range) | ETX | Ping RTT ms mean (min–max) | RPL rank | Hops | Path loss (dB) |
|---|---|---|---|---|---|---|---|---|---|
| 20 dBm | 8 (6 + 2) | 18:03:50 – 18:07:15 | -93.4 (-95 … -92) | 93.7 (91.1 – 95.5) | 1.87 | 591 (181 – 1001) | 591 | 3 | 113.4 |
| 14 dBm | 9 (5 + 4) | 18:25:32 – 18:30:54 | -96.7 (-98 … -95) | 95.3 (92.3 – 97.5) | 2.03 | 800 (524 – 1156) | 588 / 676 | 3 | 110.7 |
| 10 dBm | 7 (5 + 2) | 18:32:33 – 18:35:52 | -102.0 (-104 … -101) | 90.3 (87.5 – 94.0) | 1.54 | 542 (187 – 1934) | 676 | 3 | 112.0 |

Only 20, 14 and 10 dBm were run at this point (24 rows: 16 from the Pi, 8 from ThingSpeak). 5 and 0 dBm were not run.

### 3. Old T10 (20 Nov) against this run: which is better to use

| | Old T10 (20 Nov) | New T9 (1 Dec) |
|---|---|---|
| Node | `…4113` (also a static node afterwards) | `…66da` (the node used for T1–T8 and LL1–LL4) |
| Route | 2 hops via `…86d0` | 3 hops, as in LL1–LL4 |
| Powers / rows | 0, 5, 10, 14, 20 dBm; 52 rows, but the 13 rows at 0 dBm carry a stale −85 dBm, so 39 rows have a real RSL | 20, 14, 10 dBm; 24 rows, all with a real RSL |
| Corrections needed | hop count (3 → 2), 3 missed ETX values emptied, stale RSL at 0 dBm | none |
| Path loss across powers (TX − RSL) | **85, 89, 98, 100, 104 dB** at 0, 5, 10, 14, 20 dBm: spread of 19 dB, so RSL did not follow the TX power | **110.7, 112.0, 113.4 dB**: spread of 2.7 dB, as physics expects |
| RSL vs power | −85.2, −84.5, −88.4, −86.1, −83.7 dBm: flat, not ordered by power | −102.0, −96.7, −93.4 dBm: rises with power |

**Both are used.** The two runs are the same place but different nodes and routes, so they are kept side by side and both feed
the AI training set (labelled T9, 60.5 m). Notes on each: path loss belongs to the place, so it should stay about constant when only
the power changes. In the new run it does; in the old run the RSL stays near −85 dBm at every power, so it did not follow the
setting (the old README already notes stale values before about 00:45, and the 13 rows at 0 dBm carry a stale −85 dBm). The new run
uses the same node and the same 3-hop procedure as the rest of the dataset and needed no corrections, but it only has 20, 14 and
10 dBm and a weak signal (−93 to −102 dBm). In both runs the node reached the border router through a relay, so RSL is the link to
that parent and not the direct 60.5 m link. The old data is in `DATASET_T10_60.1m_LOS_node4113`.

### 4. Notes

1. **RSL is the node's link to its parent (3 hops)**, not the border router's own reading of the node.
2. **`pdr_percent` / MAC TX success** is counted since the node's counter started, so it changes slowly (87.5 % in the first
   10 dBm rows is a freshly restarted counter).
3. **The node was silent between 18:09 and 18:24**, between the 20 and 14 dBm windows: 15 polls with no link data (not included).
4. **RPL rank changed at 14 dBm** (588 → 676) and stayed 676 at 10 dBm; the route stayed at 3 hops.
5. `current_draw_ma` / `power_mw` are estimated (20, 14, 10 dBm). `hop_count` for the 8 ThingSpeak rows is 3 inferred from their RPL rank
   (the ThingSpeak health channel has no node id).

### Files

One file per TX power in `T9_60.5m_1Dec/` (`T9_60.5m_<power>dBm.csv`). Averages per power are in `1Dec_runs_summary.csv`; the matching power measurements are in `T9_60.5m_1Dec/` (`_power.csv` files).

Original exports in `Resources/datasets/test_runs/raw_exports/2026-12-01/`: `180335_` (20 dBm), `182619_` (14), `183328_` (10), all `T9_60.5m_LOS`.
