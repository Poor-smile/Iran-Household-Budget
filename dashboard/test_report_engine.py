"""Specialized report calculations, contracts and safeguards (local aggregate data)."""

import unittest
from urllib.parse import urlencode

from dashboard import backend as b, report_engine as engine


class Reports(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.cat = b.trends.catalog(b.EXPENSE_LABELS, b.SOURCE_LABELS)

    def report(self, i, **edits):
        q = dict(
            id=i,
            years="1393,1394,1395,1396,1397,1398,1399,1400,1401,1402,1403",
            provinces="5,12,15,16",
        )
        q.update(edits)
        return engine.request(urlencode(q), self.cat)["rows"]

    def test_partition(self):
        self.assertEqual(len(engine.SUPPORTED), 138)
        self.assertEqual(set(engine.MISSING), {50, 135, 140, 142, 143, 144, 145})
        self.assertEqual(
            sum(len(m.IDS) for m in engine.MODULES)
            + len(engine.CPI_IDS)
            + len(engine.ORIGINAL),
            138,
        )
        self.assertEqual(set(engine.MISSING) | engine.SUPPORTED, set(range(1, 146)))

    def test_areas(self):
        gap, u, r = self.report(86, areas="Rural")
        self.assertAlmostEqual(gap[2][-1], u[2][-1] - r[2][-1])
        self.assertAlmostEqual(self.report(87)[0][2][-1], u[2][-1] / r[2][-1])
        a, b, c, *_ = self.report(115)
        for x, y, z in zip(a[2], b[2], c[2]):
            self.assertAlmostEqual(x + y, z, places=5)
        self.assertEqual(self.report(90)[0][2][0], 0)

    def test_income_and_cpi(self):
        annual = self.report(141, years="1403,1404")
        self.assertAlmostEqual(annual[0][2][-1], 50.61608754, places=7)
        self.assertAlmostEqual(annual[1][2][-1], engine.ANNUAL[1404])
        self.assertNotEqual(annual[3][2][-1], annual[5][2][-1])
        food = self.report(141, years="1403,1404", group=11)
        self.assertIn("نان و غلات", food[0][0])
        self.assertNotEqual(annual[0][2][-1], food[0][2][-1])
        self.assertAlmostEqual(self.report(74, years="1403,1404")[0][2][-1], 542.3414)
        self.assertAlmostEqual(
            self.report(73, years="1403,1404")[0][2][-1], 50.616, places=2
        )
        self.assertEqual(len(self.report(54)), 15)
        self.assertEqual(len(self.report(27)), 13)

    def test_comparison(self):
        a, b = self.report(101)[:2]
        row = self.report(102)[0]
        changes = [
            (v - u) * (y - x) for u, v, x, y in zip(a[2], a[2][1:], b[2], b[2][1:])
        ]
        self.assertAlmostEqual(
            row[2][-1], 100 * sum(c < 0 for c in changes) / len(changes)
        )
        self.assertFalse(any(row[2][:-1]))
        match, valid, *pairs = self.report(104)
        self.assertEqual(valid[2][-1], len(pairs) // 2)
        self.assertEqual(
            match[2][-1],
            sum(x[2][-1] * y[2][-1] < 0 for x, y in zip(pairs[::2], pairs[1::2])),
        )
        self.assertEqual(self.report(107)[0][2][-1], self.report(139)[2][2][-1])
        self.assertLessEqual(self.report(139)[0][2][-1], self.report(139)[2][2][-1])
        self.assertTrue(0 <= self.report(110)[0][2][-1] <= 100)

    def test_filter_safety(self):
        for i, k in [
            (145, {}),
            (95, {}),
            (45, {}),
            (141, {"group": 10000}),
            (8, {"items": "income"}),
            (104, {"items2": "c11211"}),
            (108, {"pattern": "******"}),
            (108, {"provinces": 32}),
            (71, {"month": 0}),
            (134, {"payment": -1}),
            (132, {"shock": "nan"}),
            (108, {"years": "1403,1404"}),
        ]:
            with self.assertRaises(ValueError):
                self.report(i, **k)
        self.assertEqual(self.report(136, years="1403,1404")[0][2][-1], 0)
        self.assertIsNone(self.report(136, years="1403,1404")[-1][2][-1])
        self.assertIsNotNone(self.report(8, items="c45111")[0][2][-1])
        self.assertIn(
            "خانوار", self.report(95, years=1404, provinces=15, deciles=1)[0][1]
        )
