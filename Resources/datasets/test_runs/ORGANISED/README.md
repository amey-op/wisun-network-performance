# Team 32 Wi-SUN test data

> **Renumbered on 1 Dec:** T6 was never tested, so the dashboard, map and analysis now call the points T1–T9:
> folder `T7` = **T6** (20.1 m), `T8` = **T7** (30.6 m), `T9` = **T8** (46.2 m), `T10` = **T9** (60.5 m).
> Folder and file names below keep the names used at test time.

## Layout

One folder per test point (`T1 … T10`, `T9_60.5m_1Dec`, `LL1 … LL4`, and `STATIC/`). In each folder, for every TX power:

- `<point>_<power>dBm.csv`: link data from the node and the Pi (RSL, delivery, ETX, hops, latency)
- `<point>_<power>dBm_power.csv`: the power (current) capture for the same run
- `power_check/`: captures that failed the check, kept under their original names

The T folders also have `<point>_ALL.csv`, `<point>_summary.csv` and a `README.md`; the 1 Dec runs share `1Dec_runs_README.md` and `1Dec_runs_summary.csv`.
**`COVERAGE.md` lists which link files and power captures exist for every point and power, and how they were matched.**

| Folder | Node | Distance | Powers with data | Date |
|---|---|---|---|---|
| `T1/` | `…66da` | 80.9 m | 20, 14, 10, 5, 0 dBm | 30 Nov |
| `T2/` | `…66da` | 65.8 m | 20, 14, 10, 5 dBm | 30 Nov |
| `T3/` | `…66da` | 51.3 m | 20, 14, 10, 5 dBm (0 dBm did not join) | 30 Nov |
| `T4/` | `…66da` | 37.5 m | 20, 14, 10 dBm (5 dBm did not connect) | 30 Nov |
| `T5/` | `…66da` | 20.3–21.5 m | 20, 14, 10, 5 dBm | 30 Nov |
| `T7/` | `…66da` | 20.1 m | 20, 14, 10, 5 dBm (5 dBm unstable, 4 rows) | 30 Nov |
| `T8/` | `…66da` | 30.6 m | 20, 14 dBm (10 dBm did not connect) | 30 Nov |
| `T9/` | `…66da` | 46.2 m | 20, 14 dBm | 29 Nov |
| `T10/` | `…4113` | 60.1 m | 0, 5, 10, 14, 20 dBm | 20 Nov |
| `LL1/` | `…66da` | 72.9 m | 20, 14, 10, 5, 0 dBm (3 hops) | 1 Dec |
| `LL2/` | `…66da` | 95.9 m | 20, 14, 10 dBm (5 and 0 dBm not run) | 1 Dec |
| `LL3/` | `…66da` | 73 m | 20, 14, 10, 5, 0 dBm (3 hops, + ThingSpeak rows) | 1 Dec |
| `LL4/` | `…66da` | 96 m | 20, 14, 10, 5, 0 dBm (3 hops, + ThingSpeak rows) | 1 Dec |
| `T9_60.5m_1Dec/` | `…66da` | 60.5 m | 20, 14, 10 dBm (3 hops, + ThingSpeak rows): the **new T9** | 1 Dec |

> **T9 (60.5 m) has two data sets; use the new one (`T9_60.5m_1Dec`).** `T10/` (20 Nov, node `…4113`, 2 hops) is the old run and
> `T9_60.5m_1Dec/` (1 Dec, node `…66da`, 3 hops) is the new one, and `T10/` stays as the earlier record. Folder `T9/` is the 29 Nov run at 46.2 m, which is now called T8.
> The LL points and the new T9 are all relayed (3 hops), so their RSL is the link to the node's parent. Teammates' `power_*` /
> `Power_*` files in the same folders are power measurements and are separate from the `<test>_<power>dBm.csv` link data.

In every test folder:

- `<test>_<power>dBm.csv`: the rows at that power
- `<test>_ALL.csv`: all powers in one file
- `<test>_summary.csv`: averages per power
- `README.md`: setup, timings, results and notes

## Static deployment (`STATIC/`)

| Folder | Contents |
|---|---|
| `01_static_first_2026-11-20_to_29/` | First ThingSpeak export of the static nodes (20 Nov → 29 Nov 09:44) |
| `02_static_final_2026-11-20_to_29/` | Final export with all nodes (20 Nov → 29 Nov 18:56), including the first one |
| `03_static_14dBm_2026-11-29_to_30/` | `…4113` and `…8063` at 14 dBm (29 Nov 18:57 → 30 Nov 14:32) |
| `04_static_10dBm_8063_2026-11-30_to_12-01/` | `…8063` at 10 dBm, `…4113` at 14 dBm overnight (30 Nov 21:52 → 1 Dec 11:03), Pi 10 s data, AI model output |

The original exports (laptop copy, Pi copy, ThingSpeak window for each run) are still in `Resources/datasets/test_runs/raw_exports/2026-11-*/`.

## LOS / NLOS (corrected 1 Dec)

Folder names say `_LOS` for every point; the real environment is LOS for T1, T2, T3, T10 and NLOS for T4, T5, T7, T8, T9 (near points look up steeply at the terrace through the building edge and trees). Static: 695a NLOS, the rest LOS. See `STATIC/04_…/README.md`.

## Distances (corrected 1 Dec)

Use the map distances: T1 83.1, T2 68.1, T3 52.0, T4 36.5, T5 21.5, T7 20.1, T8 30.6, T9 46.2, T10 60.5 m. Folder and file names keep the distance shown at test time (T1 80.9, T2 65.8, T3 51.3, T4 37.5, T5 20.3/21.5, T10 60.1), before the pins were corrected.

## AI training dataset (1 Dec, `Code/backend/training_dataset.csv`)

Every row of the Pi's 10 s log (19 Nov → 1 Dec 11:03, 102,503 rows, all nodes except the other team's 8870), built by
`Code/backend/build_training_dataset.py`, plus the old 86d0 rows from before 19 Nov. Hops, rank, 0 dBm and multi-hop rows
are all kept. 101,963 rows have a known place (map distance + LOS/NLOS); the 540 rows while a node was being moved or
before it was placed are kept with distance 0 and are not used for training.

- **Static rows:** exactly as recorded (MAC success is the node's own value, cumulative since it started).
- **Dynamic test rows (T1–T10):** the whole time the node sat at the point is labelled, and MAC success is rebuilt per
  interval (last 2 min, same power, same boot) from ThingSpeak's failed-frame counter, because the node's own value
  is cumulative and still carried the previous power levels. `pdr_cumulative_percent` keeps the original;
  `pdr_method` says how each row was computed. Example: T1 @ 20 dBm 96.7 % → 100 %; T5 @ 10 dBm 59.4 % → 86.8 %.
