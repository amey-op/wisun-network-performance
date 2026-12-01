# Static deployment: 14 dBm on `…4113` and `…8063` (29 Nov 18:57 → 30 Nov 14:32)

The ThingSpeak export taken on 30 Nov at 14:34, before the channels were cleared. All files are exactly as downloaded.

| File | Contents |
|---|---|
| `raw_thingspeak/14dbm_static_linkquality.csv` | Link channel, 2,922 rows, all nodes |
| `raw_thingspeak/14dbm_static_nodehealth.csv` | Health channel |
| `raw_thingspeak/14dbm_static_borderrouter.csv` | Border-router channel, 1,614 rows |
| `raw_thingspeak/14dbm_static_commands.csv` | TX-power commands: `…66da` (29 Nov), `…4113` to 14 dBm at 23:07, `…8063` to 14 dBm at 23:15 |

| Node | TX | Rows | Period (IST) | RSL in | RSL out | ETX | MAC success | Hops |
|---|---|---|---|---|---|---|---|---|
| `…4113` | 20 dBm | 11 | 29 Nov 19:13 – 23:05 | −52 | −59 | 1.4 | 99.8 % | 1 |
| `…4113` | 14 dBm | 367 | 29 Nov 23:10 → 30 Nov 14:32 | −52 | −59 | 1.4 | 99.7 % | 1 |
| `…8063` | 20 dBm | 24 | 29 Nov 19:01 – 23:13 | −54 | −48 | 1.1 | 99.9 % | 1 (7 rows at 2) |
| `…8063` | 14 dBm | 309 | 29 Nov 23:16 → 30 Nov 14:32 | −35 | −48 | 1.1 | 99.7 % | 1 |

Other nodes in this export: `…6a4b` and `…695a` at 20 dBm (stable), `…66da` (T9 testing on 29 Nov), and `…8870`
(the other team's test node; ignore).
