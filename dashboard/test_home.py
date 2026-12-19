"""Regression checks for the landing snapshot, old URLs and both HTTP entry points."""

import gzip
import json
import math
import tempfile
import threading
import unittest
from contextlib import closing
from http.client import HTTPConnection
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urlsplit

from dashboard import backend, server, trends
from dashboard.test_delivery import request
from scripts import build_home_data, package_server


class HomeRoutes(unittest.TestCase):
    def test_servers_preserve_bookmarks(self):
        cases = {
            "/": "home.html",
            "/home.html?items=income": "home.html",
            "/?utm_source=dashboard": "home.html",
            "/?items=c11211&years=1394,1403&price=1404": "trends.html",
            "/?items=": "trends.html",
            "/?example=housing": "trends.html",
            "/?areas=Rural": "trends.html",
            "/?style=map&frame=1398": "trends.html",
            "/?tab=trend&year=1403&price=1404": "index.html",
            "/?province=15&group=sources": "index.html",
            "/trends.html": "trends.html",
            "/overview?year=1404": "index.html",
            "/index.html": "index.html",
        }
        with (
            tempfile.TemporaryDirectory() as work,
            patch.object(backend, "PUBLIC", Path(work).resolve()),
        ):
            for name in set(cases.values()):
                (Path(work) / name).write_bytes(name.encode())
            with backend.LocalServer(("127.0.0.1", 0), backend.Handler) as http:
                thread = threading.Thread(target=http.serve_forever, daemon=True)
                thread.start()
                client = HTTPConnection("127.0.0.1", http.server_port, timeout=5)
                try:
                    for url, page in cases.items():
                        path = urlsplit(url)
                        self.assertEqual(
                            request(path.path, path.query)[2], page.encode(), url
                        )
                        client.request("GET", url)
                        self.assertEqual(
                            client.getresponse().read(), page.encode(), url
                        )
                finally:
                    client.close()
                    http.shutdown()
                    thread.join()

    def test_package_and_images(self):
        with (
            tempfile.TemporaryDirectory() as work,
            patch.object(backend, "PUBLIC", Path(work)),
        ):
            folder = Path(work)
            for ext in ("js", "css"):
                for name in ("guide", "home"):
                    (folder / f"{name}.{ext}").write_bytes(name.encode())
            for page in server.PAGES:
                (folder / (page + ".html")).write_text(
                    '<link rel="stylesheet" href="/home.css"><link rel="stylesheet" href="/guide.css">'
                    '<script defer src="/home.js"></script><script defer src="/guide.js"></script>'
                )
            package_server.bundle_assets(folder)
            self.assertIn(b"/home.bundle.js?v=", request("/")[2])
            self.assertIn(b"guide", request("/home.bundle.js")[2])
            self.assertIn(b"guide", request("/home.bundle.css")[2])
            for i in range(1, 4):
                name = f"tour-{i}.webp"
                (folder / name).write_bytes(b"webp" * 512)
                status, headers, body = request("/" + name, HTTP_ACCEPT_ENCODING="gzip")
                self.assertEqual(status, "200 OK")
                self.assertEqual(headers["Content-Type"], "image/webp")
                self.assertNotIn("Content-Encoding", headers)
                self.assertEqual(body, b"webp" * 512)


@unittest.skipUnless(backend.DATABASE.exists(), "Requires local aggregates")
class HomeData(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = build_home_data.build()
        cpi = json.loads((backend.PUBLIC / "cpi.json").read_text(encoding="utf-8"))
        cls.index = {
            year: math.fsum(r["index"] for r in cpi["monthly"] if r["year"] == year)
            / 12
            for year in range(1394, 1405)
        }

    def test_reproducible_public_snapshot(self):
        status, headers, body = request("/home-data.json", HTTP_ACCEPT_ENCODING="gzip")
        self.assertEqual(status, "200 OK")
        self.assertEqual(headers["Content-Encoding"], "gzip")
        self.assertLess(len(body), 8192)
        self.assertEqual(json.loads(gzip.decompress(body)), self.data)
        self.assertEqual(
            self.data["reports"], {"available": 138, "total": 145, "families": 29}
        )
        self.assertAlmostEqual(
            self.data["inflation"]["rate"],
            (self.index[1404] / self.index[1403] - 1) * 100,
        )
        self.assertEqual(self.data["years"], list(range(1395, 1405)))
        self.assertEqual(len(self.data["provinces"]), 31)
        self.assertEqual(len(self.data["expenses"]), 13)
        self.assertAlmostEqual(sum(e["share"] for e in self.data["expenses"]), 100)
        self.assertTrue(
            math.isclose(
                sum(e["amount"] for e in self.data["expenses"]),
                self.data["areas"]["all"]["net"][-1],
            )
        )

    def test_independent_aggregate_and_reference(self):
        # Annual rials from the direct 1404 household means in LOCAL_FA.md.
        for area, net, income in [
            ("Urban", 3919426580, 4846104720),
            ("Rural", 2203737839, 2971073694),
        ]:
            self.assertEqual(round(self.data["areas"][area]["income"][-1] * 10), income)
            self.assertEqual(round(self.data["areas"][area]["net"][-1] * 10), net)
        with closing(trends.connect("survey")) as db:
            rows = db.execute(
                "SELECT year,area,province,w,wi,income,net FROM cells WHERE year>=1395"
            ).fetchall()

        def verify(group, metric, actual, year):
            weight = "wi" if metric == "income" else "w"
            mean = math.fsum(
                r[metric] * r[weight] for r in group if r[metric] is not None
            ) / math.fsum(r[weight] for r in group)
            self.assertTrue(
                math.isclose(actual, mean / 10 * self.index[1404] / self.index[year])
            )

        for i, year in enumerate(self.data["years"]):
            current = [r for r in rows if r["year"] == year]
            for area, metrics in self.data["areas"].items():
                group = [r for r in current if area == "all" or r["area"] == area]
                for metric in ("income", "net"):
                    verify(group, metric, metrics[metric][i], year)
        for province in self.data["provinces"]:
            group = [
                r for r in rows if r["year"] == 1404 and r["province"] == province["id"]
            ]
            for metric in ("income", "net"):
                verify(group, metric, province[metric], 1404)

    def test_combined_units(self):
        example = self.data["combined"]
        self.assertIn("items=c11211", example["query"])
        self.assertIn("price=1404", example["query"])
        self.assertEqual(example["years"], [1394, 1403])
        with (
            closing(trends.connect("items")) as items,
            closing(trends.connect("survey")) as survey,
        ):
            for year, values in zip(example["years"], example["values"]):
                cost, qty = items.execute(
                    "SELECT sum(cost),sum(qty) FROM items WHERE year=? AND code=11211",
                    (year,),
                ).fetchone()
                w, wi, net, income = survey.execute(
                    "SELECT sum(w),sum(wi),sum(net*w),sum(income*wi) FROM cells WHERE year=?",
                    (year,),
                ).fetchone()
                k = self.index[1404] / self.index[year] / 10
                expected = [
                    income / wi * k,
                    net / w * k,
                    cost / net * 100,
                    qty / w,
                    cost / w * k,
                    cost / qty * k,
                ]
                for actual, ref in zip(values, expected, strict=True):
                    self.assertTrue(math.isclose(actual, ref))

    def test_incomplete_build_preserves_previous_snapshot(self):
        with tempfile.TemporaryDirectory() as work:
            snapshot = Path(work) / "home-data.json"
            snapshot.write_bytes(b"previous")
            for n, value in [(None, None), (29, 100), (40, None)]:
                fake = {
                    "series": [
                        {
                            "id": "net",
                            "points": [
                                {"year": y, "n": n, "value": value}
                                for y in self.data["years"]
                            ],
                        }
                    ]
                }
                with (
                    patch.object(trends, "query", return_value=fake),
                    self.assertRaises(ValueError),
                ):
                    build_home_data.write(snapshot)
                self.assertEqual(snapshot.read_bytes(), b"previous")
