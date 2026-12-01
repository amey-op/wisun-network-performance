# T8

**Team 32 · 30 Nov 2026 · node `fd12:3456::eae:5fff:fe52:66da` · 30.6 m from the border router, line of sight**

## 1. Setup

| Item | Value |
|---|---|
| Border router | Raspberry Pi running `wsbrd` v2.10.3 with a Silicon Labs RCP (2.13.0), `fd12:3456::eae:5fff:fe52:6754` |
| Network | Wi-SUN FAN 1.1, "Wi-SUN Network", regulatory domain IN, channel plan 40, PHY mode ID 3, PAN ID 0x7028 |
| Node under test | `…fe52:66da`, Wi-SUN Node Monitoring firmware |
| Test point | T8, **30.6 m** from the border router (straight-line distance on the map), line of sight |
| Route | **1 hop**, directly to the border router, at 20 dBm (parent `6754`); **3 hops via `…695a`** (border router → `…6a4b` → `…695a` → `…66da`) at 14 dBm |
| TX power changes | Each one was saved on the node and followed by a reboot so it took effect (14 dBm 20:00:27, 10 dBm 20:13:56) |

## 2. Results

| TX power | Rows | Window (IST) | RSL (dBm) mean (range) | MAC TX success % | ETX | Ping RTT ms mean (min–max) | Hops |
|---|---|---|---|---|---|---|---|
| 20 dBm | 6 | 19:57:19 – 19:59:40 | -77.5 (-79.0 … -76.0) | 92.6 | 2.1 | 209 (61.8 – 629.0) | 1 |
| 14 dBm | 5 | 20:08:00 – 20:13:10 | -88.6 (-103.0 … -79.0) | 76.2 | 3.2 | 1674 (192.0 – 3228.0) | 3 (via `…695a`) |
| 10 dBm | — | — | — | — | — | — | — |

**10 dBm: no data, the node did not connect.** It was set to 10 dBm at 20:13:56, rebooted, and sent no reading afterwards.

## 3. Notes

1. **At 14 dBm the node routed through `…695a`, 3 hops.** RSL in those rows is for its link to `…695a`, so it is not
   comparable with the 1-hop rows at 20 dBm.
   In the first two 14 dBm rows that link reads −103 dBm. In the last three (−79) the node's parent-link reading was
   missing, so the value is the border router's own (older) reading of the node; treat those three RSL values as unreliable.
2. **`pdr_percent` / MAC TX success** is counted since the node last started; the node restarts at each power change.
3. **Temperature/humidity values from this node are not environment data** (no sensor fitted).

## 4. Files

| File | Contents |
|---|---|
| `T8_20dBm.csv` | The 6 rows at 20 dBm |
| `T8_14dBm.csv` | The 5 rows at 14 dBm |
| `T8_ALL.csv` | All rows |
| `T8_summary.csv` | Averages per power |
| `README.md` | This file |

Original exports in `Resources/datasets/test_runs/raw_exports/2026-11-30/`: `195708_T8_30.6m_LOS_20dBm/`, `200723_T8_30.6m_LOS_14dBm/`.
