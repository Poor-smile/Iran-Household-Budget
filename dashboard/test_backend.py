"""Offline checks. From the project root: python -m unittest dashboard.test_backend."""

import gzip
import json
import threading
import unittest
from http.client import HTTPConnection
from itertools import product
from math import isclose

import pandas as pd

if __package__:
    from . import backend, build_data
else:
    import backend
    import build_data


class FilterTests(unittest.TestCase):
    def test_bookmarks(self):
        self.assertTrue(
            backend.overview_bookmark("province=21&decile=1&group=sources&tab=mix")
        )
        self.assertTrue(backend.overview_bookmark("group=sources"))
        for query in (
            "",
            "items=s05&split=item",
            "provinces=21&deciles=1",
            "example=income",
        ):
            self.assertFalse(backend.overview_bookmark(query))

    def test_allowed_filters(self):
        self.assertEqual(
            backend.parse_filters("year=1404&area=Urban&province=00&decile=all"),
            {"year": 1404, "area": "Urban", "province": 0},
        )
        for invalid in [
            "year=foo",
            "province=31",
            "decile=0",
            "area=City",
            "id=1",
            "year=1404&year=1403",
            "year=",
            "decile=1.5",
        ]:
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                backend.parse_filters(invalid)

    def test_decile_ties(self):
        values = pd.Series([0, 100, 50, 50])
        weights = pd.Series([1.0, 1.0, 2.0, 6.0])
        self.assertEqual(build_data.deciles(values, weights).tolist(), [1, 10, 6, 6])

    def test_income_missing_only_affects_income(self):
        data = pd.DataFrame(
            {
                "year": 1403,
                "province": 0,
                "area": "Urban",
                "decile": 1,
                "w": [1.0, 2.0],
                "wi": [1.0, 0.0],
                **{name: [10.0, 40.0] for name in backend.MEASURES},
                **{name: [-3.0, None] for name in backend.EARNINGS},
            }
        )
        cell = build_data.aggregate(data).iloc[0]
        self.assertEqual((cell.w, cell.wi, cell.net, cell.income), (3, 1, 30, -3))


@unittest.skipUnless(backend.DATABASE.is_file(), "Build the local aggregates first")
class DatabaseTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.totals = backend.payload(rollups=True)["rows"]

    def test_suppression_and_levels(self):
        self.assertTrue(all(r["n"] >= 5 for r in self.totals))
        masks = {tuple(r[k] == "all" for k in backend.KEYS[1:]) for r in self.totals}
        self.assertEqual(masks, set(product((True, False), repeat=3)))
        self.assertEqual(
            len(self.totals),
            len({tuple(r[k] for k in backend.KEYS) for r in self.totals}),
        )
        details = backend.payload()["rows"]
        self.assertTrue(all(r["n"] >= 5 for r in details))
        hidden = next(
            (
                r
                for r in self.totals
                if r["year"] == 1404
                and r["area"] == r["province"] == r["decile"] == "all"
            ),
            None,
        )
        if hidden:
            self.assertLess(
                sum(r["n"] for r in details if r["year"] == 1404), hidden["n"]
            )

    def test_coverage_and_reconciliation(self):
        data = backend.payload()
        self.assertEqual(set(data), {"rows", "expenseLabels", "sourceLabels", "notes"})
        self.assertTrue(data["rows"])
        for row in data["rows"]:
            self.assertEqual(
                set(row),
                {
                    "year",
                    "province",
                    "area",
                    "decile",
                    "n",
                    "w",
                    "wi",
                    "members",
                    "net",
                    "gross",
                    "income",
                    "expense",
                    "sources",
                },
            )
            self.assertTrue(0 < row["wi"] <= row["w"])
            for name, total in [("expense", "net"), ("sources", "income")]:
                self.assertTrue(isclose(sum(row[name]), row[total], abs_tol=0.01))

    def test_national_totals(self):
        # Annual rials from independent direct household means in LOCAL_FA.md.
        for year, area, n, net, income in [
            (1403, "Urban", 19347, 2693459947, 3431669386),
            (1403, "Rural", 18158, 1446824129, 2014011054),
            (1404, "Urban", 18768, 3919426580, 4846104720),
            (1404, "Rural", 17856, 2203737839, 2971073694),
        ]:
            rows = [
                r
                for r in self.totals
                if r["year"] == year
                and r["area"] == area
                and r["decile"] == "all"
                and r["province"] != "all"
            ]
            if not rows:
                self.skipTest(f"Year {year} was not built")
            self.assertEqual(sum(r["n"] for r in rows), n)
            self.assertEqual(len({r["province"] for r in rows}), 31)
            for metric, weight, expected in [
                ("net", "w", net),
                ("income", "wi", income),
            ]:
                mean = sum(r[metric] * r[weight] for r in rows) / sum(
                    r[weight] for r in rows
                )
                self.assertEqual(round(mean), expected)

    def test_indicator_shares(self):
        for area, decile, category, expected in [
            ("Urban", "all", 3, 41.67),
            ("Rural", 1, 0, 52.55),
            ("Rural", 10, 0, 35.56),
        ]:
            rows = [
                r
                for r in self.totals
                if r["year"] == 1404
                and r["area"] == area
                and r["decile"] == decile
                and r["province"] == "all"
            ]
            if not rows:
                self.skipTest("Year 1404 was not built")
            self.assertEqual(len(rows), 1)
            total = sum(r["net"] * r["w"] for r in rows)
            part = sum(r["expense"][category] * r["w"] for r in rows)
            self.assertEqual(round(100 * part / total, 2), expected)

    def test_http(self):
        with backend.ThreadingHTTPServer(("127.0.0.1", 0), backend.Handler) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            client = HTTPConnection("127.0.0.1", server.server_port, timeout=10)
            try:
                query = "year=1404&area=Urban&province=23&decile=all"
                client.request(
                    "GET", "/api/query?" + query, headers={"Accept-Encoding": "gzip"}
                )
                response = client.getresponse()
                self.assertEqual(response.status, 200)
                body = response.read()
                if response.getheader("Content-Encoding") == "gzip":
                    body = gzip.decompress(body)
                self.assertEqual(json.loads(body), backend.payload(query))
                for url, status in [
                    ("/api/rollups?year=1404", 200),
                    ("/api/query?decile=11", 400),
                    ("/../backend.py", 404),
                    ("/%2e%2e/backend.py", 404),
                    ("/", 200),
                    ("/iran.json", 200),
                    ("/Vazirmatn.woff2", 200),
                    ("/map-source.txt", 200),
                ]:
                    client.request("HEAD", url)
                    response = client.getresponse()
                    self.assertEqual(response.status, status, url)
                    response.read()
            finally:
                client.close()
                server.shutdown()
                thread.join()
