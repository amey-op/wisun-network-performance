# Static deployment: `…8063` at 10 dBm overnight (30 Nov 21:52 → 1 Dec 11:03 IST)

Commands (ThingSpeak Commands channel): `…4113` → 14 dBm at 30 Nov 21:46, `…8063` → 10 dBm at 21:49. Both nodes
rebooted to apply it (`…8063` back at 21:51). `…6a4b` and `…695a` stayed at 20 dBm. `…66da` stopped reporting at 22:05
(end of the T-point testing); `…8870` is the other team's node.

| File | Contents |
|---|---|
| `raw_thingspeak/10dbm_static_*.csv` | ThingSpeak export taken 1 Dec ~11:02 (all four channels, 29 Nov 13:27 → 1 Dec 11:02) |
| `Resources/datasets/archive/pi/real_telemetry.csv` | The Pi's full 10 s log (all nodes, from the start, up to 1 Dec 11:03) |
| `ai_training_rows_static_10dBm.csv` | 240 rows (1 per 10 min, 1-hop only) used to retrain the AI model |
| `ai_model_output.json` | Old vs retrained model predictions against the measurements, and the model's TX recommendation per node |

## Results (Pi 10 s data, after 21:52)

| Node | Map distance | TX | Rows | RSL in | ETX | MAC success | Hops | RTT median |
|---|---|---|---|---|---|---|---|---|
| `…8063` | 6.2 m | **10 dBm** | 2,256 | −44.4 (was −35 at 20 dBm) | 1.10 | 100.0 % | 1 throughout | 298 ms |
| `…4113` | 85 m | 14 dBm | 2,265 | −56.1 (was −52) | 1.40 | 99.9 % | 1 (2 for 5 min at 21:49–21:54) | 183 ms |
| `…6a4b` | 28 m | 20 dBm | 2,229 | −42.1 | 1.08 | 100.0 % | 1 | 72 ms |
| `…695a` | 65 m | 20 dBm | 2,197 | −55.4 (to its parent) | 1.33 | 99.3 % | 2 throughout, via `…6a4b` | 257 ms |

## What happened

1. **`…8063` at 10 dBm is fine.** RSL fell about 9 dB, matching the 10 dB power cut, and still leaves a ~52 dB fade
   margin over −96 dBm. MAC success stayed at 100 %, ETX 1.1, and it never left 1 hop all night. 10 dBm draws
   35 mA, against 125 mA at 20 dBm (72 % less).
2. **The change made other nodes re-route.** While `…8063` and `…4113` rebooted for their new powers (21:49–21:54),
   `…4113` went to **2 hops** (rank 268) and rejoined the border router directly after ~5 min. `…66da` was seen at
   **3 hops** (rank ~428) at 22:05 before it was switched off.
3. **`…8063` is a backup parent.** The live routing graph (1 Dec 11:05) shows `…6a4b` and `…4113` each with two
   parents, the border router **and `…8063`**, and `…695a → …6a4b → BR`. Lowering 8063's power makes it a costlier
   alternative but it is still listed.
4. **`…695a` rank jump at 07:45 on 1 Dec.** The rank rose from ~265 to ~490 (still 2 hops via `…6a4b`, ETX spike to
   2.1 just before) and was ~430 by 11:00. RSL did not change, so this is a route-cost change, not a weaker link.
   `…6a4b` also rebooted 4 times between 02:30 and 02:56, which briefly raised `…695a`'s ETX (2.1 at 03:00).

## AI model (retrained 1 Dec 11:16 with LOS/NLOS labels)

Environment labels, from where the terrace border router can be seen (and confirmed by the data: far points are
stronger than near ones, so the near points are obstructed by the steep angle, building edge and trees):

| LOS | NLOS |
|---|---|
| T1 83.1 m, T2 68.1 m, T3 52.0 m, T10 60.5 m; static 8063 6.2 m, 6a4b 28 m, 4113 85 m | T4 36.5 m, T5 21.5 m, T7 20.1 m, T8 30.6 m, T9 46.2 m; static 695a 65 m (always 2 hops) |

T10 is labelled LOS from the site, although its test ran at 2 hops (−85 dBm to the parent). T6 was never tested.

Training data: test-route rows in `Code/backend/real_telemetry.csv` relabelled; 320 static
rows in `ai_training_rows_static_10dBm.csv` (8063, 6a4b, 4113 LOS; 695a NLOS, 80 each). Full output: `ai_model_output_los_nlos.json`.

Model recommendation (lowest power with predicted PDR ≥ 95 %):

| Point | Env | Recommended | Predicted PDR at 10 / 14 / 20 dBm |
|---|---|---|---|
| T1, T2, T3, T10 | LOS | 10 dBm | 96–99 / 94–100 / 96–100 |
| T4 | NLOS | 14 dBm | 82.6 / 98.9 / 98.2 |
| T7 | NLOS | 14 dBm | 92.5 / 98.9 / 98.4 |
| T5 | NLOS | 20 dBm | 61.4 / 84.1 / 97.7 |
| T8 | NLOS | 20 dBm (only 92.7 %) | 80.0 / 79.0 / 92.7 |
| T9 | NLOS | 20 dBm (only 68 %) | 68.8 / 58.7 / 68.2 |
| 8063, 4113 | LOS | 10 dBm | ~100 at all powers |
| 695a | NLOS | 20 dBm | 69 / 71 / 99.3 (only 20 dBm measured) |

How far to trust it: on points it has seen, the model reproduces the measurements (RSL error 0.03 dB). With each
distance held out in turn, the RSL error is 3–15 dB for most points and 25–35 dB for 37.5 m and the two close static
nodes, so it does not yet generalise to new places; the per-point recommendations mostly restate what was measured.
The pattern is the useful result: **LOS points work at 10 dBm, NLOS points need 14–20 dBm, and T8/T9 fail even at 20.**

## AI training rows from all static data (added 1 Dec 11:37)

`ai_training_rows_all_static.csv` (superseded by `Code/backend/training_dataset.csv`): one row per node
per 10 min from the Pi's 10 s log, 20 Nov → 1 Dec, at the map distances:

| Node | Where | Env | Period | TX kept | Rows |
|---|---|---|---|---|---|
| 86d0 | 695a's spot, 65 m | NLOS | 20 Nov 00:52 → 29 Nov 10:52 | 20 | 515 |
| 695a | 65 m | NLOS | 29 Nov 12:33 → 1 Dec | 20 | 279 |
| 4113 | 85 m | LOS | 20 Nov 01:25 → 1 Dec | 20, 14 | 1,243 |
| 6a4b | 28 m | LOS | 19 Nov → 1 Dec | 20, 0 (22–29 Nov, RSL ~16 dB lower, so real) | 1,296 |
| 8063 | 6.2 m | LOS | 29 Nov 23:15 → 30 Nov 19:03, and the 10 dBm night | 14, 10 | 200 |

These were intermediate steps. The final model uses every row (see `Code/backend/training_dataset.csv`). In this intermediate version, left out: the T10 test windows on 20 Nov; scattered "0 dBm" rows of 4113/8063 (reported while rejoining); 8063's
"20 dBm" rows (on 30 Nov 19:05–21:49 they show the same −35 dBm as at 14 dBm, so the reported value was wrong).
