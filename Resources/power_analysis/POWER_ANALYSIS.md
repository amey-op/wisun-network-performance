# Power profile vs TX power

Team 32 · from the Energy Profiler captures in `esw-m26-32_illuminati/Resources/datasets/test_runs/ORGANISED/<point>/<point>_<power>dBm_power.csv`
(the 46 captures that passed the power check in `COVERAGE.md`; the 8 that failed are left out).

## What a capture looks like

Each capture is current (mA) and voltage (V) every 10 ms for about 2.5 to 11 minutes. The current sits on a flat **baseline** of about 10.5 to 11.8 mA
(the node awake and idle, presumably listening) and then jumps up in short **bursts**: each burst is the node transmitting a packet. A burst has a flat top, and the
height of that top is the current the radio draws while transmitting. One burst, from the LL4 captures:

| Power | Baseline (mA) | Burst top (mA) |
|---|---|---|
| 20 dBm | 11.2 | 97.0 |
| 14 dBm | 11.3 | 54.3 |
| 10 dBm | 10.5 | 38.6 |
| 5 dBm | 10.5 | 27.6 |
| 0 dBm | 10.0 | 20.9 |

## Result 1: the peak height falls as the power falls (confirmed)

At every test point, the peak rises strictly with TX power. Over all 46 captures (median, with the range):

| TX power | Captures | Peak current (mA) | Range (mA) | Drop vs 20 dBm |
|---|---|---|---|---|
| 20 dBm | 12 | **98.8** | 96.9 – 107.3 | 0 % |
| 14 dBm | 12 | **54.6** | 53.4 – 55.9 | −45 % |
| 10 dBm | 10 | **39.2** | 38.7 – 40.6 | −60 % |
| 5 dBm | 8 | **28.1** | 26.3 – 29.5 | −72 % |
| 0 dBm | 4 | **22.7** | 21.9 – 23.3 | −77 % |

The ranges are narrow, so the peak is a reliable fingerprint of the TX power (this is also how the captures were matched to their power).

## Result 2: energy per transmitted packet

The charge in one burst above the baseline (current × time) is the energy cost of one transmission. Median per full burst:

| TX power | Charge per burst (mC) | Burst length (ms) | Saving vs 20 dBm |
|---|---|---|---|
| 20 dBm | 3.88 | 51 | 0 % |
| 14 dBm | 1.92 | 50 | −51 % |
| 10 dBm | 1.33 | 60 | −66 % |
| 5 dBm | 0.89 | 68 | −77 % |
| 0 dBm | 0.63 | 70 | −84 % |

Lower power gives a lower peak but a slightly longer burst (more samples at the lower step), so the energy saving (−51 to −84 %) is a bit bigger than the
peak drop. Multiply by the 3.29 V supply for millijoules (3.88 mC = 12.8 mJ at 20 dBm).

## Result 3: what this does to the whole node (read this one carefully)

| TX power | Mean power over the capture (mW) | Saving vs 20 dBm | Time spent transmitting |
|---|---|---|---|
| 20 dBm | 43.1 | 0 % | 2.4 % |
| 14 dBm | 40.2 | −7 % | 2.1 % |
| 10 dBm | 38.0 | −12 % | 2.8 % |
| 5 dBm | 36.4 | −15 % | 3.1 % |
| 0 dBm | 37.8 | −12 % | 3.2 % |

The node transmits for only 2 to 3 % of the time (about 30 to 37 bursts a minute at every power, because the polling traffic is the same), and the rest of the time
it draws the 10.5 to 11.8 mA baseline. So **lowering the TX power cuts the transmit energy by half to four fifths, but the whole-node average power by only 7 to 15 %**.
The saving is real but it only applies to the transmit part. A node that sends more often, or whose baseline is lower (sleeping between packets), would gain more.

## Result 4: using it together with the link data

Energy to get one packet through = charge per burst × ETX (tries per packet) ÷ delivery rate. With the measured charge per burst and the link data for each place
(`link_energy_per_place_power.csv`), the lowest power that still keeps delivery at 95 % or more is as follows (places use the current names: T6 = old T7, T7 = old T8, T8 = old T9, and T9 pools the two 60.5 m runs):

| Place | Distance (m) | Powers measured | Lowest power with delivery ≥ 95 % | Delivery there | Transmit-energy saving vs 20 dBm |
|---|---|---|---|---|---|
| T6 | 20.1 | 5,10,14,20 | 14 dBm | 97.9 % | 31 % |
| T5 | 21.5 | 5,10,14,20 | 20 dBm | 100 % | 0 % |
| T7 | 30.6 | 14,20 | 20 dBm | 98.1 % | 0 % |
| T4 | 36.5 | 10,14,20 | 14 dBm | 98.0 % | 47 % |
| T8 | 46.2 | 14,20 | none reaches 95 % | | |
| T3 | 52.0 | 5,10,14,20 | 10 dBm | 95.9 % | 62 % |
| T9 | 60.5 | 0,5,10,14,20 | 5 dBm | 98.3 % | 85 % |
| T2 | 68.1 | 5,10,14,20 | 10 dBm | 98.6 % | 69 % |
| LL1 | 72.9 | 0,5,10,14,20 | 0 dBm | 100 % | 91 % |
| LL3 | 73.0 | 0,5,10,14,20 | 0 dBm | 98.8 % | 82 % |
| T1 | 83.1 | 0,5,10,14,20 | 5 dBm | 98.6 % | 77 % |
| LL2 | 95.9 | 10,14,20 | 10 dBm | 96.3 % | 66 % |
| LL4 | 96.0 | 0,5,10,14,20 | 0 dBm | 97.5 % | 63 % |

On average, using the lowest sufficient power cuts the transmit energy by **56 %** against always using 20 dBm. The LL and T9 points are relayed (3 hops), so their delivery
describes the link to the parent relay, not the long link to the border router; that is why they reach 95 % at very low power.

## How to use this

1. **Replace the estimated current table.** The dashboard uses 125 / 58 / 35 mA at 20 / 14 / 10 dBm. The measured burst tops are 98.8 / 54.6 / 39.2 mA, so the 20 dBm estimate is
   about 26 % too high and the 10 dBm one about 11 % too low, and 5 and 0 dBm (28.1 and 22.7 mA) have no value at all today. Use the measured table everywhere the estimate appears
   (`knowledge.py`, `field_analysis.py`, `api.py`, the `MA` table in `verdicts.js`). The savings shown against 20 dBm then become 45 / 60 / 72 / 77 % for 14 / 10 / 5 / 0 dBm.
2. **Use energy per delivered packet for the recommendation.** The "Goldilocks" power can be chosen as the lowest power with delivery ≥ 95 %, ranked by charge per burst × ETX, which
   is what the table above does. This gives the AI optimiser an energy figure that comes from measurement.
3. **Say plainly in the report** that the transmit-energy saving is large (51 to 84 %) but the whole-node saving is 7 to 15 %, and why (2 to 3 % of the time transmitting).
4. **Add a power plot to the dashboard:** the burst overlay above (same time scale, five powers) shows the idea at a glance, and a bar chart of peak mA against TX power with the
   old estimate beside it shows how the measured values differ.

## Limits of this analysis

- Samples are 10 ms apart and averaged, so a burst shorter than 10 ms looks lower and wider. The peak is therefore taken as the 99.9th percentile of the capture, and the
  charge per burst is the median over bursts that reach 90 % of that peak.
- The charge per burst varies with packet length, so it is noisy in a single capture (LL4: 1.30 mC at 14 dBm, 2.25 at 10 dBm). Only the medians over all captures are monotonic.
- The baseline differs from capture to capture (10.0 to 11.8 mA), which moves the whole-node averages by a few percent; the 0 dBm mean power (37.8 mW) sits above 5 dBm (36.4 mW) for this reason, and there are only 4 captures at 0 dBm.
- The profiler measures the whole board, so these are board currents, not the radio alone.
- 8 captures failed the power check and are not used: four older T1 files (peak 54 mA whatever their name), four T10 files (peak 26 mA whatever their name), and one T9 (46.2 m) 14 dBm file (peak 100 mA).

## Files

| File | Contents |
|---|---|
| `power_per_capture.csv` | Baseline, peak, bursts per minute, charge per burst, mean current and power for each of the 54 captures (`verified` says whether it passed the check) |
| `power_by_tx_power.csv` | The medians and ranges per TX power used above |
| `energy_per_point.csv` | The table in result 4 |
| `link_energy_per_place_power.csv` | Delivery, ETX, hops, charge per burst and energy per delivered packet for each place and power |
