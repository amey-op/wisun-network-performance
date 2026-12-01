# Wi-SUN upload scheduler

The scheduler is written in C11. It maintains two linked FIFO queues of nodes with fresh measurements. Each 20-second opportunity goes to one queue according to configurable weighted round robin. The C executable runs a timestamped event stream offline. The optional Python worker uses the same compiled C selector and supplies SQLite persistence, channel retries, and HTTP transport.

## C demo and policy

```bash
make -C c all demo
make -C c test
```

The supplied policy starts in mixed mode. Every new node enters the normal FIFO automatically. In mixed mode, weights of 2 and 1 give testing two turns and normal one turn when both queues have fresh readings. Each group shares its turns in FIFO order. An empty group lends its turn to the other group. With the supplied settings, the demo serves **66da, 66da, 4113, 66da, 66da, 8063**.

### Change membership and upload mode

From the standalone folder, these commands give `66da` priority and then dedicate all upload slots to testing.

```bash
c/queue-scheduler c/nodes.conf assign testing fd12:3456::eae:5fff:fe52:66da
c/queue-scheduler c/nodes.conf mode testing-only
```

Use `assign testing`, `assign normal`, or `assign ignore` with one or more full IPv6 addresses. Each assignment replaces the previous role for that address and persists across restarts. Ignoring a node drops its queued measurements and retries when the scheduler reads the rule. After assigning that node back to normal or testing, it can submit fresh data. Explicit assignments take precedence over a temporary test designation.

In testing-only mode, fresh test nodes rotate every 20 seconds. A slot stays idle if none has a fresh reading. Normal readings can still arrive locally. Normal uploads and the border router's own BR channel, including their pending retries, pause. Returning to mixed mode makes still-fresh data eligible again. The freshness window is 120 seconds.

```bash
c/queue-scheduler c/nodes.conf mode mixed
```

Switching modes preserves node assignments. To also return `66da` to ordinary service, run `c/queue-scheduler c/nodes.conf assign normal fd12:3456::eae:5fff:fe52:66da`. To inspect the mode, weights and assignments, run `cat c/nodes.conf`. To adjust the split, edit the `weights` line. For example, `weights 3 1` reserves three out of four mixed-mode turns for testing while both queues have data.

The demo driver reads `sample SECONDS IPV6 PAYLOAD` and `slot SECONDS` events in chronological order. It writes tab-separated slot time, queue, node, measurement time, and payload. Use `c/queue-scheduler c/nodes.conf [TEST_NODE] < c/demo.events` with an optional test node in addition to configured members. A newer sample replaces a queued node’s payload in place. A node served once must produce a fresh sample before joining the tail again.

The C event driver reloads assignments on the next input event. The worker checks for changes when it records, stages, or delivers data, including just before selecting a pending retry. An upload already in flight may finish under the previous policy.

## Try it locally

After building with `make -C c all`, run:

```bash
python3 scheduler.py demo
python3 -m unittest -v
```

The demo shows 16 slots with five synthetic nodes supplying a fresh reading every slot. Normal mode rotates equally. In test mode, the selected node receives two slots per three under the default weights; the other four share the general slots.

To compare the two policies against a **read-only** Pi CSV or a copy, run:

```bash
python3 replay.py "/path/to/real_telemetry.csv" \
  --start 2026-11-29T19:00:00 --minutes 20 \
  --test-node fd12:3456::eae:5fff:fe52:66da \
  --nodes fd12:3456::eae:5fff:fe52:66da,fd12:3456::8aba:74ff:fefb:4113,fd12:3456::8aba:74ff:fefe:8063,fd12:3456::eae:5fff:fe52:6a4b,fd12:3456::eae:5fff:fe52:695a
```

The replay treats timestamped rows with a ping RTT as available LINK samples. It assumes successful uploads, uses IST for timestamps without offsets, and reports the number and longest spacing of simulated writes in the selected window. Radio polling time and cloud network delay are outside this simulation.

## Scheduling rules

- Every 20 seconds, select the head of the due FIFO. During a timed test the selected node joins the testing group. In mixed mode either group can use the other’s slot when it has no fresh data. An optional node allowlist restricts participation.
- Use each node's newest unsent sample, up to 120 seconds old. The full experiment history belongs in the collector's existing CSV. Superseded unstaged samples and expired pending writes are omitted from the live feed.
- Stage LINK and HEALTH from the same input record in one SQLite transaction. Both carry the node and the original Unix measurement time in `status`. They normally share the measurement time as ThingSpeak's `created_at`. If two selected nodes have the same second, the second pair gets the nearest available earlier second; its exact measurement time is still in `status`.
- In mixed mode BR has an independent queue. Each channel gets at most one write attempt per 20 seconds. A confirmed write is removed from that channel's queue. Failed writes retry while fresh, and HTTP 429 pauses the affected channel for at least 60 seconds. The other channels can continue.
- Pending writes, successful local acknowledgements, test expiry, the last selected node, and rate-limit deadlines survive worker restarts. A lost HTTP response after a remote acceptance can leave the delivery outcome uncertain. Live timings depend on available samples and successful writes.
- With five continuously reporting nodes, the normal target is one slot per node every 100 seconds. At 2:1 with a single test node, its gaps alternate between 20 and 40 seconds, and each of four general nodes gets a slot every 240 seconds. Set the weights to 1:1 for the earlier 40-second / 160-second plan.

## Worker input and controls

`record` reads newline-delimited JSON on stdin and commits each measurement as it arrives. Supply one complete record per node and measurement time. Include its IPv6 address, integer Unix `measured_at`, and numeric ThingSpeak fields under `link` and/or `health`. Use a separate record for `br`. The worker fills LINK field8 and BR field6 from the address. A repeated or older timestamp for the same node is ignored.

For a local preview with a temporary database:

```bash
db="$(mktemp -d)/preview.sqlite3"
python3 scheduler.py --db "$db" test fd12:3456::eae:5fff:fe52:66da --minutes 15
echo "{\"node\":\"fd12:3456::eae:5fff:fe52:66da\",\"measured_at\":$(date +%s),\"link\":{\"field5\":10},\"health\":{\"field7\":1}}" | python3 scheduler.py --db "$db" record
python3 scheduler.py --db "$db" status
python3 scheduler.py --db "$db" run
```

The foreground worker prints JSON and treats printed records as delivered in that preview database. Ctrl+C stops the worker. Use `python3 scheduler.py --db "$db" normal` to end the timed designation early, or let the timer expire. The global upload mode is controlled separately by `c/queue-scheduler c/nodes.conf mode` with either `mixed` or `testing-only`. Passing the same `--db` to each command shares state. Only one worker can service a database at a time.

Future integration would feed complete measurements into `record` or `Scheduler.record()` from the collector. Live HTTP transport requires an explicit `run --send` and the three `THINGSPEAK_{LINK,HEALTH,BR}_WRITE_KEY` environment variables. The program never reads an existing project's env files. Use a separate database for live transport, and have only one uploader writing a given set of channels. This standalone implementation has no automatic connection to the dashboard, Pi, or existing collector.
