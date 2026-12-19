"""Reproduce with .venv/Scripts/python -B -m unittest dashboard.test_report_queue."""

import sqlite3
import tempfile
import threading
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

from dashboard import report_queue as rq


class ReportQueueTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name)
        self.started = threading.Event()
        self.gate = threading.Event()
        self.calls = []
        self.queue = rq.ReportQueue(self.path, self.build)
        self.addCleanup(lambda: self.queue.close())
        self.addCleanup(self.gate.set)

    def build(self, query):
        self.calls.append(query)
        self.started.set()
        self.gate.wait(timeout=10)
        if query == "empty":
            return b""
        if query == "invalid":
            raise ValueError("دامنهٔ انتخاب را گسترش دهید.")
        if query == "private":
            raise ValueError("private/DB_PATH")
        if query == "crash":
            raise RuntimeError("private/DB_PATH")
        return query.encode()

    def completed(self, owner):
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline:
            rows = self.queue.list_jobs(owner)
            if rows and all(j["status"] in ("failed", "ready") for j in rows):
                return rows
            time.sleep(0.01)
        self.fail("Queue did not drain")

    def test_fifo_round_robin_and_nonblocking(self):
        q = self.queue
        job = q.submit("A", "A1")
        self.assertTrue(self.started.wait(timeout=3))
        self.assertEqual(q.list_jobs("A")[0]["status"], "running")
        self.assertIsNone(q.download("A", job["id"]))
        for item in ["A2", "A3", "B1", "B2", "C1", "C2"]:
            q.submit(item[0], item)
        self.assertEqual(self.calls, ["A1"])
        self.assertEqual([x["position"] for x in q.list_jobs("A")], [6, 3, 0])
        self.assertEqual([x["position"] for x in q.list_jobs("B")], [4, 1])
        self.gate.set()
        self.completed("A")
        self.assertEqual(self.calls, ["A1", "B1", "C1", "A2", "B2", "C2", "A3"])

    def test_concurrent_dedup_and_owner_guard(self):
        q = self.queue
        with ThreadPoolExecutor(max_workers=10) as pool:
            jobs = list(pool.map(lambda _: q.submit("A", "id=11"), range(24)))
        key = jobs[0]["id"]
        self.assertEqual({key}, {j["id"] for j in jobs})
        self.assertEqual(q.list_jobs("B"), [])
        self.gate.set()
        self.completed("A")
        self.assertEqual(q.submit("A", "id=11")["id"], key)
        self.assertEqual(self.calls, ["id=11"])
        self.assertEqual(q.download("A", key), b"id=11")
        self.assertIsNone(q.download("B", key))
        self.assertIsNone(q.download("A", "' OR 1=1 --"))
        self.assertNotEqual(q.submit("B", "id=11")["id"], key)
        self.assertEqual(self.completed("B")[0]["status"], "ready")

    def test_recover_interrupted_job_and_retain_downloads(self):
        q = self.queue
        self.gate.set()
        old = q.submit("A", "old")
        self.completed("A")
        pending = q.submit("A", "interrupted")
        self.completed("A")
        with self.assertRaises(sqlite3.OperationalError):
            rq.ReportQueue(self.path, self.build)
        q.close()
        # Restore the persisted state at the instant a process is terminated.
        with closing(sqlite3.connect(self.path / "jobs.sqlite")) as db, db:
            db.execute(
                "UPDATE jobs SET status='running',expires=NULL,file=NULL WHERE id=?",
                (pending["id"],),
            )
        self.calls.clear()
        self.queue = rq.ReportQueue(self.path, self.build)
        self.completed("A")
        self.assertEqual(self.calls, ["interrupted"])
        self.assertEqual(self.queue.download("A", old["id"]), b"old")
        self.assertEqual(self.queue.download("A", pending["id"]), b"interrupted")

    def test_failed_never_downloads_or_leaks_exception(self):
        self.gate.set()
        for name in ["empty", "invalid", "private", "crash", "good"]:
            self.queue.submit("A", name)
        good, crash, private, invalid, empty = self.completed("A")
        self.assertEqual(good["status"], "ready")
        for job in [crash, private, invalid, empty]:
            self.assertEqual(job["status"], "failed")
            self.assertIsNone(self.queue.download("A", job["id"]))
            self.assertNotIn("DB_PATH", job["error"])
        self.assertEqual(invalid["error"], "دامنهٔ انتخاب را گسترش دهید.")
        self.assertNotEqual(self.queue.submit("A", "invalid")["id"], invalid["id"])

    def test_expired_is_not_downloadable_or_reused(self):
        self.gate.set()
        job = self.queue.submit("A", "id=3")
        self.completed("A")
        with patch.object(rq.time, "time", return_value=time.time() + rq.TTL + 1):
            self.assertIsNone(self.queue.download("A", job["id"]))
            self.assertEqual(self.queue.list_jobs("A"), [])
            self.assertNotEqual(self.queue.submit("A", "id=3")["id"], job["id"])

    def test_transient_storage_error_retries_commit_only(self):
        q = self.queue
        job = q.submit("A", "id=9")
        self.assertTrue(self.started.wait(timeout=3))
        interrupted = threading.Event()
        original = q._finish

        def finish(*args):
            if not interrupted.is_set():
                interrupted.set()
                raise sqlite3.OperationalError("locked")
            return original(*args)

        with patch.object(q, "_finish", finish):
            self.gate.set()
            self.assertTrue(interrupted.wait(timeout=3))
            self.assertIsNone(q.download("A", job["id"]))
            self.completed("A")
        self.assertEqual(self.calls, ["id=9"])
        self.assertEqual(q.download("A", job["id"]), b"id=9")

    def test_pending_limits_and_invalid_inputs(self):
        q = self.queue
        for owner, query in [("", "test"), ("A", ""), ("A", "x" * 8193)]:
            with self.assertRaises(ValueError):
                q.submit(owner, query)
        for i in range(8):
            for j in range(5):
                q.submit(str(i), str(j))
        with self.assertRaisesRegex(ValueError, "۵ درخواست"):
            q.submit("0", "extra")
        with self.assertRaisesRegex(ValueError, "صف"):
            q.submit("ninth", "extra")
        self.assertEqual(q.submit("0", "0")["query"], "0")

    def test_storage_and_rate_limits(self):
        q = self.queue
        q.submit("A", "0")
        with patch.object(rq, "MAX_STORAGE", rq.MAX_FILE):
            with self.assertRaisesRegex(ValueError, "فضا"):
                q.submit("A", "another")
        self.gate.set()
        for i in range(1, 10):
            q.submit("A", str(i))
            self.completed("A")
        with self.assertRaisesRegex(ValueError, "دقیقه"):
            q.submit("A", "10")
        self.assertEqual(q.submit("A", "0")["status"], "ready")


if __name__ == "__main__":
    unittest.main()
