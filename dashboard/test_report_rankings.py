"""Independent annual top-three checks on aggregate tables and artificial ties."""

import json
import unittest
from contextlib import closing
from math import fsum

from dashboard import backend as b, report_economy as economy, report_engine as engine


class RankRules(unittest.TestCase):
    def setUp(self):
        # The largest amount is suppressed. Two ties straddle positions 1 and 3.
        items = {
            11115: (90, None, 4, 0),
            11114: (15, None, 40, 0),
            11113: (15, None, 10, 0),
            11112: (20, None, 40, 0),
            11111: (20, None, 40, 0),
        }
        self.year = economy._Year(
            1403,
            dict(n=80, net=200, w=25),
            0.1,
            items,
            {(1403, code): "قلم " + str(code) for code in items},
            {},
        )

    def test_tied_items_and_suppression(self):
        ranking = economy._ranking(self.year, groups=False)
        self.assertEqual(
            [x["code"] for x in ranking["entries"]], ["c11111", "c11112", "c11113"]
        )
        self.assertEqual([x["share"] for x in ranking["entries"]], [10, 10, 7.5])
        self.assertAlmostEqual(ranking["total"], 27.5)
        self.assertEqual(len(ranking["ties"]), 2)
        self.assertIn("c11114", ranking["ties"][1])
        self.assertNotIn("11115", str(ranking))
        self.assertTrue(any("سی گزارش‌دهنده" in w for w in self.year.warnings))

    def test_groups_sorted_before_rounding(self):
        self.year.row.update({k: 1.0 for k in economy.H})
        self.year.row.update(h01=15, h02=15, h04=15.000002, h06=15.000001)
        ranking = economy._ranking(self.year, groups=True)
        self.assertEqual([x["code"] for x in ranking["entries"]], ["h04", "h06", "h01"])
        self.assertEqual(len(ranking["ties"]), 1)
        self.assertIn("h02", ranking["ties"][0])
        self.assertAlmostEqual(ranking["total"], 22.5000015)

    def test_gaps_invalid_denominator_and_small_cells(self):
        for n, net in [(80, 0), (80, -12), (4, 200), (80, None)]:
            self.year.row.update(n=n, net=net)
            self.assertEqual(
                economy._ranking(self.year, groups=False),
                dict(year=1403, total=None, entries=[], ties=[]),
            )
        self.year.row.update(n=80, net=200)
        for c in [11114, 11113]:
            del self.year.items[c]
        self.assertEqual(economy._ranking(self.year, groups=False)["entries"], [])
        self.assertEqual(economy._ranking(self.year, groups=True)["entries"], [])

    def test_protocol_rejects_bad_codes_and_total(self):
        r = economy._ranking(self.year, groups=False)
        q = {
            "id": 32,
            "years": [1403],
            "cat": {
                "items": [dict(kind="item", id="c" + str(c)) for c in self.year.items]
            },
        }
        r["entries"][0]["private"] = 123
        self.assertNotIn("private", str(engine._rankings(q, [r], [r["total"]])))
        with self.assertRaises(RuntimeError):
            engine._rankings(q, [r], [27.6])
        r["entries"][0]["code"] = "private"
        with self.assertRaises(RuntimeError):
            engine._rankings(q, [r], [r["total"]])


@unittest.skipUnless(
    all(
        (b.trends.DIR / (k + ".sqlite")).exists()
        for k in ["survey", "items", "earnings"]
    ),
    "Local aggregates required",
)
class WeightedRankings(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.cat = b.trends.catalog(b.EXPENSE_LABELS, b.SOURCE_LABELS)

    def test_item_rankings_by_year_and_multifilter(self):
        filters = "area='Urban' AND province IN (15,16) AND decile IN (1,4,8)"
        query = "id=32&years=1402,1403,1404&areas=Urban&provinces=15,16&deciles=1,4,8"
        data = engine.request(query, self.cat)
        with (
            closing(b.trends.connect("survey")) as survey,
            closing(b.trends.connect("items")) as items,
        ):
            for index, year in enumerate((1402, 1403)):
                annual = data["rankings"][index]
                self.assertEqual(annual["year"], year)
                net = fsum(
                    total * w
                    for total, w in survey.execute(
                        "SELECT net,w FROM cells WHERE year=? AND " + filters, (year,)
                    )
                )
                top = items.execute(
                    """SELECT code,label,SUM(cost) FROM items JOIN item_years USING(year,code)
                       WHERE year=? AND """
                    + filters
                    + " GROUP BY code,label HAVING SUM(reporters)>=5 ORDER BY SUM(cost) DESC,code LIMIT 3",
                    (year,),
                ).fetchall()
                self.assertEqual(len(annual["entries"]), 3)
                for pos, (entry, (code, label, amount)) in enumerate(
                    zip(annual["entries"], top, strict=True), 1
                ):
                    self.assertEqual(set(entry), {"rank", "code", "label", "share"})
                    self.assertEqual(
                        (entry["rank"], entry["code"], entry["label"]),
                        (pos, "c" + str(code), label),
                    )
                    self.assertAlmostEqual(entry["share"], 100 * amount / net)
                    self.assertEqual(data["rows"][pos][2][index], entry["share"])
                self.assertAlmostEqual(
                    annual["total"], 100 * fsum(row[2] for row in top) / net
                )
                self.assertEqual(data["rows"][0][2][index], annual["total"])
        self.assertEqual(
            data["rankings"][2], dict(year=1404, total=None, entries=[], ties=[])
        )
        self.assertTrue(any("۱۴۰۴" in msg for msg in data["warnings"]))
        self.assertEqual(
            data["rankings"],
            engine.request(query + "&price=1390", self.cat)["rankings"],
        )
        json.dumps(data, allow_nan=False)

    def test_group_rankings_reconcile_with_full_budget(self):
        full = engine.request("id=31&years=1403,1404", self.cat)
        self.assertNotIn("rankings", full)
        data = engine.request("id=35&years=1403,1404", self.cat)
        for i, ranking in enumerate(data["rankings"]):
            amounts = [row[2][i] for row in full["rows"][::2]]
            self.assertAlmostEqual(fsum(amounts), 100)
            leaders = sorted(range(len(amounts)), key=lambda j: -amounts[j])[:3]
            self.assertEqual(
                [e["code"] for e in ranking["entries"]],
                [f"h{j + 1:02}" for j in leaders],
            )
            for entry, j in zip(ranking["entries"], leaders, strict=True):
                self.assertAlmostEqual(entry["share"], amounts[j])
            self.assertAlmostEqual(ranking["total"], fsum(amounts[j] for j in leaders))
            self.assertEqual(ranking["total"], data["rows"][0][2][i])
        self.assertAlmostEqual(data["rankings"][1]["total"], 77.89888112760607)


if __name__ == "__main__":
    unittest.main()
