"""Regression tests for the local time-series API and survey denominators."""

import gzip
import json
import threading
import unittest
from contextlib import closing
from http.client import HTTPConnection
from math import isclose
from urllib.parse import urlencode

if __package__:
    from . import backend, trends
else:
    import backend
    import trends


HAS_DATA = all(
    (trends.DIR / f"{name}.sqlite").is_file()
    for name in ("items", "survey", "earnings")
)

# Independent source-column mapping for the 1404 household summary.
RAW_ALIASES = {
    1: "Cash_Public",
    2: "NonCash_Public",
    4: "Cash_Private",
    5: "NonCash_Private",
    7: "Cash_Agricultural",
    8: "NonCash_Agricultural",
    9: "Cash_NonAgricultural",
    10: "NonCash_NonAgricultural",
    12: "s06",
    13: "Cash_Cooperative",
    14: "NonCash_Cooperative",
    16: "s04",
}


@unittest.skipUnless(HAS_DATA, "Build survey, earnings and item databases first")
class TrendTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.cat = trends.catalog(backend.EXPENSE_LABELS, backend.SOURCE_LABELS)

    def request(self, items, **flags):
        query = urlencode({"items": items, **flags})
        return trends.query(query, self.cat)

    def point(self, items, **flags):
        series = self.request(items, **flags)["series"]
        self.assertEqual(len(series), 1)
        self.assertEqual(len(series[0]["points"]), 1)
        return series[0]["points"][0]

    def assertClose(self, actual, expected):
        self.assertTrue(
            isclose(actual, expected, rel_tol=1e-10, abs_tol=1e-6), (actual, expected)
        )

    def test_income_sources_all_years(self):
        by_id = {i["id"]: i for i in self.cat["items"]}
        groups = [f"s{i:02}" for i in range(1, 7)]
        components = [k for g in groups for k in by_id[g]["children"]]
        keys = ["income", *groups, *components]
        self.assertEqual(len(set(components)), 20)
        result = self.request(",".join(keys), split="item")
        series = {s["id"]: s["points"] for s in result["series"]}
        self.assertEqual(result["years"], list(range(1390, 1405)))
        for i, year in enumerate(result["years"]):
            with self.subTest(year=year):
                annual = {k: p[i]["value"] for k, p in series.items()}
                self.assertClose(sum(annual[g] for g in groups), annual["income"])
                for g in ("s01", "s02", "s03", "s05", "s06"):
                    parts = [annual[k] for k in by_id[g]["children"]]
                    if year == 1404 and g in ("s05", "s06"):
                        self.assertTrue(all(v is None for v in parts))
                    else:
                        self.assertClose(sum(parts), annual[g])

    def test_raw_aliases_and_subsidy(self):
        raw = [f"DARAMAD{i:02}" for i in range(1, 17)]
        keys = [*raw, *RAW_ALIASES.values(), "s05", "income"]
        result = self.request(
            ",".join(keys),
            split="item",
            years="1403,1404",
            areas="Urban",
            provinces="0,23",
            deciles="3,7",
        )
        rows = {r["id"]: r["points"] for r in result["series"]}
        current = {k: v[1]["value"] for k, v in rows.items()}
        for k in raw:
            self.assertIsNone(rows[k][0]["value"])
            self.assertTrue(rows[k][0]["reason"])
            self.assertIsNotNone(current[k])
        for number, alias in RAW_ALIASES.items():
            self.assertClose(current[f"DARAMAD{number:02}"], current[alias])
        self.assertClose(current["DARAMAD11"] - current["DARAMAD16"], current["s05"])
        net_income = sum(
            current[k]
            for k in raw
            if k not in ("DARAMAD03", "DARAMAD06", "DARAMAD15", "DARAMAD16")
        )
        self.assertClose(net_income, current["income"])
        self.assertClose(
            self.point("s05,DARAMAD16", years=1404)["value"],
            self.point("DARAMAD11", years=1404)["value"],
        )

    def test_no_double_counting(self):
        for pair in [
            "energy,c45111",
            "energy,h04",
            "c11233,h01",
            "net,c11233",
            "gross,h04",
            "gross,net",
            "income,s04",
            "s05,Cash_Rent",
            "DARAMAD03,Cash_Public",
            "DARAMAD06,DARAMAD04",
            "DARAMAD15,s01",
            "DARAMAD11,s04",
            "s05,DARAMAD11",
            "DARAMAD11,DARAMAD16",
            "DARAMAD11,Cash_Aid",
            "DARAMAD12,NonCash_Donation",
            "DARAMAD16,income",
            *(f"DARAMAD{i:02},{alias}" for i, alias in RAW_ALIASES.items()),
        ]:
            with self.subTest(pair=pair):
                with self.assertRaises(ValueError):
                    trends.parse("items=" + pair, self.cat)
                trends.parse("split=item&items=" + pair, self.cat)

    def test_invalid_queries(self):
        for invalid in [
            "items=unknown",
            "items=income,net",
            "items=c11233,c11233",
            "metric=share&items=DARAMAD03",
            "metric=quantity&items=c11218",
            "metric=quantity&items=c11233,energy",
            "years=1405",
            "years=1403,1403",
            "areas=Rural,city",
            "deciles=0",
            "provinces=31",
            "years=1404&years=1403",
            "years=",
            "basis=family",
            "split=year",
            "unknown=1",
        ]:
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                trends.parse(invalid, self.cat)

    def test_weighted_filters_and_splits(self):
        opts = dict(years="1404,1402", areas="Rural", deciles="1,8", provinces="0,12")
        # Hand-combine the original cells. Splitting any axis must preserve
        # the same weighted means, including the income-specific denominator.
        with closing(trends.connect("survey")) as db:
            cells = db.execute("""
                SELECT * FROM cells WHERE year IN (1402,1404)
                AND area='Rural' AND decile IN (1,8) AND province IN (0,12)
            """).fetchall()
        for split in ("none", "province", "decile", "area"):
            result = self.request("s05", split=split, **opts)
            self.assertEqual(result["years"], [1402, 1404])
            self.assertEqual(
                len(result["series"]), 2 if split in ("province", "decile") else 1
            )
            for series in result["series"]:
                for point in series["points"]:
                    selected = [
                        r
                        for r in cells
                        if r["year"] == point["year"]
                        and (split == "none" or str(r[split]) == series["id"])
                    ]
                    mean = sum(r["s05"] * r["wi"] for r in selected) / sum(
                        r["wi"] for r in selected
                    )
                    self.assertClose(point["value"], mean / 10)

    def test_missing_income_and_person_denominator(self):
        opts = dict(years=1403, areas="Urban", provinces=2, deciles=1)
        income = self.point("income", **opts)
        net = self.point("net", **opts)
        self.assertEqual((income["n"], net["n"]), (11, 12))
        self.assertClose(income["value"], 1649844505.8372538 / 10)
        with closing(trends.connect("earnings")) as db:
            members, aid = db.execute("""
                SELECT people_i,Cash_Aid FROM earnings
                WHERE year=1403 AND area='Urban' AND province=2 AND decile=1
            """).fetchone()
        self.assertClose(
            self.point("Cash_Aid", basis="person", **opts)["value"], aid / members / 10
        )
        self.assertClose(
            self.point("income", basis="person", **opts)["value"],
            income["value"] * 11478 / members,
        )
        self.assertLess(
            self.point("s03", years=1397, areas="Rural", provinces=14, deciles=1)[
                "value"
            ],
            0,
        )

    def test_shares_and_separate_baskets(self):
        for total, groups in [("income", backend.SOURCES), ("net", backend.EXPENSES)]:
            result = self.request(
                ",".join(groups), years=1404, metric="share", split="item"
            )
            self.assertClose(
                sum(s["points"][0]["value"] for s in result["series"]), 100
            )
            self.assertClose(
                self.point(total, years=1404, metric="share")["value"], 100
            )
        components = "c45111,c45211,c45212,c45311,c45312,c45313,c45314,c45411,c45412,c45413,c45414"
        energy = self.point("energy", years=1403)["value"]
        self.assertClose(energy, 2219801.593488099)
        self.assertClose(self.point(components, years=1403)["value"], energy)
        self.assertClose(
            self.point("energy,h01", years=1403)["value"],
            energy + self.point("h01", years=1403)["value"],
        )
        birds = self.point("c11233", years=1403, metric="quantity")
        self.assertEqual(birds["reporters"], 356)
        self.assertClose(birds["value"], 0.406363157)

    def test_unavailable_and_small_samples(self):
        for items, year in [
            ("c11319", 1402),
            ("c11233,c11319", 1403),
            ("energy", 1404),
            ("Cash_Rent", 1404),
            ("DARAMAD11", 1403),
        ]:
            with self.subTest(items=items, year=year):
                missing = self.point(items, years=year)
                self.assertIsNone(missing["value"])
                self.assertTrue(missing["reason"])
        small = self.point("net", years=1403, areas="Urban", provinces=20, deciles=10)
        self.assertIsNone(small["n"])
        self.assertIsNone(small["value"])
        for key in ["c11233", "c11234", "c11233,c11234"]:
            with self.subTest(key=key):
                hidden = self.point(
                    key, years=1403, areas="Rural", provinces=0, deciles=4
                )
                self.assertIsNone(hidden["value"])
                self.assertIsNone(hidden["reporters"])

    def test_available_codes_opt_in(self):
        codes = "c11233,c11319"
        self.assertIsNone(self.point(codes, years=1403)["value"])
        available = self.point(codes, years=1403, coverage="available")
        self.assertClose(available["value"], self.point("c11233", years=1403)["value"])
        self.assertIn("۰۱۱۳۱۹", available["reason"])
        self.assertIsNone(self.point(codes, years=1404, coverage="available")["value"])

    def test_urban_meat_shares_across_deciles(self):
        years = list(range(1394, 1404))
        codes = [11211, 11212, 11231]
        result = self.request(
            ",".join(f"c{code}" for code in codes),
            years=",".join(map(str, years)),
            provinces=16,
            areas="Urban",
            deciles="1,2,3,4,5,6,7",
            split="item",
            metric="share",
            basis="household",
        )
        self.assertEqual(result["years"], years)
        self.assertEqual(result["unit"], "درصد")
        self.assertEqual([s["id"] for s in result["series"]], [f"c{c}" for c in codes])
        self.assertTrue(any("۳۰ خانوار گزارش‌دهنده" in n for n in result["notes"]))
        # Item rows contain weighted sums. Nonreporting households must still
        # contribute to the sample and the net-expenditure denominator.
        with closing(trends.connect("survey")) as survey, closing(
            trends.connect("items")
        ) as items:
            for i, year in enumerate(years):
                cells = survey.execute(
                    """SELECT n, w, net FROM cells WHERE year=? AND province=16
                       AND area='Urban' AND decile BETWEEN 1 AND 7""",
                    (year,),
                ).fetchall()
                n = sum(r["n"] for r in cells)
                total = sum(r["w"] * r["net"] for r in cells)
                for code, series in zip(codes, result["series"]):
                    with self.subTest(year=year, code=code):
                        rows = items.execute(
                            """SELECT reporters, cost FROM items
                               WHERE code=? AND year=? AND province=16
                               AND area='Urban' AND decile BETWEEN 1 AND 7""",
                            (code, year),
                        ).fetchall()
                        point = series["points"][i]
                        self.assertEqual((point["year"], point["n"]), (year, n))
                        self.assertEqual(point["reporters"], sum(r[0] for r in rows))
                        self.assertEqual(point["reason"], "")
                        self.assertClose(point["value"], 100 * sum(r[1] for r in rows) / total)

    def test_provincial_coverage_and_suppression(self):
        opts = dict(years="1403,1404", split="province", metric="quantity", basis="person")
        single = self.request("c11233", **opts)["series"]
        mixed = self.request("c11233,c11319", coverage="available", **opts)["series"]
        strict = self.request("c11233,c11319", **opts)["series"]
        self.assertEqual(len(mixed), 31)
        self.assertTrue(any(s["points"][0]["value"] is None for s in single))
        self.assertTrue(any(s["points"][0]["value"] is not None for s in single))
        for original, partial, complete in zip(single, mixed, strict):
            with self.subTest(province=original["id"]):
                self.assertEqual(partial["id"], original["id"])
                point, absent = partial["points"]
                for field in ("year", "n", "reporters", "value"):
                    self.assertEqual(point[field], original["points"][0][field])
                if point["value"] is not None:
                    self.assertIn("۰۱۱۳۱۹", point["reason"])
                for missing in (absent, *complete["points"]):
                    self.assertIsNone(missing["value"])
                    self.assertIsNone(missing["reporters"])
                    self.assertTrue(missing["reason"])

    def test_loopback_endpoints(self):
        with backend.ThreadingHTTPServer(("127.0.0.1", 0), backend.Handler) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                for path, status in [
                    ("catalog", 200),
                    ("trends?items=DARAMAD11,DARAMAD16&years=1404", 400),
                    ("trends?items=s05,DARAMAD16&years=1404", 200),
                ]:
                    with closing(
                        HTTPConnection("127.0.0.1", server.server_port, timeout=10)
                    ) as client:
                        client.request(
                            "GET", "/api/" + path, headers={"Accept-Encoding": "gzip"}
                        )
                        response = client.getresponse()
                        self.assertEqual(response.status, status)
                        self.assertEqual(response.getheader("Content-Encoding"), "gzip")
                        data = json.loads(gzip.decompress(response.read()))
                        self.assertIn(
                            "error"
                            if status == 400
                            else ("items" if path == "catalog" else "series"),
                            data,
                        )
            finally:
                server.shutdown()
                thread.join()


if __name__ == "__main__":
    unittest.main()
