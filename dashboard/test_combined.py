"""Reconcile the six public series against aggregate SQL and the trends API."""

import json
import unittest
from contextlib import closing
from math import isclose
from urllib.parse import urlencode

if __package__:
    from . import backend, combined, trends
else:
    import backend
    import combined
    import trends


HAS_DATA = all(
    (trends.DIR / f"{name}.sqlite").is_file()
    for name in ("items", "survey", "earnings")
)


@unittest.skipUnless(HAS_DATA, "Build all local aggregates first")
class CombinedTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.cat = trends.catalog(backend.EXPENSE_LABELS, backend.SOURCE_LABELS)
        cls.index = {r["id"]: r for r in cls.cat["items"]}

    def result(self, items, **flags):
        result = combined.query(urlencode(dict(items=items, **flags)), self.cat)
        json.dumps(result, allow_nan=False)
        self.assertEqual(set(result), {"years", "series"})
        for series in result["series"]:
            self.assertEqual(set(series), {"id", "label", "income", "points"})
            self.assertIsInstance(series["income"], bool)
            self.assertEqual([p["year"] for p in series["points"]], result["years"])
            for point in series["points"]:
                self.assertEqual(set(point), {"year", "values", "note", "small"})
                self.assertIsInstance(point["small"], bool)
                self.assertIsInstance(point["note"], str)
                self.assertEqual(len(point["values"]), 6)
                if None in point["values"] or point["small"]:
                    self.assertTrue(point["note"])
        return result

    def point(self, items, **flags):
        return self.result(items, **flags)["series"][0]["points"][0]

    def reference(self, items, metric="cost", **flags):
        query = urlencode(dict(items=items, metric=metric, **flags))
        return {
            row["id"]: [p["value"] for p in row["points"]]
            for row in trends.query(query, self.cat)["series"]
        }

    def close(self, a, b):
        if a is None or b is None:
            self.assertIs(a, b)
        else:
            self.assertTrue(isclose(a, b, rel_tol=1e-12, abs_tol=1e-10), (a, b))

    def test_ilam_urban_annual_meat(self):
        years = list(range(1394, 1404))
        result = self.result(
            "c11211",
            years=",".join(map(str, years)),
            provinces=16,
            areas="Urban",
            deciles="1,2,3,4,5,6,7",
            basis="household",
            split="none",
        )
        self.assertEqual(result["years"], years)
        self.assertEqual(result["series"][0]["id"], "all")
        with (
            closing(trends.connect("survey")) as survey,
            closing(trends.connect("items")) as items,
        ):
            for p in result["series"][0]["points"]:
                where = (
                    "year=? AND province=16 AND area='Urban' AND decile BETWEEN 1 AND 7"
                )
                year = (p["year"],)
                inc, net, w, wi = survey.execute(
                    f"SELECT SUM(income*wi),SUM(net*w),SUM(w),SUM(wi) FROM cells WHERE {where}",
                    year,
                ).fetchone()
                cost, kilos = items.execute(
                    f"SELECT SUM(cost),SUM(qty) FROM items WHERE code=11211 AND {where}",
                    year,
                ).fetchone()
                expected = [
                    inc / wi / 10,
                    net / w / 10,
                    cost / net * 100,
                    kilos / w,
                    cost / w / 10,
                    cost / kilos / 10,
                ]
                for value, reference in zip(p["values"], expected):
                    self.close(value, reference)
                self.assertFalse(p["small"])

    def test_search_all_matches_explicit_series(self):
        flags = dict(years="1403,1399,1394", split="item")
        result = self.result("all", **flags)
        self.assertEqual(result["years"], [1394, 1403])
        series = {s["id"]: s for s in result["series"]}
        self.assertEqual(set(series), set(self.index))
        ids = "income,net,gross,s01,energy,c11211,c11233,h04,DARAMAD11,Cash_Aid"
        for s in self.result(ids, **flags)["series"]:
            self.assertEqual(s, series[s["id"]])
        for key, s in series.items():
            self.assertEqual(s["income"], self.index[key]["kind"] == "income")
            for p in s["points"]:
                inc, net, share, kilos, amount, unit = p["values"]
                if self.index[key]["unit"] != "kg":
                    self.assertIsNone(kilos)
                    self.assertIsNone(unit)
                if share is not None:
                    self.close(share, amount * 100 / (inc if s["income"] else net))
                if unit is not None:
                    self.close(unit * kilos, amount)

    def test_splits_per_person(self):
        ids = "c11211,c11212"
        for split in ("province", "area", "decile", "item"):
            opts = dict(years="1394,1403", split=split, basis="person")
            result = self.result(ids, **opts)
            amount = self.reference(ids, **opts)
            share = self.reference(ids, "share", **opts)
            kilos = self.reference(ids, "quantity", **opts)
            context = dict(opts, split="none") if split == "item" else opts
            inc = self.reference("income", **context)
            net = self.reference("net", **context)
            for s in result["series"]:
                k = s["id"]
                g = "all" if split == "item" else k
                for i, p in enumerate(s["points"]):
                    test = [
                        inc[g][i],
                        net[g][i],
                        share[k][i],
                        kilos[k][i],
                        amount[k][i],
                    ]
                    for actual, expected in zip(p["values"], test):
                        self.close(actual, expected)

    def test_partial_quantity_and_mixed_units(self):
        for codes in ("c11652", "c11652,c11211"):
            p = self.point(codes, years=1395)
            self.assertGreater(p["values"][3], 0)
            self.assertGreater(p["values"][4], 0)
            self.assertIsNone(p["values"][5])
            self.assertIn("پوشش", p["note"])
        mixed = self.point("c11211,energy", years=1403)["values"]
        self.assertIsNone(mixed[3])
        self.assertIsNone(mixed[5])
        self.assertGreater(mixed[4], 0)

    def test_small_samples_and_coverage(self):
        p = self.point("c11211", years=1403, areas="Urban", provinces=20, deciles=10)
        self.assertEqual(p["values"], [None] * 6)
        self.assertTrue(p["small"])
        rare = self.point("c11233", years=1403, areas="Rural", provinces=0, deciles=4)
        self.assertTrue(rare["small"])
        self.assertEqual(rare["values"][2:], [None] * 4)
        small = self.point(
            "c11212", years=1395, provinces=16, areas="Urban", deciles="1,2,3,4,5,6,7"
        )
        self.assertTrue(small["small"])
        self.assertGreater(small["values"][4], 0)
        for key, year in (("c11211", 1404), ("c11233,c11319", 1403), ("energy", 1404)):
            self.assertEqual(self.point(key, years=year)["values"][2:], [None] * 4)

    def test_income_sign_and_denominators(self):
        flags = dict(years=1397, areas="Rural", provinces=14, deciles=1)
        inc, _, share, _, amount, _ = self.point("s03", **flags)["values"]
        self.assertLess(amount, 0)
        self.close(share, amount * 100 / inc)
        self.close(share, self.reference("s03", "share", **flags)["all"][0])
        p = self.point("income", years=1403, areas="Urban", provinces=2, deciles=1)
        self.assertIn("مخرج درآمد", p["note"])
        self.close(p["values"][2], 100)
        for key in ("gross", "DARAMAD03", "DARAMAD06", "DARAMAD15"):
            values = self.point(key, years=1404)["values"]
            self.assertIsNotNone(values[4])
            self.assertIsNone(values[2])

    def test_nonpositive_net_does_not_hide_income_or_cost(self):
        opts = dict(years=1402, areas="Rural", provinces=19, deciles=1)
        p = self.point("h01", **opts)
        self.assertLess(p["values"][1], 0)
        self.assertGreater(p["values"][4], 0)
        self.assertIsNone(p["values"][2])
        self.assertIn("مخرج سهم", p["note"])
        income = self.point("s04", **opts)
        self.close(
            income["values"][2], self.reference("s04", "share", **opts)["all"][0]
        )

    def test_grid_matches_individual_queries_and_suppression(self):
        expected = [f"{p}:{d}" for p in range(31) for d in range(1, 11)]
        for items, years, areas, basis, checks in (
            (
                "c11112,c11111,c11115,c11113,c11114,c11116",
                "1403,1394",
                "all",
                "household",
                ("0:1", "15:5", "15:7", "30:10"),
            ),
            ("c11652,c11211", "1395,1403", "Urban", "person", ("20:10", "23:10")),
            ("s03", "1397,1404", "Rural", "household", ("14:1", "19:1")),
            ("c11211", "1403,1404", "Urban", "household", ("2:1", "20:10")),
        ):
            flags = dict(years=years, areas=areas, basis=basis)
            grid = self.result(items, split="grid", **flags)
            self.assertEqual(grid["years"], sorted(map(int, years.split(","))))
            self.assertEqual([s["id"] for s in grid["series"]], expected)
            rows = {s["id"]: s for s in grid["series"]}
            for key in checks:
                with self.subTest(items=items, key=key):
                    province, decile = key.split(":")
                    direct = self.result(
                        items, split="none", provinces=province, deciles=decile, **flags
                    )["series"][0]
                    self.assertEqual(rows[key]["points"], direct["points"])
                    self.assertEqual(rows[key]["income"], direct["income"])
            if items == "c11211":
                suppressed = rows["20:10"]["points"][0]
                self.assertTrue(suppressed["small"])
                self.assertEqual(suppressed["values"], [None] * 6)
                self.assertTrue(
                    all(
                        s["points"][1]["values"][2:] == [None] * 4
                        for s in rows.values()
                    )
                )

    def test_grid_requires_one_valid_basket_two_years_and_all_cells(self):
        for args in (
            "items=all&years=1394,1403",
            "years=1394,1403",
            "items=energy,h04&years=1394,1403",
            "items=net,income&years=1394,1403",
            "items=net",
            "items=net&years=1403",
            "items=net&years=1394,1395,1403",
            "items=net&years=1394,1403&areas=Rural,Urban",
            "items=net&years=1394,1403&provinces=15",
            "items=net&years=1394,1403&deciles=1,2",
        ):
            with self.subTest(args=args), self.assertRaises(ValueError):
                combined.query("split=grid&" + args, self.cat)

    def test_invalid_queries(self):
        over_limit = ",".join(list(self.index)[:101])
        for q in (
            "items=all",
            "items=all&split=province",
            "items=all&split=item&years=1403",
            "items=energy,h04",
            "items=income,net",
            "items=c11211,c11211",
            "items=net&items=income",
            "items=bad",
            "items=net&metric=share",
            "basis=x",
            "areas=urban",
            "years=1405",
            "split=item&items=" + over_limit,
        ):
            with self.subTest(q=q), self.assertRaises(ValueError):
                combined.query(q, self.cat)


if __name__ == "__main__":
    unittest.main()
