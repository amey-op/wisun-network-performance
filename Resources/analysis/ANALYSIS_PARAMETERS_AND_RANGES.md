# Wi-SUN TX-power study: parameters and good/bad ranges

Team 32 · all values are read from the project code (`backend/`, `frontend/src/`) and the datasets. Fade margin is not used
in this write-up.

---

## 1. Fixed setup

| Parameter | Value | Meaning |
|---|---|---|
| Standard | Wi-SUN FAN 1.1 | Wi-SUN field-area-network profile |
| Network name | "Wi-SUN Network" | Network the nodes join |
| Regulatory domain | IN | India sub-GHz band plan |
| Channel plan ID | 40 | Silicon Labs channel plan |
| PHY mode ID | 3 | Radio modulation / data-rate mode |
| PAN ID | 0x7028 | Network identifier |
| Border router | Raspberry Pi, `wsbrd` v2.10.3, RCP firmware 2.13.0 | Border-router software and radio co-processor |
| Node firmware | Wi-SUN Node Monitoring | Reports status over CoAP |
| Node under test | `…66da` (ThingSpeak id 13943063078618) | Moved between test points |
| Other nodes | `…6a4b`, `…695a`, `…4113`, `…8063` static; `…8870` is another team's | 8870 is excluded from training |

## 2. What is varied: TX power

| Parameter | Value | Meaning |
|---|---|---|
| TX power steps tested | 20, 14, 10, 5, 0 dBm | Set on the node over CoAP (`tx_power_ddbm`), saved to NVM3 and applied with a reboot |
| Powers in the AI model | 10, 14, 20 dBm | The model and Field Analysis page use only these |
| Estimated current | 20 dBm 125 mA (412.5 mW) · 14 dBm 58 mA (191.4 mW) · 10 dBm 35 mA (115.5 mW) | Estimated from a lookup table, not measured; no value for 5 and 0 dBm |
| Saving vs 20 dBm | 14 dBm 53.6 % · 10 dBm 72 % | `(125 − mA) / 125` |
| Project goal | Lowest power that still gives ≥ 95 % delivery | The "Goldilocks" power |

## 3. Test points (distance from the border router)

| Point | Distance (m) | Notes |
|---|---|---|
| T1 | 80.9 | line of sight |
| T2 | 65.8 | |
| T3 | 51.3 | |
| T4 | 37.5 | |
| T5 | 20.3 / 21.5 | two positions used |
| T7 | 20.1 | |
| T8 | 30.6 | 10 dBm: node did not join |
| T9 | 46.2 | |
| T10 | 60.1 | node `…4113`, 2 hops via `…86d0` |
| LL1 | 72.9 | 3 hops, all five powers |
| LL2 | 95.9 | 20, 14, 10 dBm only |
| LL3 | 73 | 3 hops, all five powers |
| LL4 | 96 | 3 hops, all five powers |

Static node spots: `8063` 6.2 m, `6a4b` 28.0 m, `4113` 85.0 m (all LOS); `695a` 65.0 m (NLOS).

## 4. Measured values and their ranges

### RSL: received signal level (dBm, closer to 0 = stronger)

| Range | Verdict | Meaning |
|---|---|---|
| above −70 | **Excellent** | Heard loud and clear |
| −70 to −85 | **Good** | Solid signal with comfortable margin |
| −85 to −95 | **Marginal** | Works, but close to the radio's limit; small changes can cause losses |
| below −95 | **Weak** | Very close to the limit; expect dropped packets |

For a multi-hop node, RSL is the link to its **parent** (ThingSpeak `rsl_in`), not the border router's own reading.
The device card colour uses three bands (green above −70, amber −70 to −85, red below −85), so −85 to −95 is amber text
"Marginal" but a red card.

### PDR: MAC TX success (%)

`100 × (1 − tx_failed / tx_count)`, counted since the node's counter started (so it changes slowly).

| Range | Verdict | Meaning |
|---|---|---|
| 95 % and above | **Excellent** | Meets the 95 % project target |
| 85 % to under 95 % | **Okay** | Some packets need resending |
| under 85 % | **Poor** | Many packets lost |

### ETX: tries per packet (1.00 = perfect)

| Range | Verdict | Meaning |
|---|---|---|
| 1.00 to 1.2 | **Excellent** | Packets arrive on the first try |
| over 1.2 to 2.0 | **Fair** | Packets often need a second try |
| over 2.0 | **Poor** | Packets need many tries |

### Ping RTT: latency (ms)

| Range | Verdict | Meaning |
|---|---|---|
| under 150 | **Fast** | Normal for a Wi-SUN link |
| 150 to 500 | **Slowish** | Higher than usual |
| 500 and above | **Slow** | Very slow response |
| no reply | **No reply** | Node not answering pings |

These are 1-hop values. A 2–3 hop node regularly sits at 300–1500 ms, so most multi-hop readings read "Slow" on a healthy link.

### Link grade (A / B / C)

| Grade | Rule (live data, training set and every dataset CSV) | AI recommendation (`train_ai.py`) |
|---|---|---|
| **A** | PDR ≥ 95 % and ETX ≤ 1.2 | also parent churn ≤ 1.5 |
| **B** | PDR ≥ 85 % (anything not A) | PDR ≥ 85 % |
| **C** | PDR below 85 % | below 85 % |

### Topology: hops, RPL rank, parent changes

| Metric | Value | Meaning |
|---|---|---|
| Hops | 1 | Direct to the border router |
| | 2 or more | Relayed through other nodes; usually slower (Field Analysis marks hops above 1.2 as multi-hop) |
| RPL rank | 128 | The border router (root); each hop adds roughly 256–300, more over poor links |
| | observed | 1 hop ≈ 128, 2 hops ≈ 410–415, 3 hops ≈ 585–600, 4 hops ≈ 900 |
| Parent changes | 0 to 1 | **Optimal** (zero churn) |
| | over 1 to 2.5 | **Good** (low parent flap) |
| | over 2.5 | **Unstable** (frequent reconnection) |

### TX power and other health values

| Metric | Range | Verdict |
|---|---|---|
| TX power | 18 dBm and above | High power: maximum reach, most energy, can add interference |
| | 12 to under 18 dBm | Balanced |
| | 10 to under 12 dBm | Economy: saves energy, fine when the signal is strong |
| | under 10 dBm | Very low: short range, may struggle at distance |
| RX availability | 97–100 % | Healthy |
| Node online | answers pings | Offline after 3 missed probes in a row |
| Stale connection | no packet for 10 s | Connection monitor |

## 5. Columns recorded for every reading

| Column | Unit | Meaning |
|---|---|---|
| `timestamp` | IST | Time the Pi logged the reading |
| `node_id`, `node_name` | – | IPv6 address; short name |
| `zone`, `distance_m`, `environment` | – / m / LOS or NLOS | Test point, distance to the border router, line of sight or not |
| `tx_power_dbm` | dBm | TX power the node reports |
| `rsl_dbm` | dBm | Received signal level (section 4) |
| `fade_margin_db` | dB | `rsl_dbm + 96`; present in the CSVs, **not used in this analysis** |
| `pdr_percent` | % | MAC TX success (section 4) |
| `etx` | – | Expected transmissions per packet to the parent (stack reports 1/128 units) |
| `rpl_rank` | – | RPL rank advertised by the node's parent |
| `hop_count` | hops | Hops from the border router (`wsbrd` routing tree) |
| `parent_changes` | count | RPL local + global repairs |
| `link_grade` | A/B/C | Section 4 |
| `latency_ms` | ms | ICMPv6 ping round-trip from the border router |
| `current_draw_ma`, `power_mw` | mA, mW | Estimated (section 2) |

## 6. Analysis settings

| Parameter | Value | Meaning |
|---|---|---|
| Place tolerance | 1.5 m | A distance within this of a measured place uses that place's measurement |
| Minimum rows | 3 | A (place, power) group needs at least 3 rows to count as measured |
| Interval window | 120 s | Window for rebuilding MAC success per interval within one power of one boot |
| Hold-out cap | 1500 rows | Per place × power in the leave-one-place-out fits |
| Diagnosis step | 20 → 10 dBm (else 14) | Power step compared at each test point |
| "Signal did not follow" | RSL drop under 0.3 dB per dB of power | Verdict "unclear" |
| "Margin left" | PDR drop under 3 points | Verdict "signal fell, delivery held (LOS-like)"; otherwise "at the limit (NLOS-like)" |
| No-join cases | T3 0 dBm, T4 5 dBm, T7 10 dBm | Node never rejoined at that power |
| Path-loss model | `PL = TX − RSL`; `PL = A + 10·n·log10(d)` | Log-distance fit per LOS / NLOS; `n` never below 0 |
| AI model | physics-guided field model; Random Forest fallback (100 trees, `random_state 42`, 80/20 split) | Field model is used when present |
| Model curves | gradient boosting, `max_iter 200`, `min_samples_leaf 5`, monotonic | PDR cannot fall and ETX cannot rise as signal improves; hops cannot rise with power |
| Retrain | every 50 new rows, at least 300 s apart | Automatic |
| Predictor range | 5 – 85 m | Distances measured when it was trained |
| Reported accuracy | RSL ±8.8 dB, delivery ±6.4 points | Leave-one-place-out (`CONTEXT_HANDOVER.md`) |

The model internally still uses the −96 dBm receiver sensitivity to link signal level to delivery; that is inside the model, not
part of the ranges above.

## 7. Collection and upload

| Parameter | Value | Meaning |
|---|---|---|
| Collector poll interval | 10 s | One polling cycle on the Pi |
| CSV logging gap | 10 s per node | Minimum spacing between logged rows |
| Slow CoAP resources | every 6th cycle | Regulation, app stats, sensor, info |
| Slow probing of a dead node | after 13 misses: every 60 s (30 s before that) | `node_tracker.py` |
| Frontend alive window | 20 s (90–150 s via ThingSpeak) | A node counts as alive if heard this recently |
| ThingSpeak link channel 3569978 | `rsl_in, rsl_out, rpl_rank, rtt, tx_power, etx, mac_tx_success_pct, node_id` | field1 … field8 |
| ThingSpeak health channel 3569979 | `temp, humidity, rx_availability, retry_count, tx_failed_count, neighbor_count, hops, uptime` | No node id, so it can only be paired with a link row by timestamp |
| ThingSpeak border-router channel 3569992 | `rtt, nodes_listed, nodes_online, tx_duration, duty_cycle, br_id` | field1 … field6 |
| Command channel 3570003 | field1 = node id, field2 = dBm | Laptop → Pi TX-power commands |
| Upload gaps | 20 s per channel, 5 s per node, 30 s border router | ThingSpeak free plan: one write per 15 s |
| Limits | 960 rows per bulk update, 50,000 spooled rows per channel | |
| Uploaded nodes | `THINGSPEAK_ONLY_NODE` = `…66da`, `…8063` | Edited on the Pi, **not active until the collector is restarted** |
| Scheduler (standalone C) | 20 s slot, weights 2:1 testing:normal, 120 s freshness, modes mixed / testing-only | Not integrated yet |
| Time zone | ThingSpeak is UTC, Pi CSV is IST | IST = UTC + 5 h 30 min |

## 8. LL1–LL4 against these ranges (power means)

| Point | TX (dBm) | RSL (dBm) | PDR % | ETX | Ping RTT (ms) | Grade |
|---|---|---|---|---|---|---|
| LL1 | 20 | -69.2 (Excellent) | 100.0 (Excellent) | 1.64 (Fair) | 374 (Slowish) | B |
| LL1 | 14 | -81.8 (Good) | 76.1 (Poor) | 1.07 (Excellent) | 574 (Slow) | C |
| LL1 | 10 | -79.8 (Good) | 96.4 (Excellent) | 1.19 (Excellent) | 685 (Slow) | A |
| LL1 | 5 | -88.5 (Marginal) | 97.6 (Excellent) | 1.08 (Excellent) | 586 (Slow) | A |
| LL1 | 0 | -92.9 (Marginal) | 100.0 (Excellent) | 1.00 (Excellent) | 957 (Slow) | A |
| LL2 | 20 | -76.1 (Good) | 98.3 (Excellent) | 1.29 (Fair) | 562 (Slow) | B |
| LL2 | 14 | -78.8 (Good) | 98.4 (Excellent) | 1.13 (Excellent) | 290 (Slowish) | A |
| LL2 | 10 | -81.3 (Good) | 95.5 (Excellent) | 1.29 (Fair) | 706 (Slow) | B |
| LL3 | 20 | -60.9 (Excellent) | 97.6 (Excellent) | 1.08 (Excellent) | 687 (Slow) | A |
| LL3 | 14 | -70.0 (Good) | 94.7 (Okay) | 1.08 (Excellent) | 427 (Slowish) | B |
| LL3 | 10 | -72.5 (Good) | 100.0 (Excellent) | 1.58 (Fair) | 629 (Slow) | B |
| LL3 | 5 | -78.9 (Good) | 86.6 (Okay) | 1.12 (Excellent) | 680 (Slow) | B |
| LL3 | 0 | -82.6 (Good) | 96.0 (Excellent) | 1.23 (Fair) | 658 (Slow) | B |
| LL4 | 20 | -82.4 (Good) | 98.8 (Excellent) | 1.00 (Excellent) | 923 (Slow) | A |
| LL4 | 14 | -88.5 (Marginal) | 87.5 (Okay) | 1.23 (Fair) | 520 (Slow) | B |
| LL4 | 10 | -91.4 (Marginal) | 96.0 (Excellent) | 1.51 (Fair) | 1023 (Slow) | B |
| LL4 | 5 | -95.9 (Weak) | 96.7 (Excellent) | 1.77 (Fair) | 877 (Slow) | B |
| LL4 | 0 | -98.9 (Weak) | 96.4 (Excellent) | 2.24 (Poor) | 1068 (Slow) | B |

At LL4 RSL becomes **Weak** at 5 and 0 dBm, yet PDR stays above 95 %; only ETX (2.24 at 0 dBm, **Poor**) shows the strain. Almost every
multi-hop RTT reads "Slow" on the 1-hop scale. LL1 14 dBm is the one **C** grade, caused by the cumulative PDR counter starting low
(67 %), not by the link.

## 9. Things to be aware of

1. **Two sets of distances:** the dataset folders use measured distances (T1 80.9 m); `build_training_dataset.py` uses older map distances (T1 83.1, T2 68.1, T3 52.0, T9 60.5, T4 36.5, T5 21.5, T6 20.1, T7 30.6, T8 46.2).
2. **RSL colour vs verdict:** −85 to −95 dBm is amber text but a red card on the dashboard.
3. **`api.py` `/api/tx-power-analytics` uses fixed formulas**, not measurements (path loss `38 + 34·log10(d)`); only the Field Analysis page uses the measured model.
4. **5 and 0 dBm are in the LL datasets** but have no current value and are not in the model's power list.
5. **`pdr_percent` is cumulative**; the training set rebuilds it per interval (`pdr_cumulative_percent` keeps the original).
6. **ThingSpeak health hop counts cannot be tied to a node**; the Pi's per-node hop count is used.
