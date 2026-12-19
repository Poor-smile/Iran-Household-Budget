"""Verify the downloadable CPI series, independently of the dashboard API."""

import codecs
import csv
import json
import math
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from scripts import build_cpi


ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "dashboard" / "public"
INPUT = ROOT / "temp" / "cpi" / "cpi.xlsx"


class ConsumerPriceIndexTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = json.loads((PUBLIC / "cpi.json").read_text(encoding="utf-8"))
        cls.monthly = cls.data["monthly"]
        cls.annual = cls.data["annual"]

    def test_calendar_and_base(self):
        self.assertEqual(self.data["source"], "https://irdatahub.com/cpi/groups/")
        self.assertEqual([r["year"] for r in self.annual], list(range(1390, 1405)))
        self.assertEqual(
            [(r["year"], r["month"]) for r in self.monthly],
            [(1390 + i // 12, 1 + i % 12) for i in range(188)],
        )
        self.assertEqual(self.annual[10]["index"], 100)
        self.assertTrue(
            all(r["index"] > 0 and math.isfinite(r["index"]) for r in self.monthly)
        )
        self.assertEqual(self.monthly[0]["index"], 10.8551)
        self.assertEqual(
            self.monthly[183],
            dict(
                year=1405,
                month=4,
                index=676.8955,
                mom=3.1272,
                yoy=87.9029,
                rate=66.0355,
            ),
        )

    def test_monthly_bulletins(self):
        self.assertEqual(len(self.data["releases1405"]), 4)
        self.assertEqual(self.monthly[184]["yoy"], 89.0)
        self.assertEqual(
            self.monthly[-1],
            dict(year=1405, month=8, index=797.5, mom=4.7, yoy=91.0, rate=80.1),
        )

    def test_monthly_rates(self):
        levels = [r["index"] for r in self.monthly]
        for i, row in enumerate(self.monthly):
            for key, lag in (("mom", 1), ("yoy", 12), ("rate", 23)):
                with self.subTest(month=i, series=key):
                    if i < lag:
                        self.assertIsNone(row[key])
                        continue
                    if key == "rate":
                        current = sum(levels[i - 11 : i + 1])
                        previous = sum(levels[i - 23 : i - 11])
                    else:
                        current, previous = levels[i], levels[i - lag]
                    self.assertAlmostEqual(
                        row[key],
                        100 * (current - previous) / previous,
                        delta=0.07 if i >= 184 else 0.001,
                    )
        self.assertEqual(self.monthly[179]["rate"], 50.6161)

    def test_complete_years(self):
        self.assertIsNone(self.annual[0]["rate"])
        for i, row in enumerate(self.annual):
            months = [m for m in self.monthly if m["year"] == row["year"]]
            self.assertEqual(len(months), 12)
            self.assertAlmostEqual(
                row["index"], sum(m["index"] for m in months) / 12, places=11
            )
            if i:
                ratio = row["index"] / self.annual[i - 1]["index"]
                self.assertAlmostEqual(row["rate"], 100 * (ratio - 1), places=11)
                self.assertAlmostEqual(row["rate"], months[-1]["rate"], delta=0.001)
        self.assertAlmostEqual(self.annual[-1]["index"], 409.181775, places=9)

    def test_downloads(self):
        for period, fields in (
            ("annual", ("year", "index", "rate")),
            ("monthly", ("year", "month", "index", "mom", "yoy", "rate")),
        ):
            file = PUBLIC / f"cpi-{period}.csv"
            self.assertTrue(file.read_bytes().startswith(codecs.BOM_UTF8))
            with file.open(encoding="utf-8-sig", newline="") as stream:
                header, *rows = csv.reader(stream)
            self.assertEqual(len(header), len(fields))
            self.assertTrue(
                all(any("آ" <= ch <= "ی" for ch in title) for title in header)
            )
            self.assertEqual(len(rows), len(self.data[period]))
            for row, values in zip(rows, self.data[period]):
                self.assertEqual(
                    [float(v) if v else None for v in row], [values[k] for k in fields]
                )

    def test_reject_invalid_rates(self):
        for i, key, value in [(0, "mom", 0), (25, "yoy", None), (180, "rate", 0)]:
            broken = [r.copy() for r in self.monthly]
            broken[i][key] = value
            with self.assertRaises(ValueError):
                build_cpi.calculate(broken)

    @unittest.skipUnless(INPUT.is_file(), "Original workbook not present")
    def test_rebuild_from_source(self):
        actual = build_cpi.extract(INPUT)
        self.assertEqual(actual, self.data)
        with TemporaryDirectory() as tmp:
            build_cpi.write(actual, Path(tmp))
            for file in ("cpi.json", "cpi-annual.csv", "cpi-monthly.csv"):
                self.assertEqual(
                    (Path(tmp) / file).read_bytes(), (PUBLIC / file).read_bytes()
                )


if __name__ == "__main__":
    unittest.main()
