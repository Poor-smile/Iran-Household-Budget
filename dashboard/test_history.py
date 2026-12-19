"""Reconcile the published urban and rural series. See README.md for sources."""

import unittest

from dashboard import backend

# Annual means in thousands of IRR. Urban net, income, then rural net, income.
REFERENCE = {
    1390: (132716, 130301, 83973, 79727),
    1391: (164281, 167241, 108188, 101281),
    1392: (205982, 204549, 129560, 121091),
    1393: (234865, 241318, 138528, 139051),
    1394: (262397, 278872, 146983, 161038),
    1395: (284820, 317210, 156907, 176866),
    1396: (329525, 366848, 178670, 201842),
    1397: (393227, 434905, 214472, 233114),
    1398: (474379, 541007, 261006, 297022),
    1399: (621392, 746764, 340679, 420470),
    1400: (925017, 1124217, 519119, 637132),
    1401: (1371460, 1669641, 788594, 986383),
    1402: (2065250, 2569372, 1106590, 1492926),
    1403: (2693478, 3431639, 1446822, 2013980),
    1404: (3919427, 4846105, 2203738, 2971074),
}


@unittest.skipUnless(backend.DATABASE.is_file(), "Local aggregate database required")
class HistoricalTests(unittest.TestCase):
    def test_published_area_means(self):
        rows = backend.payload(rollups=True)["rows"]
        selected = {
            (r["year"], r["area"]): r
            for r in rows
            if r["province"] == r["decile"] == "all" and r["area"] != "all"
        }
        for year in {r["year"] for r in rows}:
            for i, area in enumerate(("Urban", "Rural")):
                row = selected[year, area]
                for j, field in enumerate(("net", "income")):
                    with self.subTest(year=year, area=area, metric=field):
                        expected = REFERENCE[year][2 * i + j]
                        self.assertLess(abs(row[field] / 1000 / expected - 1), 0.0002)
