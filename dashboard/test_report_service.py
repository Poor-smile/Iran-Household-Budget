"""Loopback WSGI contract, privacy, rate and end-to-end rendering."""

import gzip
import hashlib
import io
import json
import sqlite3
import tempfile
import time
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

from dashboard import report_service as service
from scripts.check_server_reports import check_text, validate_pdf


class ReportAPI(unittest.TestCase):
    def setUp(self):
        storage = tempfile.TemporaryDirectory()
        self.addCleanup(storage.cleanup)
        self.storage = Path(storage.name)
        self.app = service.ReportService(self.storage)
        self.addCleanup(self.app.close)

    def call(self, path, cookie="", body=None, app=None, **edits):
        raw = (body or "").encode("ascii")
        env = dict(
            PATH_INFO=path,
            REQUEST_METHOD="GET" if body is None else "POST",
            HTTP_COOKIE=cookie,
            HTTP_X_REPORT="wizard",
            CONTENT_TYPE=service.FORM + ";charset=UTF-8",
            CONTENT_LENGTH=str(len(raw)),
            HTTP_ORIGIN=service.ORIGIN,
        )
        env["wsgi.input"] = io.BytesIO(raw)
        env.update(edits)
        meta = {}

        def start(status, headers):
            meta["status"] = int(status[:3])
            meta["headers"] = dict(headers)

        content = b"".join((app or self.app)(env, start))
        self.assertIn("no-store", meta["headers"]["Cache-Control"])
        return meta["status"], meta["headers"], content

    def cookie(self):
        status, headers, _ = self.call(service.WIZARD)
        self.assertEqual(status, 200)
        value = headers["Set-Cookie"]
        for token in (
            "HttpOnly",
            "Secure",
            "SameSite=Strict",
            "Path=/api/",
            "Max-Age=604800",
        ):
            self.assertIn(token, value)
        return value.split(";")[0]

    def test_inventory(self):
        status, headers, content = self.call(
            service.WIZARD, HTTP_ACCEPT_ENCODING="gzip,br"
        )
        self.assertEqual(headers["Content-Encoding"], "gzip")
        data = json.loads(gzip.decompress(content))
        self.assertEqual(status, 200)
        self.assertEqual((len(data["reports"]), len(data["supported"])), (145, 138))
        self.assertNotIn(".parquet", str(data))
        self.assertEqual(self.call("/healthz")[2], b"ok\n")
        self.assertEqual(self.call(service.WIZARD, REQUEST_METHOD="HEAD")[2], b"")
        self.assertNotIn(
            "Content-Encoding",
            self.call(service.WIZARD, HTTP_ACCEPT_ENCODING="gzip;q=0")[1],
        )

    def test_validation(self):
        cookie = self.cookie()
        query = "id=61&years=1402,1403&items=c11211&basis=person"
        forged = "report_session=" + "a" * 64
        self.assertEqual(self.call(service.CHECK, cookie, query)[0], 200)
        self.assertEqual(self.call(service.JOBS, forged, query)[0], 422)
        self.assertEqual(self.call(service.JOBS, "", query)[0], 422)
        for kwargs, status in [
            (dict(HTTP_ORIGIN="https://invalid.example"), 403),
            (dict(CONTENT_TYPE="application/json"), 400),
            (dict(CONTENT_LENGTH="5000"), 400),
            (dict(CONTENT_LENGTH="x"), 400),
            (dict(HTTP_X_REPORT=""), 400),
            (dict(QUERY_STRING="x"), 400),
        ]:
            with self.subTest(kwargs=kwargs):
                self.assertEqual(
                    self.call(service.JOBS, cookie, query, **kwargs)[0], status
                )
        self.assertEqual(self.call(service.JOBS, cookie, query + "&id=12")[0], 422)
        self.assertEqual(self.call(service.JOBS, cookie, "id=145&years=1403")[0], 422)
        self.assertEqual(json.loads(self.call(service.JOBS, cookie)[2]), [])
        for path in [
            "/api/report",
            service.JOBS + "/../jobs.sqlite",
            "/jobs.sqlite",
            "/sessions.key",
            "/api/catalog",
            "/",
        ]:
            self.assertEqual(self.call(path, cookie)[0], 404)
        self.assertEqual(self.call(service.WIZARD, cookie, query)[0], 405)
        with patch.object(
            self.app.jobs, "list_jobs", side_effect=RuntimeError("secret detail")
        ):
            status, _, data = self.call(service.JOBS, cookie)
            self.assertEqual(status, 503)
            self.assertNotIn(b"secret", data)

    def test_limit(self):
        limiter = service.Limit()
        with patch.object(service.time, "monotonic", return_value=31):
            for _ in range(60):
                self.assertTrue(limiter.allow("a"))
            self.assertFalse(limiter.allow("a"))
            self.assertTrue(limiter.allow("b"))
        with patch.object(service.time, "monotonic", return_value=92):
            self.assertTrue(limiter.allow("a"))
            self.assertEqual(len(limiter.by_owner), 1)

    def test_download(self):
        cookie, other = self.cookie(), self.cookie()
        query = service.report_jobs.encode(
            service.report_jobs.catalogue()[61]["preset"]
        )
        status, _, body = self.call(service.JOBS, cookie, query)
        self.assertEqual(status, 202, body)
        key = json.loads(body)["id"]
        self.assertEqual(json.loads(body)["format"], "pdf")
        self.assertEqual(
            json.loads(self.call(service.JOBS, cookie, query)[2])["id"], key
        )
        path = service.JOBS + "/" + key
        deadline = time.monotonic() + 90
        while time.monotonic() < deadline:
            job = json.loads(self.call(service.JOBS, cookie)[2])[0]
            if job["status"] in ("failed", "ready"):
                break
            time.sleep(0.1)
        self.assertEqual(job["status"], "ready", job)
        self.assertEqual(job["format"], "pdf")
        status, headers, report = self.call(path, cookie)
        self.assertEqual(status, 200)
        self.assertEqual(
            headers["Content-Disposition"], f'attachment; filename="report-{key}.pdf"'
        )
        self.assertEqual(headers["Content-Type"], "application/pdf")
        self.assertEqual(int(headers["Content-Length"]), len(report))
        self.assertTrue(report.startswith(b"%PDF-"))
        self.assertTrue(report.rstrip().endswith(b"%%EOF"))
        self.assertGreaterEqual(validate_pdf(report), 3)
        check_text(report, 61)
        self.assertNotIn(b".parquet", report)
        status, headers, head = self.call(path, cookie, REQUEST_METHOD="HEAD")
        self.assertEqual((status, head), (200, b""))
        self.assertEqual(int(headers["Content-Length"]), len(report))
        self.assertEqual(headers["Content-Type"], "application/pdf")
        self.assertEqual(self.call(path, other)[0], 404)
        self.assertEqual(json.loads(self.call(service.JOBS, other)[2]), [])
        self.assertEqual(self.call(path, "")[0], 404)

    def test_existing_html_migration_and_new_pdf_dedup(self):
        # A previous release had no format column. Migrate without rebuilding
        # the file or repurposing its link for a different format.
        storage = self.storage / "legacy"
        storage.mkdir()
        (storage / "sessions.key").write_bytes(self.app.secret)
        cookie, other = self.cookie(), self.cookie()
        owner = hashlib.sha256(self.app.owner(cookie).encode()).hexdigest()
        query = service.report_jobs.checked(
            service.report_jobs.encode(service.report_jobs.catalogue()[61]["preset"]),
            self.app.cat,
        )
        key = "a" * 32
        path = service.JOBS + "/" + key
        html = b"<!doctype html><html><body>legacy report</body></html>"
        now = time.time()
        with closing(sqlite3.connect(storage / "jobs.sqlite")) as db, db:
            db.execute("""CREATE TABLE jobs (seq INTEGER PRIMARY KEY,
                id TEXT NOT NULL UNIQUE,owner TEXT NOT NULL,query TEXT NOT NULL,
                created REAL NOT NULL,ticket INTEGER NOT NULL,status TEXT NOT NULL,
                error TEXT NOT NULL DEFAULT '',expires REAL,file BLOB)""")
            db.execute(
                """INSERT INTO jobs(id,owner,query,created,ticket,status,expires,file)
                     VALUES(?,?,?,?,1,'ready',?,?)""",
                (key, owner, query, now, now + 600, html),
            )
        with closing(service.ReportService(storage)) as app:
            jobs = json.loads(self.call(service.JOBS, cookie, app=app)[2])
            self.assertEqual([(j["id"], j["format"]) for j in jobs], [(key, "html")])
            status, headers, content = self.call(path, cookie, app=app)
            self.assertEqual((status, content), (200, html))
            self.assertEqual(
                headers["Content-Disposition"],
                f'attachment; filename="report-{key}.html"',
            )
            self.assertEqual(headers["Content-Type"], "text/html; charset=utf-8")
            self.assertEqual(self.call(path, other, app=app)[0], 404)
            self.assertEqual(json.loads(self.call(service.JOBS, other, app=app)[2]), [])
            with patch.object(
                service.report_jobs, "build", return_value=b"%PDF-1.7\n%%EOF"
            ):
                new = json.loads(self.call(service.JOBS, cookie, query, app=app)[2])
                self.assertNotEqual(new["id"], key)
                self.assertEqual(new["format"], "pdf")
                deadline = time.monotonic() + 3
                while time.monotonic() < deadline:
                    jobs = json.loads(self.call(service.JOBS, cookie, app=app)[2])
                    if jobs[0]["status"] == "ready":
                        break
                    time.sleep(0.02)
                self.assertEqual([j["format"] for j in jobs], ["pdf", "html"])
                self.assertEqual(jobs[0]["status"], "ready")
                self.assertEqual(
                    json.loads(self.call(service.JOBS, cookie, query, app=app)[2])[
                        "id"
                    ],
                    new["id"],
                )
            self.assertEqual(self.call(path, cookie, app=app)[2], html)
            with patch.object(
                service.report_queue.time, "time", return_value=now + 601
            ):
                self.assertEqual(self.call(path, cookie, app=app)[0], 404)
                self.assertEqual(
                    [
                        j["format"]
                        for j in json.loads(self.call(service.JOBS, cookie, app=app)[2])
                    ],
                    ["pdf"],
                )

    def test_bad_output_is_not_publishable(self):
        for bad in [b"<!doctype html><body>wrong</body>", b"%PDF-1.7\ntruncated"]:
            with patch.object(service.report_jobs, "build", return_value=bad):
                self.assertEqual(
                    self.app.jobs._render("ignored"), (None, service.report_queue.ERROR)
                )

    def test_reopen(self):
        with tempfile.TemporaryDirectory() as work:
            with closing(service.ReportService(work)) as first:
                token = first.sign("b" * 32)
            with closing(service.ReportService(work)) as second:
                self.assertEqual(token, second.owner("report_session=" + token))
