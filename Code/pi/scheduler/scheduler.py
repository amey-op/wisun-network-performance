"""Standalone Wi-SUN uploader with a C queue scheduler and SQLite delivery state."""
import argparse
from contextlib import closing
from datetime import datetime, timezone
import fcntl
import ipaddress
import json
import math
import os
from pathlib import Path
import sqlite3
import sys
import time
from native_queue import DEFAULT_POLICY, NativePolicy
from urllib import error, parse, request

SLOT = 20
MAX_AGE = 120
CHANNELS = ("link", "health", "br")
DEFAULT_DB = Path(__file__).resolve().with_name("scheduler.sqlite3")
BASE = "https://api.thingspeak.com/update.json"


def address(value):
    return str(ipaddress.IPv6Address(value))


def utc(stamp):
    return datetime.fromtimestamp(stamp, timezone.utc).isoformat(timespec="seconds")


def device_id(node):
    # Same EUI-64 to MAC conversion as the existing Wi-SUN channel mapping.
    iid = ipaddress.IPv6Address(node).packed[-8:]
    return int.from_bytes(bytes([iid[0] ^ 2]) + iid[1:3] + iid[5:], "big")


def sample_parts(sample):
    node = address(sample["node"])
    stamp = sample["measured_at"]
    if type(stamp) is not int or stamp <= 0:
        raise ValueError("measured_at must be a positive integer Unix timestamp")
    parts = {name: sample[name] for name in CHANNELS if name in sample}
    if not parts or ("br" in parts and len(parts) != 1):
        raise ValueError("provide link and/or health, or a separate br record")
    for name, fields in parts.items():
        if not isinstance(fields, dict) or not fields:
            raise ValueError(f"{name} must contain at least one field")
        for key, value in fields.items():
            if key not in {f"field{i}" for i in range(1, 9)}:
                raise ValueError(f"unknown field in {name}: {key}")
            if type(value) not in (int, float) or not math.isfinite(value):
                raise ValueError(f"{name}.{key} must be a finite number")
    for name, key in (("link", "field8"), ("br", "field6")):
        if name in parts:
            expected = device_id(node)
            if parts[name].get(key, expected) != expected:
                raise ValueError(f"{name}.{key} conflicts with the node address")
            parts[name] = {**parts[name], key: expected}
    return node, stamp, parts


class Scheduler:
    def __init__(self, db, queue_policy):
        self.db = db
        self.queue_policy = queue_policy
        db.row_factory = sqlite3.Row
        db.executescript("""
            CREATE TABLE IF NOT EXISTS samples (
                node TEXT PRIMARY KEY, stamp INTEGER, parts TEXT, router INTEGER,
                fresh INTEGER DEFAULT 1, last_slot INTEGER DEFAULT -1
            );
            CREATE TABLE IF NOT EXISTS policy (
                id INTEGER PRIMARY KEY CHECK(id=1), test_node TEXT, expires REAL,
                last_node TEXT, next_slot REAL DEFAULT 0
            );
            INSERT OR IGNORE INTO policy(id) VALUES (1);
            CREATE TABLE IF NOT EXISTS outbox (
                id INTEGER PRIMARY KEY, channel TEXT, node TEXT, stamp INTEGER,
                wire_stamp INTEGER, fields TEXT
            );
            CREATE TABLE IF NOT EXISTS stamps (
                router INTEGER, wire_stamp INTEGER, PRIMARY KEY(router, wire_stamp)
            );
            CREATE TABLE IF NOT EXISTS limits (
                channel TEXT PRIMARY KEY, next_try REAL
            );
        """)

        self.db.executescript("""
            CREATE TABLE IF NOT EXISTS turns (id INTEGER PRIMARY KEY, phase INTEGER);
            INSERT OR IGNORE INTO turns VALUES (1,0);
            CREATE TABLE IF NOT EXISTS ready_queue (
                arrival INTEGER PRIMARY KEY AUTOINCREMENT, node TEXT UNIQUE
            );
            CREATE TRIGGER IF NOT EXISTS new_arrival AFTER INSERT ON samples
            WHEN NEW.fresh=1 BEGIN INSERT OR IGNORE INTO ready_queue(node) VALUES(NEW.node); END;
            CREATE TRIGGER IF NOT EXISTS became_ready AFTER UPDATE OF fresh ON samples
            WHEN OLD.fresh=0 AND NEW.fresh=1 BEGIN
                INSERT OR IGNORE INTO ready_queue(node) VALUES(NEW.node); END;
            CREATE TRIGGER IF NOT EXISTS left_queue AFTER UPDATE OF fresh ON samples
            WHEN NEW.fresh=0 BEGIN DELETE FROM ready_queue WHERE node=NEW.node; END;
            CREATE TRIGGER IF NOT EXISTS removed_sample AFTER DELETE ON samples
            BEGIN DELETE FROM ready_queue WHERE node=OLD.node; END;
            INSERT OR IGNORE INTO ready_queue(node)
                SELECT s.node FROM samples s WHERE fresh=1
                AND NOT EXISTS (SELECT 1 FROM ready_queue q WHERE q.node=s.node)
                ORDER BY last_slot,stamp,node;
        """)
        self._purge_ignored()

    def _purge_ignored(self):
        nodes = self.db.execute("SELECT node FROM samples UNION SELECT node FROM outbox").fetchall()
        with self.db:
            for row in nodes:
                if self.queue_policy.ignores(row["node"]):
                    self.db.execute("DELETE FROM samples WHERE node=?", (row["node"],))
                    self.db.execute("DELETE FROM outbox WHERE node=?", (row["node"],))

    def _refresh_policy(self):
        if self.queue_policy.refresh():
            self._purge_ignored()

    def record(self, sample):
        node, stamp, parts = sample_parts(sample)
        self._refresh_policy()
        if self.queue_policy.ignores(node):
            return
        with self.db:
            self.db.execute("""
                INSERT INTO samples(node, stamp, parts, router) VALUES (?,?,?,?)
                ON CONFLICT(node) DO UPDATE SET stamp=excluded.stamp, parts=excluded.parts,
                    router=excluded.router, fresh=1 WHERE excluded.stamp > samples.stamp
            """, (node, stamp, json.dumps(parts), int("br" in parts)))

    def test_mode(self, node, expires):
        with self.db:
            self.db.execute("UPDATE turns SET phase=0")
            self.db.execute("UPDATE policy SET test_node=?, expires=?, last_node=NULL",
                            (address(node) if node else None, expires))

    def policy(self, now):
        row = self.db.execute("SELECT * FROM policy").fetchone()
        active = row["test_node"] if row["expires"] and row["expires"] > now else None
        return active, row

    def _enqueue(self, sample, now):
        # Normally created_at is the measurement time. Resolve same-second collisions
        # across nodes identically for both channels; status always carries the exact time.
        wire = sample["stamp"]
        while not self.db.execute("INSERT OR IGNORE INTO stamps VALUES (?,?)",
                                  (sample["router"], wire)).rowcount:
            wire -= 1
        for channel, fields in json.loads(sample["parts"]).items():
            self.db.execute("""
                INSERT INTO outbox(channel,node,stamp,wire_stamp,fields) VALUES (?,?,?,?,?)
            """, (channel, sample["node"], sample["stamp"], wire, json.dumps(fields)))
        self.db.execute("UPDATE samples SET fresh=0,last_slot=? WHERE node=?", (now, sample["node"]))

    def stage(self, now, allowed=None):
        """Assign at most one node and one independent router sample per service slot."""
        self._refresh_policy()
        with self.db:
            claimed = self.db.execute("UPDATE policy SET next_slot=? WHERE next_slot<=?",
                                      (now + SLOT, now)).rowcount
            if not claimed:
                return None
            cutoff = now - MAX_AGE
            self.db.execute("DELETE FROM stamps WHERE wire_stamp < ?", (cutoff - MAX_AGE,))
            self.db.execute("DELETE FROM outbox WHERE stamp < ?", (cutoff,))
            active, _ = self.policy(now)
            # An expired sample forfeits its FIFO position, even if the node later rejoins.
            self.db.execute("UPDATE samples SET fresh=0 WHERE fresh=1 AND stamp<?", (cutoff,))
            query = """SELECT s.* FROM samples s JOIN ready_queue q ON q.node=s.node
                       WHERE s.fresh=1 AND s.stamp BETWEEN ? AND ? ORDER BY q.arrival"""
            rows = self.db.execute(query, (cutoff, now)).fetchall()
            nodes = []
            for row in rows:
                if self.queue_policy.ignores(row["node"]):
                    continue
                if row["router"]:
                    if not self.queue_policy.testing_only:
                        self._enqueue(row, now)
                elif allowed is None or row["node"] in allowed:
                    nodes.append(row)
            if not nodes:
                return None
            phase = self.db.execute("SELECT phase FROM turns WHERE id=1").fetchone()[0]
            chosen, phase = self.queue_policy.choose(nodes, active, phase)
            if chosen is None:
                return None
            self.db.execute("UPDATE turns SET phase=? WHERE id=1", (phase,))
            self._enqueue(chosen, now)
            self.db.execute("UPDATE policy SET last_node=?", (chosen["node"],))
            return chosen["node"]

    def deliver(self, channel, now, send, allowed=None):
        """Reserve a channel opportunity before I/O. Retry only unacknowledged halves."""
        self._refresh_policy()
        if channel == "br" and self.queue_policy.testing_only:
            return
        with self.db:
            limit = self.db.execute("SELECT next_try FROM limits WHERE channel=?", (channel,)).fetchone()
            if limit and limit[0] > now:
                return
            rows = self.db.execute("SELECT * FROM outbox WHERE channel=? AND stamp>=? ORDER BY id",
                                   (channel, now - MAX_AGE))
            temporary, _ = self.policy(now)
            row = next((r for r in rows if self.queue_policy.can_deliver(r["node"], temporary)
                        and (channel == "br" or allowed is None or r["node"] in allowed)), None)
            if row is None:
                return
            self.db.execute("INSERT OR REPLACE INTO limits VALUES (?,?)", (channel, now + SLOT))
        tag = "br" if channel == "br" else "node"
        payload = {**json.loads(row["fields"]), "created_at": utc(row["wire_stamp"]),
                   "status": f"{tag}={row['node']} measured_at={row['stamp']}"}
        accepted, retry = send(channel, payload)
        with self.db:
            if accepted:
                self.db.execute("DELETE FROM outbox WHERE id=?", (row["id"],))
            elif retry:
                self.db.execute("UPDATE limits SET next_try=max(next_try,?) WHERE channel=?",
                                (now + retry, channel))


def http_sender(keys, url=BASE):
    def send(channel, payload):
        body = parse.urlencode({**payload, "api_key": keys[channel]}).encode()
        try:
            with request.urlopen(request.Request(url, data=body), timeout=8) as response:
                reply = json.load(response)
            accepted = isinstance(reply, dict) and int(reply.get("entry_id") or 0) > 0
        except error.HTTPError as exc:
            with exc:
                if exc.code == 429:
                    header = exc.headers.get("Retry-After", "")
                    return False, max(60, int(header) if header.isdigit() else 60)
                print(f"{channel}: HTTP {exc.code}", file=sys.stderr)
                return False, 0
        except (OSError, ValueError, TypeError) as exc:
            print(f"{channel}: {type(exc).__name__}", file=sys.stderr)
            return False, 0
        return accepted, 0
    return send


def preview(channel, payload):
    print(json.dumps({"channel": channel, **payload}), flush=True)
    return True, 0


def demo(config):
    nodes = [address("fd12:3456::" + n) for n in ("66da", "4113", "8063", "6a4b", "695a")]
    for name in ("normal", "test"):
        with closing(NativePolicy(config)) as policy, closing(sqlite3.connect(":memory:")) as db:
            scheduler = Scheduler(db, policy)
            start = 1800000000
            if name == "test":
                scheduler.test_mode(nodes[0], start + 900)
            turns = []
            for i in range(16):
                now = start + i * SLOT
                for node in nodes:
                    scheduler.record({"node": node, "measured_at": now, "link": {"field4": 82}})
                chosen = scheduler.stage(now)
                turns.append(chosen.split(":")[-1] if chosen else "idle")
                scheduler.deliver("link", now, lambda channel, data: (True, 0))
            print(f"{name:6} (one slot every {SLOT}s): {' → '.join(turns)}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--queue-config", type=Path, default=DEFAULT_POLICY, help="C scheduler policy file")
    parser.add_argument("--db", type=Path, default=DEFAULT_DB, help="standalone SQLite database")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("demo", help="offline in-memory example")
    sub.add_parser("record", help="read complete measurement records as JSON lines on stdin")
    test = sub.add_parser("test", help="select a test node until its timer expires")
    test.add_argument("node", type=address)
    test.add_argument("--minutes", type=int, default=15)
    sub.add_parser("normal", help="end test priority")
    sub.add_parser("status", help="show the active policy and unsent channel writes")
    run = sub.add_parser("run", help="run one scheduler worker")
    run.add_argument("--nodes", type=lambda s: {address(n.strip()) for n in s.split(",")},
                     help="optional comma-separated IPv6 allowlist for node uploads")
    run.add_argument("--send", action="store_true", help="send to ThingSpeak; default previews to stdout")
    args = parser.parse_args()
    if args.command == "demo":
        demo(args.queue_config)
        return
    if args.command == "test" and args.minutes <= 0:
        parser.error("--minutes must be positive")
    send = preview
    if args.command == "run" and args.send:
        keys = {c: os.environ.get(f"THINGSPEAK_{c.upper()}_WRITE_KEY") for c in CHANNELS}
        missing = [c for c in CHANNELS if not keys[c]]
        if missing:
            parser.error("live mode needs write keys for " + ", ".join(missing))
        send = http_sender(keys)
    try:
        native = NativePolicy(args.queue_config)
    except (OSError, ValueError) as exc:
        parser.exit(1, f"Could not start the C scheduler: {exc}\nBuild it with make -C {DEFAULT_POLICY.parent} all.\n")
    with closing(native), closing(sqlite3.connect(args.db, timeout=10)) as db:
        scheduler = Scheduler(db, native)
        if args.command == "record":
            for number, line in enumerate(sys.stdin, 1):
                if line.strip():
                    try:
                        scheduler.record(json.loads(line))
                    except (ValueError, TypeError, KeyError) as exc:
                        parser.exit(1, f"invalid input at line {number}: {exc}\n")
        elif args.command == "test":
            scheduler.test_mode(args.node, time.time() + 60 * args.minutes)
        elif args.command == "normal":
            scheduler.test_mode(None, None)
        elif args.command == "status":
            active, row = scheduler.policy(time.time())
            print(f"Timed test node {active} until {utc(row['expires'])}" if active else "No timed test node")
            print("Upload mode:", "testing-only" if native.testing_only else "mixed")
            print(f"Queue weights and permanent rules: {native.path}")
            print("Pending channel writes:", dict(db.execute("SELECT channel,count(*) FROM outbox GROUP BY channel")))
        elif args.command == "run":
            with open(str(args.db.resolve()) + ".worker.lock", "a") as lock:
                try:
                    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                except BlockingIOError:
                    parser.exit(1, "a worker is already using this database\n")
                try:
                    while True:
                        scheduler.stage(time.time(), args.nodes)
                        for channel in CHANNELS:
                            scheduler.deliver(channel, time.time(), send, args.nodes)
                        time.sleep(1)
                except KeyboardInterrupt:
                    pass


if __name__ == "__main__":
    main()
