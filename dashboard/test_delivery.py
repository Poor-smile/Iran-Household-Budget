"""Regression checks for the production WSGI server and response reuse."""
import gzip
import json
import tempfile
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch

if __package__:
    from . import backend, server
else:
    import backend
    import server


def request(path, query="", method="GET", **headers):
    env = dict(PATH_INFO=path, QUERY_STRING=query, REQUEST_METHOD=method, **headers)
    response = []
    body = b"".join(server.app(env, lambda status, h: response.extend([status, dict(h)])))
    return *response, body


class DeliveryTests(unittest.TestCase):
    def setUp(self):
        for target, name, value in [
            (backend, "data_version", (1, 2, 3)),
            (backend.trends, "catalog", {}),
            (backend.trends, "query", {"value": None}),
        ]:
            p = patch.object(target, name, return_value=value)
            setattr(self, name, p.start())
            self.addCleanup(p.stop)
        self.cache = backend.TrendCache(limit=2)
        p = patch.object(backend, "trend_cache", self.cache)
        p.start()
        self.addCleanup(p.stop)

    def test_representation_order_and_atomic_refresh(self):
        path = "/api/trends"
        q = "items=a,b&metric=share"
        status, headers, body = request(path, q, HTTP_ACCEPT_ENCODING="gzip")
        self.assertEqual(status, "200 OK")
        self.assertEqual(headers["Cache-Control"], "no-store")
        self.assertEqual(gzip.decompress(body), request(path, "metric=share&items=a%2Cb")[2])
        self.assertIsNone(json.loads(gzip.decompress(body))["value"])
        self.assertEqual(self.query.call_count, 1)
        request(path, "items=b,a&metric=share")
        request(path, "items=b,a&metric=cost")
        self.assertEqual(len(self.cache.entries), 2)
        request(path, q)
        self.data_version.return_value = (1, 2, 4)
        request(path, q)
        self.assertEqual(self.query.call_count, 5)
        self.assertEqual(self.cache.size, sum(map(len, self.cache.entries.values())))

    def test_errors_and_oversize_never_cached(self):
        self.query.side_effect = [ValueError("invalid"), OSError("down"), {"value": 2}]
        for expected in ("400 Bad Request", "503 Service Unavailable", "200 OK"):
            self.assertEqual(request("/api/trends")[0], expected)
        self.assertEqual(len(self.cache.entries), 1)
        self.query.side_effect = None
        tiny = backend.TrendCache(budget=4)
        tiny.get("", True)
        self.assertFalse(tiny.entries)
        self.assertFalse(tiny.pending)

    def test_concurrent_queries_share_the_calculation(self):
        started, release = threading.Event(), threading.Event()

        def run(*_):
            started.set()
            self.assertTrue(release.wait(5))
            return {"value": 3}

        self.query.side_effect = run
        with ThreadPoolExecutor(max_workers=4) as pool:
            jobs = [pool.submit(self.cache.get, "items=a", True) for _ in range(4)]
            self.assertTrue(started.wait(5))
            release.set()
            self.assertEqual(len({j.result() for j in jobs}), 1)
        self.query.assert_called_once()
        self.assertFalse(self.cache.pending)

    def test_conditional_and_packed_files(self):
        with tempfile.TemporaryDirectory() as work:
            folder = Path(work)
            snapshot = folder / "test.gz"
            snapshot.write_bytes(gzip.compress(b'{"rows":[]}'))
            (folder / "trends.bundle.js").write_bytes(b"/*test*/" * 512)
            with patch.dict(server.SNAPSHOTS, {"/api/rollups": snapshot}), patch.object(backend, "PUBLIC", folder):
                for path in ("/api/rollups", "/trends.bundle.js"):
                    status, headers, body = request(path, HTTP_ACCEPT_ENCODING="gzip")
                    self.assertEqual(status, "200 OK")
                    self.assertIn("no-cache", headers["Cache-Control"])
                    self.assertEqual(gzip.decompress(body), request(path)[2])
                    self.assertEqual(request(path, method="HEAD")[2], b"")
                    status, other, body = request(path, HTTP_IF_NONE_MATCH=headers["ETag"])
                    self.assertEqual(status, "304 Not Modified")
                    self.assertFalse(body)
                    self.assertNotIn("Content-Length", other)
                token = headers["ETag"].split('"')[1]
                self.assertIn("immutable", request(path, "v=" + token)[1]["Cache-Control"])
                self.assertNotIn("immutable", request(path, "v=stale")[1]["Cache-Control"])
                self.assertEqual(request("/api/rollups", "years=1403")[0][:3], "400")
                self.assertEqual(request("/survey.sqlite")[0][:3], "404")
                self.assertEqual(request("/api/data")[0][:3], "404")
