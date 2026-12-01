"""Compare the two policies against timestamped Pi telemetry, entirely offline."""
import argparse
from collections import defaultdict
import csv
from contextlib import closing
from datetime import datetime
from pathlib import Path
import sqlite3
from zoneinfo import ZoneInfo

from native_queue import DEFAULT_POLICY, NativePolicy
from scheduler import MAX_AGE, SLOT, Scheduler, address

IST = ZoneInfo("Asia/Kolkata")


def stamp(value):
    date = datetime.fromisoformat(value)
    if date.tzinfo is None:
        date = date.replace(tzinfo=IST)
    return int(date.timestamp())


def load_window(path, start, end, allowed):
    samples = []
    with path.open(newline="") as source:
        for row in csv.DictReader(source):
            at = stamp(row["timestamp"])
            if not start - MAX_AGE <= at < end:
                continue
            node = address(row["node_id"])
            if (allowed is not None and node not in allowed) or not row["latency_ms"]:
                continue
            samples.append({"node": node, "measured_at": at, "link": {"field4": float(row["latency_ms"])}})
    return sorted(samples, key=lambda s: s["measured_at"])


def compare(samples, start, end, test_node, config=DEFAULT_POLICY):
    for policy in ("normal", "test"):
        deliveries = defaultdict(list)
        with closing(NativePolicy(config)) as native, closing(sqlite3.connect(":memory:")) as db:
            scheduler = Scheduler(db, native)
            if policy == "test":
                scheduler.test_mode(test_node, end)
            index = 0
            for now in range(start, end, SLOT):
                while index < len(samples) and samples[index]["measured_at"] <= now:
                    scheduler.record(samples[index])
                    index += 1

                def accept(channel, payload):
                    node = payload["status"].split()[0].removeprefix("node=")
                    deliveries[node].append(now)
                    return True, 0

                scheduler.stage(now)
                scheduler.deliver("link", now, accept)
        print(f"{policy} — simulated successful LINK uploads")
        for node in sorted({s["node"] for s in samples}):
            slots = deliveries[node]
            gaps = [b - a for a, b in zip(slots, slots[1:])]
            longest = f"{max(gaps)} s" if gaps else "n/a"
            print(f"  {node:<34} {len(slots):>3} uploads   longest gap: {longest}")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("csv", type=Path, help="Pi real_telemetry.csv or a copy")
    p.add_argument("--queue-config", type=Path, default=DEFAULT_POLICY)
    p.add_argument("--start", required=True, type=stamp, help="ISO timestamp, defaults to IST")
    p.add_argument("--minutes", type=int, default=20)
    p.add_argument("--test-node", type=address, required=True)
    p.add_argument("--nodes", type=lambda s: {address(n.strip()) for n in s.split(",")})
    args = p.parse_args()
    if args.minutes <= 0:
        p.error("--minutes must be positive")
    stop = args.start + args.minutes * 60
    records = load_window(args.csv, args.start, stop, args.nodes)
    if not records:
        p.error("no matching readings with RTT in the selected window or freshness lookback")
    compare(records, args.start, stop, args.test_node, args.queue_config)
