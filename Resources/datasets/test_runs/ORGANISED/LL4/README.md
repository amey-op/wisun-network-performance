# Wi-SUN FAN 1.1: test point LL4, node `…66da`

**Team 32 · 1 Dec 2026 · node `fd12:3456::eae:5fff:fe52:66da` · 96 m from the border router, line of sight**

## 1. Setup

| Item | Value |
|---|---|
| Border router | Raspberry Pi running `wsbrd` v2.10.3 with a Silicon Labs RCP (2.13.0), `fd12:3456::eae:5fff:fe52:6754` |
| Network | Wi-SUN FAN 1.1, "Wi-SUN Network", regulatory domain IN, channel plan 40, PHY mode ID 3, PAN ID 0x7028 |
| Node under test | `…fe52:66da` (ThingSpeak `node_id` 13943063078618), Wi-SUN Node Monitoring firmware |
| Test point | LL4, **96 m** from the border router (straight-line distance on the map), line of sight |
| Route | **3 hops** at every power (RPL rank 589–595) |
| Data | The Pi's log of each recording window, **plus 8 extra readings from ThingSpeak** that fall between the windows (section 3) |

## 2. Results

| TX power | Rows (Pi + ThingSpeak) | Window (IST) | RSL (dBm) mean (range) | Fade margin (dB) | MAC TX success % | ETX | Ping RTT ms mean (min–max) | RPL rank | Hops | Link grade |
|---|---|---|---|---|---|---|---|---|---|---|
| 20 dBm | 8 (7 + 1) | 16:32:47 – 16:36:16 | −82.4 (−86 … −76) | 13.6 | 98.8 (98.0 – 99.5) | 1.00 | 923 (202 – 1763) | 595 | 3 | A |
| 14 dBm | 8 (6 + 2) | 16:38:18 – 16:43:14 | −88.5 (−90 … −87) | 7.5 | 87.5 (77.6 – 91.1) | 1.23 | 520 (191 – 2179) | 595 | 3 | B (one C) |
| 10 dBm | 8 (6 + 2) | 16:47:06 – 16:50:50 | −91.4 (−95 … −88) | 4.6 | 96.0 (92.6 – 97.5) | 1.51 | 1023 (279 – 2063) | 589 | 3 | B |
| 5 dBm | 9 (7 + 2) | 16:51:26 – 16:56:24 | −95.9 (−98 … −93) | 0.1 | 96.7 (92.9 – 98.0) | 1.77 | 877 (190 – 2252) | 594 | 3 | B |
| 0 dBm | 8 (7 + 1) | 16:56:58 – 17:00:56 | −98.9 (−101 … −94) | −2.9 | 96.4 (93.8 – 98.2) | 2.24 | 1068 (666 – 1649) | 593 (594 in first row) | 3 | B |

All five powers (20, 14, 10, 5, 0 dBm) are covered, 41 rows in total (33 from the Pi, 8 from ThingSpeak). The `source` column in
every CSV says which.

## 3. The extra ThingSpeak rows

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

## 4. Notes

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

## 5. Files

| File | Contents |
|---|---|
| `LL4_20dBm.csv` | 8 rows (7 Pi + 1 ThingSpeak) |
| `LL4_14dBm.csv` | 8 rows (6 + 2) |
| `LL4_10dBm.csv` | 8 rows (6 + 2) |
| `LL4_5dBm.csv` | 9 rows (7 + 2) |
| `LL4_0dBm.csv` | 8 rows (7 + 1) |
| `LL4_ALL.csv` | All 41 rows |
| `LL4_summary.csv` | Averages per power, with Pi / ThingSpeak row counts |
| `README.md` | This file |

Original exports in `backend/test_runs/2026-12-01/`: `163221_` (20 dBm), `163759_` (14), `164712_` (10), `165248_` (5), `165754_` (0), all `LL4_96m_LOS`.
ThingSpeak rows are from `backend/archive/thingspeak_link.csv` (link channel 3569978).
