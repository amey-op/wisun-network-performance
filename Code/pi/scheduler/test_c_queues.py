import select
import sqlite3
import subprocess
import tempfile
import unittest
from contextlib import closing
from pathlib import Path

from native_queue import HERE, NativePolicy
from scheduler import Scheduler


class NativeQueueTests(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.rules = Path(d.name) / "rules.conf"
        self.rules.write_text("weights 2 1\ntest fd12::1\ntest fd12::2\nignore fd12::9\n")

    def run_events(self, text):
        return subprocess.run([str(HERE/"queue-scheduler"), str(self.rules)], input=text,
                              text=True, capture_output=True)

    def test_two_testing_nodes_fifo_with_weights(self):
        events = []
        for t in range(0, 120, 20):
            for n in [1, 2, 3, 4, 9]:
                events.append(f"sample {t} fd12::{n} reading")
            events.append(f"slot {t}")
        r = self.run_events("\n".join(events))
        self.assertEqual(r.returncode, 0)
        self.assertEqual([line.split("\t")[2] for line in r.stdout.splitlines()],
                         [f"fd12::{i}" for i in [1, 2, 3, 1, 2, 4]])

    def test_updated_reading_retains_fifo_place_and_empty_queue_lends(self):
        events = """sample 0 fd12::3 old
sample 1 fd12::4 waiting
sample 2 fd12::3 latest
slot 3
slot 4
slot 23
sample 24 fd12::9 ignored
slot 44
"""
        r = self.run_events(events)
        self.assertEqual(r.returncode, 0)
        self.assertEqual(r.stdout.splitlines(), ["3\tgeneral\tfd12::3\t2\tlatest",
                                                 "23\tgeneral\tfd12::4\t1\twaiting"])

    def test_ignore_wins_over_permanent_and_timed_priority(self):
        self.rules.write_text("ignore fd12:0:0:0:0:0:0:9\ntest fd12::9\nweights 3 1\n")
        with closing(NativePolicy(self.rules)) as p, closing(sqlite3.connect(":memory:")) as db:
            s = Scheduler(db, p)
            s.test_mode("fd12::9", 500)
            s.record({"node": "fd12::9", "measured_at": 100, "link": {"field1": 1}})
            self.assertIsNone(s.stage(100))
            self.assertEqual(db.execute("select count(*) from samples").fetchone()[0], 0)
            self.assertEqual(db.execute("select count(*) from outbox").fetchone()[0], 0)

    def test_new_ignore_purges_pending_and_survives_reopen(self):
        path = self.rules.with_suffix(".db")
        with closing(NativePolicy(self.rules)) as p, closing(sqlite3.connect(path)) as db:
            s = Scheduler(db, p)
            sample = {"node": "fd12::3", "measured_at": 100, "link": {"field1": 1}}
            s.record(sample)
            s.stage(100)
            s.deliver("link", 100, lambda *_: (False, 0))
            self.rules.write_text("weights 2 1\nignore fd12::3\n")
            s.deliver("link", 120, lambda *_: self.fail("ignored pending retry sent"))
            self.assertEqual(db.execute("select count(*) from outbox").fetchone()[0], 0)
        with closing(NativePolicy(self.rules)) as p, closing(sqlite3.connect(path)) as db:
            s = Scheduler(db, p)
            s.record({**sample, "measured_at": 130})
            self.assertIsNone(s.stage(140))

    def test_non_default_weights_and_stale_test_reading(self):
        self.rules.write_text("weights 3 2\ntest fd12::1\n")
        events = []
        for t in range(0, 100, 20):
            for n in (1, 2):
                events.append(f"sample {t} fd12::{n} reading")
            events.append(f"slot {t}")
        events.extend(["sample 101 fd12::1 stale", "sample 230 fd12::2 fresh", "slot 230"])
        r = self.run_events("\n".join(events))
        self.assertEqual(r.returncode, 0)
        self.assertEqual([s.split("\t")[1] for s in r.stdout.splitlines()],
                         ["test", "test", "test", "general", "general", "general"])

    def test_bad_config_fails_closed(self):
        self.rules.write_text("weights 0 2\nignore fd12::9\n")
        r = self.run_events("slot 20\n")
        self.assertNotEqual(r.returncode, 0)
        self.assertEqual(r.stdout, "")
        self.assertIn("invalid queue rule", r.stderr)

    def edit(self, *args):
        return subprocess.run([HERE / "queue-scheduler", self.rules, *args],
                              check=True, text=True, capture_output=True)

    def test_assignments_and_mode_persist(self):
        self.rules.write_text("weights 2 1\n")
        with closing(NativePolicy(self.rules)) as p:
            self.assertFalse(p.testing_only)
            self.assertEqual(p.role("fd12::7"), 0)
            self.edit("assign", "testing", "fd12::7", "fd12::8")
            self.edit("mode", "testing-only")
            p.refresh()
            self.assertTrue(p.testing_only)
            self.assertTrue(p.can_deliver("fd12::7", None))
            self.assertFalse(p.can_deliver("fd12::9", None))
            self.edit("assign", "ignore", "fd12:0:0:0:0:0:0:7")
            p.refresh()
            self.assertFalse(p.can_deliver("fd12::7", "fd12::7"))
            self.edit("assign", "normal", "fd12::7")
            p.refresh()
            self.assertFalse(p.ignores("fd12::7"))
            self.assertFalse(p.can_deliver("fd12::7", "fd12::7"))
            self.assertTrue(p.can_deliver("fd12::8", None))
        with closing(NativePolicy(self.rules)) as p:
            self.assertTrue(p.testing_only)
            self.edit("mode", "mixed")
            p.refresh()
            self.assertTrue(p.can_deliver("fd12::7", None))

    def test_invalid_batch_leaves_current_roles_intact(self):
        original = self.rules.read_bytes()
        with self.assertRaises(subprocess.CalledProcessError):
            self.edit("assign", "testing", "fd12::3", "invalid")
        self.assertEqual(original, self.rules.read_bytes())

    def test_testing_only_idles_when_tests_are_stale_or_absent(self):
        self.edit("mode", "testing-only")
        result = self.run_events("""sample 0 fd12::3 normal
slot 0
sample 1 fd12::1 first
sample 1 fd12::2 second
slot 20
slot 40
sample 41 fd12::1 stale
sample 180 fd12::3 fresh-normal
slot 180
""")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout.splitlines(), ["20\ttest\tfd12::1\t1\tfirst",
                                                     "40\ttest\tfd12::2\t1\tsecond"])

    def test_running_native_fifos_follow_policy_changes(self):
        with subprocess.Popen([HERE / "queue-scheduler", self.rules], stdin=subprocess.PIPE,
                              stdout=subprocess.PIPE, text=True) as proc:
            try:
                def dispatch(events):
                    proc.stdin.write(events)
                    proc.stdin.flush()
                    self.assertTrue(select.select([proc.stdout], [], [], 3)[0], "missing dispatch")
                    return proc.stdout.readline().rstrip()
                self.assertEqual(dispatch("sample 1 fd12::3 pending\nsample 1 fd12::1 test\nslot 1\n"),
                                 "1\ttest\tfd12::1\t1\ttest")
                self.edit("mode", "testing-only")
                self.edit("assign", "testing", "fd12::3")
                self.assertEqual(dispatch("sample 2 fd12::5 held\nslot 21\n"),
                                 "21\ttest\tfd12::3\t1\tpending")
                self.edit("assign", "ignore", "fd12::5")
                self.assertEqual(dispatch("sample 22 fd12::6 held\nsample 22 fd12::2 marker\nslot 41\n"),
                                 "41\ttest\tfd12::2\t22\tmarker")
                self.edit("mode", "mixed")
                self.assertEqual(dispatch("slot 61\n"), "61\tgeneral\tfd12::6\t22\theld")
            finally:
                proc.stdin.close()
            self.assertEqual(proc.wait(timeout=3), 0)

    def test_worker_blocks_staged_normal_retries_and_router_in_testing_only(self):
        with closing(NativePolicy(self.rules)) as p, closing(sqlite3.connect(":memory:")) as db:
            s = Scheduler(db, p)
            normal = {"node": "fd12::3", "measured_at": 100,
                      "link": {"field1": 1}, "health": {"field1": 2}}
            router = {"node": "fd12::4", "measured_at": 100, "br": {"field1": 3}}
            s.record(normal)
            s.record(router)
            self.assertEqual(s.stage(100), "fd12::3")
            for channel in ("link", "health", "br"):
                s.deliver(channel, 100, lambda *_: (False, 0))
            self.edit("mode", "testing-only")
            self.edit("assign", "testing", router["node"])
            s.record({**router, "measured_at": 120})
            self.assertIsNone(s.stage(120))
            self.assertEqual(db.execute("SELECT count(*) FROM outbox").fetchone()[0], 3)
            for channel in ("link", "health", "br"):
                s.deliver(channel, 120, lambda *_: self.fail("blocked retry sent"))
            s.record({**normal, "node": "fd12::2", "measured_at": 140})
            self.assertEqual(s.stage(140), "fd12::2")
            sent = []
            def send(channel, payload):
                sent.append((channel, payload["status"].split()[0]))
                return True, 0
            for channel in ("link", "health", "br"):
                s.deliver(channel, 140, send)
            self.assertEqual(sent, [("link", "node=fd12::2"), ("health", "node=fd12::2")])
            self.edit("mode", "mixed")
            for channel in ("link", "health", "br"):
                s.deliver(channel, 160, send)
            self.assertEqual(sent[2:], [("link", "node=fd12::3"), ("health", "node=fd12::3"),
                                       ("br", "br=fd12::4")])
