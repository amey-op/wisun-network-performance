# Link data and power data: what exists and how it was matched

For every test point and TX power there are two files: the **link** data from the node and the Pi (`<point>_<power>dBm.csv`: RSL, delivery,
ETX, hops, latency) and the **power** capture from the Energy Profiler (`<point>_<power>dBm_power.csv`: current and voltage over time).
They sit side by side in one folder per point. A capture that passed the check below has the clean name; one that did not is kept in
`<point>/power_check/` with the name it was saved with.

## Coverage

`L9` = link file with 9 rows. `P✓` = power capture present and the check passed. `P?` = a capture exists but the check failed (see below).
`P–` = no capture. `–` = nothing recorded at that power.

| Folder | Now called | Distance (m) | Date | 20 dBm | 14 dBm | 10 dBm | 5 dBm | 0 dBm |
|---|---|---|---|---|---|---|---|---|
| `T1` | T1 | 80.9 | 30 Nov | L7 · P? | L6 · P✓ | L20 · P✓ | L22 · P✓ | L8 · P✓ |
| `T2` | T2 | 65.8 | 30 Nov | L5 · P✓ | L6 · P✓ | L5 · P✓ | L5 · P✓ | – |
| `T3` | T3 | 51.3 | 30 Nov | L8 · P✓ | L7 · P✓ | L6 · P– | L7 · P✓ | – |
| `T4` | T4 | 37.5 | 30 Nov | L5 · P✓ | L5 · P✓ | L6 · P✓ | – | – |
| `T5` | T5 | 20.3–21.5 | 30 Nov | L5 · P✓ | L5 · P✓ | L7 · P✓ | L5 · P✓ | – |
| `T7` | T6 | 20.1 | 30 Nov | L6 · P✓ | L6 · P✓ | L5 · P✓ | L4 · P– | – |
| `T8` | T7 | 30.6 | 30 Nov | L6 · P✓ | L5 · P✓ | – | – | – |
| `T9` | T8 | 46.2 | 29 Nov | L6 · P✓ | L5 · P? | – | – | – |
| `T10` | T9 | 60.1 | 20 Nov | L12 · P? | L16 · P? | L5 · P? | L6 · P✓ | L13 · P? |
| `T9_60.5m_1Dec` | T9 | 60.5 | 1 Dec | L8 · P✓ | L9 · P✓ | L7 · P✓ | – | – |
| `LL1` | LL1 | 72.9 | 1 Dec | L9 · P✓ | L8 · P✓ | L9 · P✓ | L6 · P✓ | L7 · P✓ |
| `LL2` | LL2 | 95.9 | 1 Dec | L7 · P✓ | L8 · P✓ | L6 · P✓ | – | – |
| `LL3` | LL3 | 73 | 1 Dec | L7 · P✓ | L8 · P✓ | L8 · P✓ | L8 · P✓ | L8 · P✓ |
| `LL4` | LL4 | 96 | 1 Dec | L8 · P✓ | L8 · P✓ | L8 · P✓ | L9 · P✓ | L8 · P✓ |

**46 of the 54 link files have a verified power capture.**

## Where a power capture is missing or fails the check

| Folder | Power | Problem |
|---|---|---|
| `T1` | 20 dBm | present but fails the check |
| `T3` | 10 dBm | no capture |
| `T7` | 5 dBm | no capture |
| `T9` | 14 dBm | present but fails the check |
| `T10` | 20 dBm | present but fails the check |
| `T10` | 14 dBm | present but fails the check |
| `T10` | 10 dBm | present but fails the check |
| `T10` | 0 dBm | present but fails the check |

## How the captures were checked

A capture has no timestamps (only time since the capture started), so it cannot be matched to a link run by time. Two things were used:

1. **The power in the file name** (the power the capture was meant for).
2. **The peak current in the capture**, which depends on the TX power. In the 46 captures that pass, the peak is:

| TX power | Peak current (mA) | Captures |
|---|---|---|
| 0 dBm | 22.0 – 23.4 | 4 |
| 5 dBm | 26.4 – 29.5 | 8 |
| 10 dBm | 39.1 – 40.6 | 10 |
| 14 dBm | 54.0 – 56.1 | 12 |
| 20 dBm | 97.7 – 107.5 | 12 |

A capture passes when its peak falls in the band of the power in its name (below 25 mA = 0 dBm, 25–34 = 5, 34–47 = 10, 47–70 = 14, above 70 = 20).
Mean current is not used: it includes idle time and is about 10–16 mA at every power.

**Captures that failed the check (kept in `power_check/`):**

| File | Power in the name | Peak (mA) | Power the peak points to |
|---|---|---|---|
| `T1/power_check/power_T1-VC_10_dbm.csv` | 10 | 54.1 | 14 |
| `T1/power_check/power_T1-VC_20_dbm.csv` | 20 | 54.1 | 14 |
| `T1/power_check/power_T1-VC_5_dbm.csv` | 5 | 54.4 | 14 |
| `T10/power_check/power_T10_Vindhya_A2_0dBm.csv` | 0 | 26.5 | 5 |
| `T10/power_check/power_T10_Vindhya_A2_10dBm.csv` | 10 | 26.4 | 5 |
| `T10/power_check/power_T10_Vindhya_A2_14dBm.csv` | 14 | 26.4 | 5 |
| `T10/power_check/power_T10_Vindhya_A2_20dBm.csv` | 20 | 26.4 | 5 |
| `T9/power_check/power_T9_A2_left_14dbm.csv` | 14 | 100.0 | 20 |

- **T1:** the four older captures (`power_T1-VC_*`) all peak at about 54 mA, the 14 dBm level, so the 5, 10 and 20 dBm ones were probably taken at 14 dBm
  (the T1 notes record that the 10 and 5 dBm settings were saved but not yet applied). The `via_code` captures pass for 0, 5 and 10 dBm.
  There is no valid 20 dBm capture for T1.
- **T10:** all five captures peak at 26.4 to 26.5 mA whatever the power in the name, so only the 5 dBm one is consistent. The other four cannot be confirmed.
  For the 60.5 m place, **use the new run (`T9_60.5m_1Dec`)**, which has a verified power capture at all three of its powers. `T10` stays as the earlier record.
- **T9 (46.2 m):** `power_T9_A2_left_14dbm.csv` peaks at 100 mA, the 20 dBm level. The link notes say the node only reported 14 dBm from 20:35:11, so the capture
  was probably taken while it was still at 20 dBm.

## The T9 files

The teammates' `T9` folder held five captures from two different T9 runs. They were assigned from the file names and the capture length: `power_T9_10dbm_new`,
`power_T9_14dbm_new` and `power_T9_A2_20_dbm` (213 s) belong to the new T9 of 1 Dec (60.5 m, run windows of about 3 to 4 minutes) and are in `T9_60.5m_1Dec/`.
`power_T9_A2_Left_20dBm` (644 s) and `power_T9_A2_left_14dbm` (353 s) belong to the old T9 of 29 Nov (46.2 m, longer runs) and are in `T9/`. This assignment is
inferred, not recorded.

## Format of a power capture

Semicolon-separated, one row per sample: `Device ID ; Time (us) ; Current (mA) ; Voltage (V) ; PC ; Function Name ; File Name ; Line number`. The device id is
`9DFB_440288135`. A capture is about 14,000 to 65,000 rows (roughly 2.5 to 11 minutes at about 10 ms per sample).
These currents are not the dashboard's estimated active-TX values (125 / 58 / 35 mA at 20 / 14 / 10 dBm): the profiler peaks are about 99 / 55 / 39 mA.

Point names in the first column are the names used at test time; the second column gives the current name (T6 was never tested, so T7 to T10 were renamed on 1 Dec).
