"""Verify the compact search against the combined and aggregate data layers."""

import unittest
from contextlib import closing

if __package__:
    from . import backend, combined, cross_search, trends
else:
    import backend
    import combined
    import cross_search
    import trends

HAS_DATA = all(
    (trends.DIR / f"{name}.sqlite").is_file()
    for name in ("items", "survey", "earnings")
)


@unittest.skipUnless(HAS_DATA, "Build all local aggregates first")
class CrossSearchTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.cat = trends.catalog(backend.EXPENSE_LABELS, backend.SOURCE_LABELS)
        cls.codes = {
            int(r["id"][1:]): r["unit"] for r in cls.cat["items"] if r["kind"] == "item"
        }
        cls.query = "years=1395,1403&areas=all&basis=household"
        cls.pooled = cross_search.query(cls.query, cls.cat)

    def test_contract(self):
        result = self.pooled
        self.assertEqual(set(result), {"years", "contexts", "rows"})
        self.assertEqual(result["years"], [1395, 1403])
        contexts = result["contexts"]
        self.assertEqual(len(contexts), 310)
        self.assertEqual(
            {(p, d) for p, d, _, _, _, _ in contexts},
            {(p, d) for p in range(31) for d in range(1, 11)},
        )
        self.assertGreater(len(result["rows"]), 0)
        self.assertEqual(
            len({(r[0], r[1]) for r in result["rows"]}), len(result["rows"])
        )
        for code, idx, small, a0, q0, u0, a1, q1, u1 in result["rows"]:
            self.assertIn(code, self.codes)
            self.assertIn(idx, range(len(contexts)))
            self.assertIs(type(small), int)
            self.assertIn(small, (0, 1))
            for a, q, u in ((a0, q0, u0), (a1, q1, u1)):
                self.assertIsInstance(a, (int, float))
                if self.codes[code] != "kg":
                    self.assertIsNone(q)
                    self.assertIsNone(u)
                if u is not None:
                    self.assertGreater(q, 0)
                    self.assertEqual(u, a / q)

    def check_context(self, query, result, province, decile):
        context = next(
            (
                i
                for i, v in enumerate(result["contexts"])
                if v[:2] == [province, decile]
            ),
            None,
        )
        codes = [11211, 11212, 11231, 11233, 11652, 45111, 45211, 11319]
        rows = {r[0]: r for r in result["rows"] if r[1] == context}
        reference = combined.query(
            query
            + f"&split=item&provinces={province}&deciles={decile}&items="
            + ",".join(f"c{code}" for code in codes),
            self.cat,
        )
        for series in reference["series"]:
            code = int(series["id"][1:])
            points = series["points"]
            if any(pt["values"][4] is None for pt in points):
                self.assertNotIn(code, rows)
                continue
            row = rows[code]
            self.assertEqual(row[2], int(any(pt["small"] for pt in points)))
            for i, pt in enumerate(points):
                inc, net = result["contexts"][context][2 + i * 2 : 4 + i * 2]
                amount, kilos, unit = row[3 + i * 3 : 6 + i * 3]
                share = amount / net * 100 if net > 0 else None
                self.assertEqual(pt["values"], [inc, net, share, kilos, amount, unit])

    def test_combined_and_missing_quantity(self):
        self.check_context(self.query, self.pooled, 16, 1)
        self.check_context(self.query, self.pooled, 23, 10)
        # A partial quantity may be shown, but its unit value cannot.
        idx = next(
            i for i, c in enumerate(self.pooled["contexts"]) if c[:2] == [23, 10]
        )
        row = next(r for r in self.pooled["rows"] if r[:2] == [11652, idx])
        self.assertGreater(row[4], 0)
        self.assertIsNone(row[5])
        self.assertIsNotNone(row[8])

    def test_areas_and_denominators(self):
        for area, basis in (
            ("Urban", "person"),
            ("Rural", "household"),
            ("all", "person"),
        ):
            with self.subTest(area=area, basis=basis):
                q = f"years=1403,1394&areas={area}&basis={basis}"
                result = cross_search.query(q, self.cat)
                self.assertEqual(result["years"], [1394, 1403])
                for province, decile in ((16, 1), (2, 1), (20, 10), (23, 5), (0, 4)):
                    self.check_context(q, result, province, decile)
                if area == "Urban":
                    self.assertNotIn([20, 10], [v[:2] for v in result["contexts"]])

    def test_reporters_are_combined_before_suppression(self):
        codes = (11211, 11212, 11231, 11233, 45111)
        with closing(trends.connect("items")) as db:
            annual = {
                (code, province, decile, year): count
                for code, province, decile, year, count in db.execute(
                    """SELECT code,province,decile,year,SUM(reporters) FROM items
                       WHERE code IN (?,?,?,?,?) AND year IN (1395,1403)
                       GROUP BY code,province,decile,year""",
                    codes,
                )
            }
        actual = {
            (code, *self.pooled["contexts"][idx][:2])
            for code, idx, *_ in self.pooled["rows"]
            if code in codes
        }
        expected = {
            (code, p, d)
            for code, p, d, y in annual
            if y == 1395
            and annual[code, p, d, y] >= 5
            and annual.get((code, p, d, 1403), 0) >= 5
        }
        self.assertEqual(actual, expected)

    def test_no_detailed_wave_and_invalid_filters(self):
        result = cross_search.query("years=1403,1404", self.cat)
        self.assertEqual(result, {"years": [1403, 1404], "contexts": [], "rows": []})
        for query in (
            "",
            "years=1403",
            "years=1403,1403",
            "years=1394,1395,1403",
            "years=1394,1405",
            "years=1394,1403&areas=Urban,Rural",
            "years=1394,1403&areas=",
            "years=1394,1403&basis=other",
            "years=1394,1403&provinces=16",
            "years=1394,1403&items=c11211",
            "years=1394,1403&years=1395,1403",
        ):
            with self.subTest(query=query), self.assertRaises(ValueError):
                cross_search.query(query, self.cat)


if __name__ == "__main__":
    unittest.main()
