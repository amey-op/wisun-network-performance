# Wi-SUN: all nodes, ThingSpeak export 20–29 Nov 2026 ("final")

The full ThingSpeak export taken on 29 Nov at 18:56, before the channels were cleared. It covers every node
(static deployment plus test nodes). Times are IST. Border router: Raspberry Pi `fd12:3456::eae:5fff:fe52:6754`,
"Wi-SUN Network", IN, channel plan 40, PHY mode 3.

This export **includes everything** in `STATIC_DEPLOYMENT_2026-11-20_to_2026-11-29` (taken on 29 Nov at 09:44),
plus 09:44–18:56 on 29 Nov, when nodes `…8063`, `…695a` and `…66da` were added.

## Folders

| Folder / file | Contents |
|---|---|
| `raw_thingspeak/final_linkquality.csv` | Link channel as exported (30,004 rows) |
| `raw_thingspeak/final_nodehealth.csv` | Health channel as exported (29,826 rows) |
| `raw_thingspeak/final_borderrouter.csv` | Border-router channel as exported (21,885 rows) |
| `raw_thingspeak/final_commands.csv` | TX-power commands sent from the dashboard (13, on 20 and 29 Nov) |
| `per_node/node_<id>.csv` | One file per node, link and health joined, readable columns, IST time, `online = no` for unanswered polls |
| `per_node/border_router.csv` | Border-router channel with readable columns |

## Nodes

| Node | Rows (no answer) | First → last (IST) | Hops | RSL in median | RSL out median | ETX median | MAC success mean |
|---|---|---|---|---|---|---|---|
| `…6a4b` | 18,913 (153) | 20 Nov 15:37 → 29 Nov 18:55 | 1 | −58 | −53 | 1.16 | 99.9 % |
| `…4113` | 5,444 (35) | 20 Nov 00:52 → 29 Nov 18:53 | 1 (2 on 20 Nov) | −54 | −60 | 1.41 | 99.9 % |
| `…86d0` | 5,244 (1,299) | 20 Nov 00:52 → 29 Nov 12:42 | 1, then 2 (via `…6a4b`) | −72 | −89 | 1.55 | 63.2 % |
| `…695a` | 204 (6) | 29 Nov 12:33 → 18:52 | 2 (via `…6a4b`) | −56 | −53 | 1.32 | 99.3 % |
| `…8063` | 196 (0) | 29 Nov 10:55 → 18:53 | 1 | −54.5 | −48 | 1.16 | 99.9 % |
| `…66da` | 3 (0) | 29 Nov 18:46 → 18:49 | 3 | −95 | −91 | 2.0 | 100 % |

RSL in = how strongly the node's parent hears the node; RSL out = how strongly the node hears its parent.

## TX power and signal, 28–29 Nov (from this data)

| Node | TX power reported | Rows | Period | RSL in median | RSL out median |
|---|---|---|---|---|---|
| `…6a4b` | 0 dBm | 3,467 | 28 Nov 00:00 → 29 Nov 11:48 | −66 | −58 |
| `…6a4b` | 20 dBm | 676 | 29 Nov 11:50 → 18:55 | −42 | −55 |
| `…4113` | 20 dBm | 1,326 | 28 Nov 00:01 → 29 Nov 13:04 | −54 | −60 |
| `…4113` | 0 dBm | 133 | 29 Nov 13:13 → 18:53 | −69 | −59 |
| `…8063` | 0 dBm | 33 | 29 Nov 10:55 → 12:02 | −55 | −49 |
| `…8063` | 20 dBm | 163 | 29 Nov 12:04 → 18:53 | −54 | −48 |
| `…86d0` | 20 dBm | 1,427 | 28 Nov 00:00 → 29 Nov 10:52 | −72 | −89 |
| `…695a` | 20 dBm | 198 | 29 Nov 12:33 → 18:52 | −56 | −53 |

## Notes

- The border router stopped hearing nodes between about 21 Nov 02:00 and 22 Nov 13:08 (radio restart on 22 Nov). Details are in
  `../STATIC_DEPLOYMENT_2026-11-20_to_2026-11-29/README.md`.
- `…86d0` was moved to a laptop on 29 Nov and has no data after 12:42.
- Temperature / humidity exist only for `…4113`. Some values are impossible (humidity up to 110 %), so filter before use.

## Related datasets in `Resources/datasets/test_runs/raw_exports/`

| Folder | Contents |
|---|---|
| `DATASET_T10_60.1m_LOS_node4113/` | T10 power sweep (0/5/10/14/20 dBm), node `…4113`, 20 Nov |
| `DATASET_T9_46.2m_LOS_node66da/` | T9, node `…66da`, 29 Nov (20 and 14 dBm so far) |
| `STATIC_DEPLOYMENT_2026-11-20_to_2026-11-29/` | Earlier export of the same channels (up to 29 Nov 09:44) |
