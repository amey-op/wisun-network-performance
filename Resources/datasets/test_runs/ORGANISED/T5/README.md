# T5

**Team 32 · 30 Nov 2026 · node `fd12:3456::eae:5fff:fe52:66da` · about 20–21.5 m from the border router, line of sight**

## 1. Setup

| Item | Value |
|---|---|
| Border router | Raspberry Pi running `wsbrd` v2.10.3 with a Silicon Labs RCP (2.13.0), `fd12:3456::eae:5fff:fe52:6754` |
| Network | Wi-SUN FAN 1.1, "Wi-SUN Network", regulatory domain IN, channel plan 40, PHY mode ID 3, PAN ID 0x7028 |
| Node under test | `…fe52:66da`, Wi-SUN Node Monitoring firmware |
| Test point | T5. The map distance was **20.3 m** for the 20 dBm run and **21.5 m** for the 14 and 10 dBm runs (the T5 pin was moved between the runs). Line of sight |
| Route | **1 hop**, directly to the border router, at 20/14/10 dBm (parent `6754`, 1 neighbour). At 5 dBm it ended up at **3 hops** (note 4) |
| TX power changes | Each one was saved on the node and followed by a reboot so it took effect |

## 2. Results

| TX power | Distance | Rows | Window (IST) | RSL (dBm) mean (range) | MAC TX success % | ETX | Ping RTT ms mean (min–max) | Hops |
|---|---|---|---|---|---|---|---|---|
| 20 dBm | 20.3 m | 5 | 18:47:00 – 18:48:37 | -74.6 (-76.0 … -73.0) | 100.0 | 1.5 | 274 (64.2 – 593.0) | 1 |
| 14 dBm | 21.5 m | 5 | 18:54:43 – 18:56:20 | -77.6 (-79.0 … -76.0) | 84.2 | 2.2 | 99 (61.6 – 201.0) | 1 |
| 10 dBm | 21.5 m | 7 | 19:09:35 – 19:12:00 | -76.9 (-79.0 … -76.0) | 63.4 | 4.6 | 322 (62.9 – 1637.0) | 1 |
| 5 dBm | 21.5 m | 5 | 19:13:43 – 19:20:15 | see note 4 | 78.6 – 95.0 | 1.0 – 3.5 | 921 (87 – 3500) | 1, then 3 |

Per-row values are in the CSV for each power.

## 3. Notes

1. **At 10 dBm the link was weak:** ETX about 4–5, and about half of the Pi's polls got no answer around 19:07–19:08.
2. **`pdr_percent` / MAC TX success** is counted since the node last started; the node restarts at each power change.
4. **5 dBm (5 rows: the Pi log 19:12:30 – 19:19:52 merged with your dashboard export 19:14:48 – 19:20:59, duplicates removed):** the node kept losing the network.
   The first two rows (19:13:43, 19:14:11) are 1 hop with RSL −76/−77. It then dropped out, restarted at about 19:15:20,
   and came back at **3 hops**, with parent `…695a` (border router → `…6a4b` → `…695a` → `…66da`; 19:17:12, 19:18:36, 19:20:15) with RSL −105/−104/−79. The last row has no MAC-success or ETX value and a 3.5 s ping. In those two rows RSL is for the link to its
   parent (another node), so it is not comparable with the 1-hop rows.
3. **Temperature and humidity for this node are not environment data:** no sensor was fitted. The node's sensor code returned two
   readings around 18:48–18:52 and otherwise reports "si7021 not responding". Ignore them.

## 4. Files

| File | Contents |
|---|---|
| `T5_20dBm.csv` | The 5 rows at 20 dBm |
| `T5_14dBm.csv` | The 5 rows at 14 dBm |
| `T5_10dBm.csv` | The 7 rows at 10 dBm |
| `T5_5dBm.csv` | The 5 rows at 5 dBm |
| `T5_ALL.csv` | All rows of this dataset |
| `T5_summary.csv` | Averages per power |
| `README.md` | This file |

Original dashboard exports: `Resources/datasets/test_runs/raw_exports/2026-11-30/184656_T5_20.3m_LOS_20dBm/`, `Resources/datasets/test_runs/raw_exports/2026-11-30/185427_T5_21.5m_LOS_14dBm/`, `Resources/datasets/test_runs/raw_exports/2026-11-30/190928_T5_21.5m_LOS_10dBm/`, `Resources/datasets/test_runs/raw_exports/2026-11-30/191230_T5_21.5m_LOS_5dBm/` (5 dBm, from the Pi log) and `Resources/datasets/test_runs/raw_exports/2026-11-30/191448_T5_21.5m_LOS_5dBm_dashboard/` (5 dBm, your export).
