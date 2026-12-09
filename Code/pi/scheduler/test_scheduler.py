import json
from contextlib import closing, redirect_stdout
from http.server import BaseHTTPRequestHandler, HTTPServer
import io
import sqlite3
import tempfile
import threading
import unittest
from pathlib import Path
from urllib.parse import parse_qs

from native_queue import NativePolicy
from scheduler import MAX_AGE, SLOT, Scheduler, http_sender
from replay import compare, load_window, stamp

NODES = ["fd12:3456::" + n for n in ("66da", "4113", "8063", "6a4b", "695a")]
NOW = 1800000000


class ScheduleTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.config = Path(temp.name) / "nodes.conf"
        self.config.write_text("weights 1 1\n")
        self.native = NativePolicy(self.config)
        self.addCleanup(self.native.close)
        self.s = Scheduler(self.db, self.native)

    def record(self, node, at):
        self.s.record({"node": node, "measured_at": at, "link": {"field4": 100}, "health": {"field7": 1}})

    def turns(self, count, start=NOW, allowed=None):
        turns = []
        for i in range(count):
            t = start + SLOT * i
            for node in NODES:
                self.record(node, t)
            turns.append(self.s.stage(t, allowed))
        return turns

    def test_equal_and_weighted(self):
        turns = self.turns(10)
        self.assertEqual(set(turns[:5]), set(NODES))
        self.assertEqual(turns[:5], turns[5:])
        self.s.test_mode(NODES[0], NOW + 1000)
        turns = self.turns(16, NOW + 200)
        self.assertEqual(turns[::2], [NODES[0]] * 8)
        self.assertEqual(set(turns[1:8:2]), set(NODES[1:]))
        self.assertEqual(turns[1:8:2], turns[9::2])

    def test_expiry_and_allowlist(self):
        self.s.test_mode(NODES[0], NOW + SLOT * 8)
        self.turns(8, allowed=set(NODES[:3]))
        turns = self.turns(6, NOW + SLOT * 8, set(NODES[:3]))
        self.assertEqual(set(turns[:3]), set(NODES[:3]))
        self.assertEqual(turns[:3], turns[3:])
        self.assertEqual(self.turns(2, NOW + SLOT * 14, {NODES[2]}), [NODES[2]] * 2)

    def test_missing_test_sample_and_stale_rows(self):
        self.s.test_mode(NODES[0], NOW + 600)
        self.record(NODES[0], NOW - MAX_AGE - 1)
        self.record(NODES[1], NOW)
        self.assertEqual(self.s.stage(NOW), NODES[1])
        self.assertIsNone(self.s.stage(NOW + SLOT))
        self.record(NODES[0], NOW + SLOT * 2)
        self.assertEqual(self.s.stage(NOW + SLOT * 2), NODES[0])
        self.assertIsNone(self.s.stage(NOW + SLOT * 2 + 1))

    def test_newest_sample_and_offline_link_only(self):
        self.record(NODES[0], NOW - 2)
        self.s.record({"node": NODES[0], "measured_at": NOW, "link": {"field5": 0}})
        self.record(NODES[0], NOW - 1)
        self.s.stage(NOW)
        rows = self.db.execute("SELECT * FROM outbox").fetchall()
        self.assertEqual([(r["channel"], r["stamp"]) for r in rows], [("link", NOW)])
        self.assertEqual(json.loads(rows[0]["fields"])["field5"], 0)

    def test_same_second_pair_identity_and_router(self):
        for n in NODES[:2]:
            self.record(n, NOW)
        self.s.record({"node": "fd12::6754", "measured_at": NOW, "br": {"field2": 2}})
        self.s.stage(NOW)
        self.s.stage(NOW + SLOT)
        rows = self.db.execute("SELECT * FROM outbox ORDER BY id").fetchall()
        self.assertEqual(sum(r["channel"] == "br" for r in rows), 1)
        link = {r["node"]: r["wire_stamp"] for r in rows if r["channel"] == "link"}
        health = {r["node"]: r["wire_stamp"] for r in rows if r["channel"] == "health"}
        self.assertEqual(link, health)
        self.assertEqual(len(set(link.values())), 2)
        self.assertEqual({r["stamp"] for r in rows}, {NOW})

    def test_http_retry_and_resume(self):
        posts = []
        class Handler(BaseHTTPRequestHandler):
            def do_POST(self):
                form = parse_qs(self.rfile.read(int(self.headers["Content-Length"])).decode())
                posts.append(form)
                if len(posts) == 2:
                    self.send_response(429)
                    self.send_header("Retry-After", "75")
                    self.end_headers()
                    return
                self.send_response(200)
                self.end_headers()
                self.wfile.write(b'{"entry_id": 42}')

            def log_message(self, *_):
                pass

        with HTTPServer(("127.0.0.1", 0), Handler) as server, tempfile.TemporaryDirectory() as folder:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                send = http_sender({"link": "dummy1", "health": "dummy2", "br": "dummy3"},
                                   f"http://127.0.0.1:{server.server_port}/update.json")
                path = Path(folder) / "test.sqlite"
                with closing(sqlite3.connect(path)) as db:
                    a = Scheduler(db, self.native)
                    a.record({"node": NODES[0], "measured_at": NOW, "link": {"field5": 10}, "health": {"field7": 1}})
                    a.stage(NOW)
                    a.deliver("link", NOW, send)
                    a.deliver("health", NOW, send)
                with closing(sqlite3.connect(path)) as db:
                    a = Scheduler(db, self.native)
                    a.record({"node": "fd12::6754", "measured_at": NOW + 20, "br": {"field2": 5}})
                    a.stage(NOW + 20)
                    a.deliver("br", NOW + 20, send)
                    a.deliver("health", NOW + 74, send)
                    a.deliver("link", NOW + 75, send)
                    self.assertEqual(len(posts), 3)
                    a.deliver("health", NOW + 75, send)
                    self.assertEqual(posts[1], posts[3])
                    self.assertEqual(posts[0]["created_at"], posts[3]["created_at"])
                    self.assertEqual(db.execute("SELECT count(*) FROM outbox").fetchone()[0], 0)
            finally:
                server.shutdown()
                thread.join()

    def test_replay(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "telemetry.csv"
            path.write_text("timestamp,node_id,latency_ms\n2026-11-29T19:00:00," + NODES[0] + ",10\n")
            start = stamp("2026-11-29T19:00:00")
            data = load_window(path, start, start + 60, None)
            with redirect_stdout(io.StringIO()) as output:
                compare(data, start, start + 60, NODES[0], config=self.config)
            self.assertEqual(output.getvalue().count("1 uploads"), 2)


if __name__ == "__main__":
    unittest.main()
