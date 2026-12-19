"""Reconcile the four H04 baskets and verify privacy on the local aggregates."""

import unittest
from math import fsum

if __package__:
    from . import backend, trends
else:
    import backend
    import trends


BASKETS = ("housing", "water_services", "energy", "energy_fees")
IDS = ",".join(BASKETS)
AVAILABLE = all(
    (trends.DIR / f"{name}.sqlite").is_file()
    for name in ("items", "survey", "earnings")
)


@unittest.skipUnless(AVAILABLE, "Build all local aggregate databases first")
class HousingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.cat = trends.catalog(backend.EXPENSE_LABELS, backend.SOURCE_LABELS)
        cls.index = {r["id"]: r for r in cls.cat["items"]}

    def series(self, items, filters=""):
        result = trends.query(f"items={items}&{filters}", self.cat)
        return {s["id"]: s["points"] for s in result["series"]}

    def test_rollups_match_trends_and_mask_unavailable_values(self):
        national = self.series(IDS, "split=item&years=all")
        lookup = {
            (key, p["year"]): p["value"]
            for key, points in national.items()
            for p in points
        }
        for row in backend.payload(rollups=True)["rows"]:
            if row["year"] == 1404:
                self.assertTrue(all(row[key] is None for key in BASKETS))
                continue
            if row["area"] == row["province"] == row["decile"] == "all":
                for key in BASKETS:
                    self.assertAlmostEqual(
                        row[key] / 10, lookup[key, row["year"]], delta=0.00001
                    )
            if all(row[k] is not None for k in BASKETS):
                self.assertAlmostEqual(
                    sum(row[k] for k in BASKETS), row["expense"][3], delta=0.0001
                )

    def test_partition_and_labels(self):
        codes = set(self.index["h04"]["children"])
        self.assertEqual(self.index["h04"]["label"], "جمع اصلی H04 (بدون تفکیک)")
        expected = {
            "housing": {c for c in codes if c.startswith(("c41", "c42", "c43"))},
            "water_services": {c for c in codes if c.startswith("c44")},
            "energy": set(
                "c45111 c45211 c45212 c45311 c45312 c45313 c45314 c45411 c45412 c45413 c45414".split()
            ),
            "energy_fees": {"c45113", "c45213"},
        }
        self.assertEqual(set.union(*expected.values()), codes)
        self.assertEqual(sum(map(len, expected.values())), len(codes))
        for key in BASKETS:
            basket = self.index[key]
            self.assertEqual(basket["kind"], "basket")
            self.assertEqual((basket["first"], basket["last"]), (1390, 1403))
            self.assertCountEqual(basket["children"], expected[key])
            for c in basket["children"]:
                self.assertEqual(self.index[c]["group"], basket["label"])

    def test_overlap_with_totals_and_components(self):
        trends.parse("items=" + IDS, self.cat)
        for key in BASKETS:
            for other in ["h04", "net", "gross", *self.index[key]["children"]]:
                with self.subTest(key=key, other=other):
                    pair = f"items={key},{other}"
                    with self.assertRaisesRegex(ValueError, "هم‌پوشانی"):
                        trends.parse(pair, self.cat)
                    trends.parse(pair + "&split=item", self.cat)

    def test_national_totals_every_year(self):
        results = self.series("h04," + IDS, "split=item")
        sums = self.series(IDS)["all"]
        self.assertEqual([p["year"] for p in sums], list(range(1390, 1405)))
        for i, main in enumerate(results["h04"]):
            with self.subTest(year=main["year"]):
                self.assertGreater(main["value"], 0)
                parts = [results[k][i] for k in BASKETS]
                if main["year"] == 1404:
                    for point in [*parts, sums[i]]:
                        self.assertIsNone(point["value"])
                        self.assertTrue(point["reason"])
                    continue
                self.assertAlmostEqual(
                    fsum(p["value"] for p in parts), main["value"], delta=1e-6
                )
                self.assertAlmostEqual(sums[i]["value"], main["value"], delta=1e-6)
                self.assertTrue(all(p["reporters"] is None for p in parts))

    def test_strict_custom_basket_and_named_housing(self):
        # In 1398 only 39 of 42 housing codes were observed nationally.
        ids = ",".join(self.index["housing"]["children"])
        strict = self.series(ids, "years=1398")["all"][0]
        available = self.series(ids, "years=1398&coverage=available")["all"][0]
        named = self.series("housing", "years=1398")["all"][0]
        self.assertIsNone(strict["value"])
        self.assertIn("۳۹", named["reason"])
        self.assertAlmostEqual(named["value"], available["value"], delta=1e-6)

    def test_energy_history_and_item_filters(self):
        previous = self.series(",".join(self.index["energy"]["children"]))["all"]
        energy = self.series("energy")["all"]
        self.assertEqual([p["value"] for p in previous], [p["value"] for p in energy])
        self.assertAlmostEqual(energy[-2]["value"], 2219801.593488099, places=6)
        filters = "years=1403&areas=Urban&provinces=18&split=item"
        for mode in ("metric=share", "basis=person"):
            result = self.series("h04," + IDS, filters + "&" + mode)
            self.assertAlmostEqual(
                fsum(result[k][0]["value"] for k in BASKETS),
                result["h04"][0]["value"],
                delta=1e-6,
            )

    def test_small_sample_and_few_reporters(self):
        result = self.series(
            IDS, "years=1403&areas=Urban&provinces=20&deciles=10&split=item"
        )
        for k in BASKETS:
            point = result[k][0]
            self.assertIsNone(point["value"])
            self.assertIsNone(point["n"])
        hidden = self.series(
            "energy_fees", "years=1403&areas=Rural&provinces=0&deciles=5"
        )["all"][0]
        self.assertGreater(hidden["n"], 30)
        self.assertIsNone(hidden["value"])
        self.assertIsNone(hidden["reporters"])
        self.assertIn("گزارش", hidden["reason"])
        limited = self.series("energy_fees", "years=1403&areas=Urban&provinces=18")[
            "all"
        ][0]
        self.assertGreater(limited["value"], 0)
        self.assertIn("۳۰", limited["reason"])


if __name__ == "__main__":
    unittest.main()
