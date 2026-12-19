"""Numerical and disclosure checks on local, aggregated survey databases only."""

import json
import math
import unittest
from pathlib import Path

if __package__:
    from . import trends, report_economy as econ
else:
    import trends
    import report_economy as econ


ROOT = Path(__file__).parent
INDEX = {
    x["year"]: x["index"]
    for x in json.loads((ROOT / "public/cpi.json").read_text(encoding="utf-8"))[
        "annual"
    ]
}


def report(rid, years=(1402, 1403), **options):
    q = dict(
        id=rid,
        years=list(years),
        price=1403,
        cpi=INDEX,
        items=["c11211", "c11212"],
        items2=["c11111", "c11112"],
        areas=["Urban", "Rural"],
        provinces=list(range(31)),
        deciles=list(range(1, 11)),
        basis="household",
        payment=300000,
        rounds=12,
        shock=10,
    )
    q.update(options)
    q["factors"] = {
        y: INDEX[q["price"]] / INDEX[y] / 10 if q["price"] else 0.1 for y in years
    }
    return econ.compute(q)


def values(rid, *args, **kwargs):
    return [r[2] for r in report(rid, *args, **kwargs)["rows"]]


class Rules(unittest.TestCase):
    def test_denominators_and_negative_values(self):
        self.assertIsNone(econ._ratio(1, 0))
        self.assertIsNone(econ._ratio(1, -10))
        self.assertEqual(econ._ratio(-10, 50), -20)
        self.assertIsNone(econ._growth(-1, 30))
        self.assertEqual(econ._growth(0, 30), -100)
        self.assertIsNone(econ._growth(0, 0))

    def test_suppression_before_calculation(self):
        s = econ._Year(
            1403,
            dict(n=4, ni=4, w=10, wi=10, net=900000000, income=-200000000),
            0.1,
            {1: (100, 1, 4, 4), 2: (200, 2, 4, 4)},
            set(),
            {},
        )
        self.assertIsNone(s.money("net"))
        self.assertIsNone(s.money("income"))
        s.row["n"] = 30
        self.assertEqual(s.money("net"), 9000000)
        self.assertIsNone(s.money("income"))
        self.assertIsNone(s.basket([1, 2]))
        s.items[1] = (100, 1, 5, 5)
        self.assertAlmostEqual(s.basket([1, 2]), 3)
        self.assertTrue(any("سی خانوار" in w for w in s.warnings))
        s.items[1] = (100, 1, 7, 5)
        self.assertIsNone(s.basket([1, 2], qty=True))
        s.row["ni"] = 29
        self.assertEqual(s.money("income"), -2000000)
        self.assertIsNone(s.share("income", "income"))


@unittest.skipUnless(
    all(
        (trends.DIR / (name + ".sqlite")).exists()
        for name in ("items", "earnings", "survey")
    ),
    "Local weighted databases required",
)
class Aggregates(unittest.TestCase):
    def test_endpoint_reports_exclude_intermediate_observations(self):
        for rid in (2, 3, 111, 112, 113, 114, 133):
            with self.subTest(report=rid):
                result = values(rid, [1401, 1402, 1403])
                self.assertTrue(all(row[1] is None for row in result))

    def test_every_active_report_has_measures(self):
        self.assertEqual(len(econ.IDS), 54)
        self.assertIn(50, econ.MISSING)
        for rid in sorted(econ.IDS):
            with self.subTest(rid=rid):
                result = report(rid)
                self.assertTrue(result["note"])
                self.assertTrue(result["rows"])
                self.assertIsNotNone(result["rows"][0][2][-1])
                for label, unit, series in result["rows"]:
                    self.assertTrue(label and unit)
                    self.assertEqual(len(series), 2)
                    self.assertTrue(all(x is None or math.isfinite(x) for x in series))
                json.dumps(result, allow_nan=False)

    def test_income_and_expenditure_reconcile(self):
        years = [1402, 1403, 1404]
        for rid, step in [(21, 1), (31, 2)]:
            for amounts in zip(*values(rid, years)[::step]):
                self.assertAlmostEqual(sum(amounts), 100, places=7)
        for rid in (111, 112):
            result = values(rid, years)
            self.assertTrue(all(r[:2] == [None, None] for r in result))
            self.assertTrue(
                math.isclose(
                    sum(row[-1] for row in result[:-1]), result[-1][-1], rel_tol=1e-8
                )
            )
        wages = values(11, years)[0]
        for reference, parts in zip(wages, zip(*values(12, years)[::2])):
            self.assertAlmostEqual(sum(parts), reference, places=7)

    def test_annual_reference_and_summary_coverage(self):
        self.assertAlmostEqual(values(41)[1][-1], 95664349.457578, places=3)
        self.assertAlmostEqual(values(46)[1][-1], 2219801.593488, places=3)
        self.assertAlmostEqual(values(48)[1][-1], 1486117.844345, places=3)
        self.assertAlmostEqual(values(49)[0][-1], 6945.10277, places=3)
        for rid in (16, 17, 18, 19, 20, 25, 32, 37, 41, 46, 63, 132, 133):
            self.assertIsNone(values(rid, [1403, 1404])[0][-1], rid)
        self.assertIsNotNone(values(13, [1404])[0][0])
        self.assertIsNotNone(values(54, [1404])[0][0])

    def test_areas_deciles_years_and_basket_weights(self):
        area = dict(provinces=[16], areas=["Urban"], deciles=list(range(1, 8)))
        self.assertAlmostEqual(values(33, [1394], **area)[0][0], 3.17043867, places=6)
        self.assertAlmostEqual(values(33, [1403], **area)[0][0], 7.53702243, places=6)
        self.assertAlmostEqual(sum(r[0] for r in values(63, [1403], **area)), 100)
        self.assertAlmostEqual(
            values(37, [1403], provinces=[15])[0][0], 13.301462, places=5
        )
        with self.assertRaises(ValueError):
            report(33, items2=["c11212"])
        with self.assertRaises(ValueError):
            report(63, items=["c45111"])
        self.assertIsNone(
            values(63, [1403], items=["c11213"], areas=["Rural"], provinces=[15])[0][0]
        )

    def test_counterfactuals(self):
        self.assertAlmostEqual(values(131)[0][-1], 300000 * INDEX[1403] / INDEX[1402])
        shock, spent = values(132, shock=-20)
        self.assertAlmostEqual(shock[-1], -0.2 * spent[-1])
        self.assertEqual(values(132, shock=0)[0], [0, 0])
        self.assertAlmostEqual(values(134)[0][-1], 28200184 * 300000 * 12, delta=1)
        full = values(133)[0][-1]
        self.assertAlmostEqual(
            full, sum(values(133, items=[k])[0][-1] for k in ("c11211", "c11212"))
        )
        self.assertIsNone(values(114, [1403])[0][0])

    def test_decile_shares_are_weighted_ratios(self):
        from contextlib import closing

        with closing(trends.connect("survey")) as db:
            for rid, num, den, w in [
                (27, "s04", "income", "wi"),
                (54, "h10", "net", "w"),
            ]:
                r = report(rid, years=[1404])
                parts = [v[0] for label, unit, v in r["rows"] if "در دهک" in label]
                self.assertEqual(len(parts), 10)
                sql = f"select sum({num}*{w}),sum({den}*{w}) from cells where year=1404 group by decile order by decile"
                raw = db.execute(sql).fetchall()
                for val, (x, y) in zip(parts, raw):
                    self.assertAlmostEqual(val, 100 * x / y)
                self.assertAlmostEqual(
                    r["rows"][0][2][0],
                    100 * sum(x for x, y in raw) / sum(y for x, y in raw),
                )
                self.assertNotAlmostEqual(sum(parts) / 10, r["rows"][0][2][0], places=5)
        for rid in (27, 54):
            sparse = report(rid, years=[1403], provinces=[8], areas=["Urban"])
            self.assertIsNone(sparse["rows"][-1][2][0])
            self.assertTrue(any("دهک ۱۰" in warning for warning in sparse["warnings"]))


if __name__ == "__main__":
    unittest.main()
