# Wi-SUN FAN 1.1: test point T9 (60.5 m), node `…66da`, 1 Dec 2026

**Team 32 · 1 Dec 2026 (18:03 – 18:36 IST) · node `fd12:3456::eae:5fff:fe52:66da` · 60.5 m from the border router, line of sight**

> This is the **new** T9 (map distance 60.5 m). It is the same place as the old **T10** of 20 Nov (60.1 m, node `…4113`), which
> after the 1 Dec renumbering is also called T9. The old folder `DATASET_T10_60.1m_LOS_node4113` is kept unchanged. The old T9 of
> 29 Nov (46.2 m) is now T8 and is a different place.

## 1. Setup

| Item | Value |
|---|---|
| Border router | Raspberry Pi running `wsbrd` v2.10.3 with a Silicon Labs RCP (2.13.0), `fd12:3456::eae:5fff:fe52:6754` |
| Network | Wi-SUN FAN 1.1, "Wi-SUN Network", regulatory domain IN, channel plan 40, PHY mode ID 3, PAN ID 0x7028 |
| Node under test | `…fe52:66da` (ThingSpeak `node_id` 13943063078618), Wi-SUN Node Monitoring firmware |
| Test point | T9, **60.5 m** from the border router (map distance), line of sight |
| Route | **3 hops** at every power |
| Data | The Pi's log of each recording window, **plus 8 extra readings from ThingSpeak** that fall between the windows (same rules as LL3 and LL4) |

## 2. Results

| TX power | Rows (Pi + ThingSpeak) | Window (IST) | RSL (dBm) mean (range) | MAC TX success % mean (range) | ETX | Ping RTT ms mean (min–max) | RPL rank | Hops | Path loss (dB) |
|---|---|---|---|---|---|---|---|---|---|
| 20 dBm | 8 (6 + 2) | 18:03:50 – 18:07:15 | -93.4 (-95 … -92) | 93.7 (91.1 – 95.5) | 1.87 | 591 (181 – 1001) | 591 | 3 | 113.4 |
| 14 dBm | 9 (5 + 4) | 18:25:32 – 18:30:54 | -96.7 (-98 … -95) | 95.3 (92.3 – 97.5) | 2.03 | 800 (524 – 1156) | 588 / 676 | 3 | 110.7 |
| 10 dBm | 7 (5 + 2) | 18:32:33 – 18:35:52 | -102.0 (-104 … -101) | 90.3 (87.5 – 94.0) | 1.54 | 542 (187 – 1934) | 676 | 3 | 112.0 |

Only 20, 14 and 10 dBm were run at this point (24 rows: 16 from the Pi, 8 from ThingSpeak). 5 and 0 dBm were not run.

## 3. Old T10 (20 Nov) against this run: which is better to use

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

## 4. Notes

1. **RSL is the node's link to its parent (3 hops)**, not the border router's own reading of the node.
2. **`pdr_percent` / MAC TX success** is counted since the node's counter started, so it changes slowly (87.5 % in the first
   10 dBm rows is a freshly restarted counter).
3. **The node was silent between 18:09 and 18:24**, between the 20 and 14 dBm windows: 15 polls with no link data (not included).
4. **RPL rank changed at 14 dBm** (588 → 676) and stayed 676 at 10 dBm; the route stayed at 3 hops.
5. `current_draw_ma` / `power_mw` are estimated (20, 14, 10 dBm). `hop_count` for the 8 ThingSpeak rows is 3 inferred from their RPL rank
   (the ThingSpeak health channel has no node id).

## 5. Files

| File | Contents |
|---|---|
| `T9_60.5m_20dBm.csv` / `_14dBm.csv` / `_10dBm.csv` | 8 / 9 / 7 rows (`source` column: `pi` or `thingspeak`) |
| `T9_60.5m_ALL.csv` | All 24 rows |
| `T9_summary.csv` | Averages per power |
| `README.md` | This file |

Original exports in `backend/test_runs/2026-12-01/`: `180335_` (20 dBm), `182619_` (14), `183328_` (10), all `T9_60.5m_LOS`.
