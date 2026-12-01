# T10

**Team 32 · 20 Nov 2026 (00:35–01:20 IST) · node `fd12:3456::8aba:74ff:fefb:4113` · 60.1 m from the border router, line of sight**

## 1. Setup

| Item | Value |
|---|---|
| Border router | Raspberry Pi 5 running `wsbrd` v2.10.3 (Silicon Labs Wi-SUN border router), with a Silicon Labs RCP (firmware 2.13.0, API 2.20.1) over USB |
| Network | Wi-SUN FAN 1.1, network name "Wi-SUN Network", regulatory domain IN, channel plan 40, PHY mode ID 3, PAN ID 0x7028 |
| Node under test | `…fefb:4113`, Silicon Labs xG28 running the Wi-SUN *Node Monitoring* application |
| Relay | `…fe99:86d0` (a second node). The node under test reached the border router **through this relay: 2 hops** (border router → `…86d0` → `…4113`) |
| Test point | T10, **60.1 m** from the border router (straight-line distance between the two positions on the map), line of sight |
| Data path | The Pi polls each node about every 15–30 s (ping plus CoAP status/statistics) and logs every reading locally. These files are taken from that local log. |

## 2. Procedure

The node under test stayed at T10. Its TX power setting was changed from the dashboard, in steps of
0 → 5 → 10 → 14 → 20 dBm (a CoAP write to the node: set, save to NVM3, read back). For each setting a
recording window was started, then ended and exported. The read-back confirmed the stored value every time.

## 3. Results per TX power setting

| TX setting | Rows | Window (IST) | Median interval | RSL (dBm) mean ± sd | PDR % mean | ETX mean | Ping RTT ms mean (min–max) | RPL rank | Hops |
|---|---|---|---|---|---|---|---|---|---|
| 0 dBm  | 13 | 00:35:31–00:41:54 | 30 s | −85.2 ± 0.5 * | 98.62 | 2.77 | 1061 (169–3961) | 580 | 2 |
| 5 dBm  | 6  | 00:48:22–00:50:30 | 25 s | −84.5 ± 1.9 | 98.00 | 2.48 | 1453 (159–2785) | 632–686 | 2 |
| 10 dBm | 5  | 00:58:01–01:03:17 | 70 s | −88.4 ± 0.8 | 97.83 | 2.80 | 1321 (175–1857) | 659–686 | 2 |
| 14 dBm | 16 | 01:10:02–01:14:50 | 17 s | −86.1 ± 1.1 | 97.62 | 2.72 | 380 (130–1336) | 815 | 2 |
| 20 dBm | 12 | 01:16:36–01:19:47 | 16 s | −83.7 ± 2.3 | 97.67 | 2.19 | 445 (127–1551) | 516–815 | 2 |

\* The 0 dBm RSL is not a real measurement (section 6, point 1).

Full per-row data is in the CSV files. The averages are also in `T10_summary.csv`.

## 4. Observations

1. **The link was marginal but stable.** Fade margin above the assumed −96 dBm sensitivity was only 7–17 dB.
   ETX of 2.2–2.8 means roughly 2–3 transmissions per delivered packet, yet the node stayed joined
   throughout with 2 hops at every setting.
2. **PDR stays between 97.6 and 98.6 %.** This column is cumulative since the node booted (about 00:03),
   so it changes very slowly and cannot show a short-term change between settings.
3. **Ping RTT dropped from about 1–1.5 s (0–10 dBm) to about 0.4 s (14–20 dBm).** This is *not* a TX-power
   effect. At 01:07:53 the collector was changed to send fewer CoAP requests per poll, which stopped them
   competing with the ping on the 2-hop path. Every row from 14 dBm onwards was recorded after that change.
4. **The RPL rank changed between 516 and 815.** This is the rank advertised by the node's parent (the relay),
   so it reflects the relay's own path to the border router, not the node under test.

## 5. Columns in the CSV files

| Column | Meaning |
|---|---|
| `timestamp` | Local time on the Pi (IST) when the reading was logged |
| `node_id`, `node_name` | IPv6 address of the node under test, and its short name |
| `zone`, `distance_m`, `environment` | Test point label (T10), distance to the border router (m), LOS or NLOS |
| `tx_power_dbm` | TX power of the node, read back over CoAP |
| `rsl_dbm` | Received signal level in dBm. From about 00:45 on, this is how strongly the parent (the relay) hears the node, as the node reports it |
| `fade_margin_db` | `rsl_dbm + 96`, the margin above an assumed −96 dBm receiver sensitivity |
| `pdr_percent` | MAC transmit success, `100 × (1 − tx_failed / tx_count)`, counted since the node booted |
| `etx` | The node's ETX estimate to its parent (expected transmissions per packet) |
| `rpl_rank` | RPL rank of the node's parent |
| `hop_count` | Hops from the border router, from the routing tree in `wsbrd` |
| `parent_changes` | RPL local plus global repairs (0 throughout) |
| `latency_ms` | ICMPv6 ping round-trip time from the border router to the node |
| `link_grade` | A/B/C from PDR and ETX (A: PDR ≥ 95 % and ETX ≤ 1.2) |
| `current_draw_ma`, `power_mw` | **Estimated** from a lookup table for the TX setting (10/14/20 dBm only), not measured |

## 6. Data quality and corrections

1. **Stale RSL before about 00:45.** All 13 rows at 0 dBm carry a stale −85 dBm reported by the border
   router. The border router cannot hear a 2-hop node directly. From about 00:45 the RSL comes from the
   node's own report of its link to its parent.
2. **Corrections made in these files** (the raw exports are kept unchanged):
   - **0 dBm rows:** `hop_count` was 3 because of a parsing bug fixed at about 00:44. The node was 2 hops away; set to 2.
   - **Three rows with missed readings** (5 dBm at 00:48:22; 10 dBm at 01:00:56 and 01:03:17): a missed ETX
     had been written as a default 1.0, so ETX is left empty instead. The missed TX value in the two 10 dBm
     rows was filled with 10.
3. **Few rows at 5 and 10 dBm.** Before 01:07:53 the Pi managed only one reading every 25–70 s from this
   2-hop node.

## 7. Files

| File | Contents |
|---|---|
| `T10_<P>dBm.csv` | Rows for one TX setting (0, 5, 10, 14, 20) |
| `T10_ALL.csv` | All 52 rows in one file |
| `T10_summary.csv` | Rows, time window and averages per setting |
| `README.md` | This file |
