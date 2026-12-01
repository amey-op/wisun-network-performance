# Wi-SUN FAN 1.1: test point LL3, node `…66da`

**Team 32 · 1 Dec 2026 · node `fd12:3456::eae:5fff:fe52:66da` · 73 m from the border router, line of sight**

## 1. Setup

| Item | Value |
|---|---|
| Border router | Raspberry Pi running `wsbrd` v2.10.3 with a Silicon Labs RCP (2.13.0), `fd12:3456::eae:5fff:fe52:6754` |
| Network | Wi-SUN FAN 1.1, "Wi-SUN Network", regulatory domain IN, channel plan 40, PHY mode ID 3, PAN ID 0x7028 |
| Node under test | `…fe52:66da` (ThingSpeak `node_id` 13943063078618), Wi-SUN Node Monitoring firmware |
| Test point | LL3, **73 m** from the border router (straight-line distance on the map), line of sight |
| Route | **3 hops** at every power (RPL rank 585–599) |
| Data | The Pi's log of each recording window, **plus 8 extra readings from ThingSpeak** that fall between the windows (section 3) |

## 2. Results

| TX power | Rows (Pi + ThingSpeak) | Window (IST) | RSL (dBm) mean (range) | Fade margin (dB) | MAC TX success % | ETX | Ping RTT ms mean (min–max) | RPL rank | Hops | Link grade |
|---|---|---|---|---|---|---|---|---|---|---|
| 20 dBm | 7 (6 + 1) | 15:53:55 – 15:56:32 | −60.9 (−65 … −57) | 35.1 | 97.6 (96.9 – 98.2) | 1.08 | 687 (192 – 1805) | 585 | 3 | A |
| 14 dBm | 8 (6 + 2) | 15:59:34 – 16:02:33 | −70.0 (−73 … −67) | 26.0 | 94.7 (93.1 – 96.2) | 1.08 | 427 (226 – 723) | 599 | 3 | A/B |
| 10 dBm | 8 (6 + 2) | 16:06:44 – 16:11:07 | −72.5 (−78 … −69) | 23.5 | 100 | 1.58 | 629 (188 – 962) | 594 | 3 | A/B |
| 5 dBm | 8 (6 + 2) | 16:13:05 – 16:16:56 | −78.9 (−84 … −75) | 17.1 | 86.6 (84.4 – 89.7) | 1.12 | 680 (183 – 1779) | 595 | 3 | B (one C) |
| 0 dBm | 8 (7 + 1) | 16:18:12 – 16:23:00 | −82.6 (−87 … −80) | 13.4 | 96.0 (86.7 – 98.1) | 1.23 | 658 (246 – 861) | 595 | 3 | B |

All five powers (20, 14, 10, 5, 0 dBm) are covered, 39 rows in total (31 from the Pi, 8 from ThingSpeak). The `source` column in
every CSV says which.

## 3. The extra ThingSpeak rows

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

## 4. Notes

1. **`hop_count` is 3 for every row.** The Pi rows report 3. The ThingSpeak health channel has no node id, so its hop count could
   not be matched to this node reliably; for the 8 ThingSpeak rows 3 is inferred because their RPL rank is identical to the Pi rows at the same power.
2. **RSL is the node's link to its parent (3 hops)**, not the border router's own reading of the node. It falls with TX power
   (−61 → −70 → −72.5 → −79 → −83 dBm).
3. **`pdr_percent` / MAC TX success** is counted since the node's counter started, so it changes slowly. It is lowest at 5 dBm (84–90 %).
4. **ETX at 10 dBm (1.58 mean)** is pulled up by the first two rows (2.0) before it settled to 1.17.
5. **Ping RTT is not a TX-power effect** (0.2–1.8 s at every power, 3 hops).
6. **`current_draw_ma` / `power_mw` are estimated** from a lookup table (20, 14, 10 dBm only; empty at 5 and 0 dBm), not measured.
7. No temperature/humidity data (no sensor fitted).

## 5. Files

| File | Contents |
|---|---|
| `LL3_20dBm.csv` | 7 rows (6 Pi + 1 ThingSpeak) |
| `LL3_14dBm.csv` | 8 rows (6 + 2) |
| `LL3_10dBm.csv` | 8 rows (6 + 2) |
| `LL3_5dBm.csv` | 8 rows (6 + 2) |
| `LL3_0dBm.csv` | 8 rows (7 + 1) |
| `LL3_ALL.csv` | All 39 rows |
| `LL3_summary.csv` | Averages per power, with Pi / ThingSpeak row counts |
| `README.md` | This file |

Original exports in `backend/test_runs/2026-12-01/`: `155347_` (20 dBm), `155941_` (14), `160735_` (10), `161346_` (5), `162002_` (0), all `LL3_73m_LOS`.
ThingSpeak rows are from `backend/archive/thingspeak_link.csv` (link channel 3569978).
