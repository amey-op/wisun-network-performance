# Wi-SUN static deployment: ThingSpeak data, 20–29 Nov 2026

The full export of the three ThingSpeak channels plus the TX-power command log. Times are IST.
Border router: Raspberry Pi (`fd12:3456::eae:5fff:fe52:6754`), network "Wi-SUN Network", IN, channel plan 40, PHY mode 3.

## Folders

| Folder / file | Contents |
|---|---|
| `raw_thingspeak/static_linkquality.csv` | Link channel exactly as exported (28,391 rows): rsl_in, rsl_out, rpl_rank, rtt_ms, tx_power_dbm, etx, mac_tx_success_pct, node_id |
| `raw_thingspeak/static_nodehealth.csv` | Health channel as exported (28,219 rows): temp, humidity, availability, retries, tx failures, neighbours, hops, uptime |
| `raw_thingspeak/static_borderrouter.csv` | Border-router channel as exported (21,083 rows): rtt, nodes listed / online, tx airtime, duty-cycle level |
| `raw_thingspeak/wisun_commands.csv` | The 11 TX-power commands sent from the dashboard (all on 20 Nov, 00:24–01:15) |
| `per_node/node_<id>.csv` | One file per node, link and health joined, readable column names, IST time |
| `per_node/border_router.csv` | Border-router channel with readable column names |

In `per_node`, `online = no` marks a row where the node did not answer the probe (an "offline" marker).

## Nodes at a glance

| | `…6a4b` | `…4113` | `…86d0` |
|---|---|---|---|
| Rows (answered / no answer) | 18,070 (17,936 / 134) | 5,137 (5,107 / 30) | 5,184 (3,933 / **1,251**) |
| First → last seen | 20 Nov 15:37 → 29 Nov 09:43 | 20 Nov 00:52 → 29 Nov 09:40 | 20 Nov 00:52 → 29 Nov 09:43 |
| Hops | 1 throughout | 1 (2 only on 20 Nov until 03:12) | 1 until 26 Nov, **2 (via `…6a4b`) from 26 Nov** |
| TX power setting (reported) | 0 dBm (20 dBm on 20 Nov 15:37–21 Nov 00:09) | 20 dBm | 20 dBm |
| RSL in, median (range) | −58 dBm (−81 … −56) | −54 dBm (−90 … −50) | −72 dBm (−84 … −52) |
| RSL out, median (range) | −53 dBm (−82 … −40) | −60 dBm (−86 … −56) | **−89 dBm** (−93 … −68) |
| RPL rank, median | 128 | 128 | 278 (one row at 65535 = no route) |
| Ping RTT, median | 184 ms | 221 ms | 748 ms |
| ETX, median | 1.2 | 1.4 | 1.6 (up to 8) |
| MAC TX success, mean | 99.9 % | 99.9 % | **63 %** |
| RX availability, mean | 82 % | 86 % | 85 % |
| Reboots seen (uptime reset) | 15 | 3 | 1 |
| Temperature / humidity | — | yes (5,307 rows, from 22 Nov 14:12) | — |

## What the data shows

1. **`…6a4b` and `…4113` have strong, steady links:** 1 hop, RSL around −54 to −60 dBm, about 100 % MAC success and ETX close to 1.
2. **`…86d0` has the weakest link of the three.**
   - It hears its parent at only about −89 dBm (RSL out).
   - 37 % of its transmissions fail at the MAC layer.
   - A quarter of the probes got no answer.
   - From 26 Nov it routes through `…6a4b` (2 hops) instead of reaching the border router directly.
3. **Long silence before 22 Nov 13:11.** There is no data from `…86d0` and `…4113` from 20 Nov 03:12, and none from `…6a4b` from 21 Nov 02:03, until 22 Nov 13:11. The border router kept running and reporting the whole time, but heard no node. Its radio had stopped receiving; a restart on 22 Nov at 13:08 fixed it. On 20–21 Nov most border-router rows show 0 nodes online.
4. **From 23 Nov on, 2 to 3 nodes are online almost all the time.** From 27 Nov it's 3 of 3 nearly always.
5. **Other gaps for `…86d0`:** 22 Nov 15:44 – 23 Nov 03:28 (11.7 h) and 24 Nov 09:17 – 15:39 (6.4 h), plus several of 1–5 h (see `per_node/node_86d0.csv`).
6. **Sensor (`…4113` only):** 18.5–51.7 °C and 22–110 % RH. Humidity above 100 % is impossible, so some readings are sensor errors; filter them before using.
7. **Border-router duty-cycle level was 0 throughout,** so transmission was never restricted.
