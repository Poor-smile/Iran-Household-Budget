"""Statistical disclosure checks for public-mode report computations."""

import json
import os
from pathlib import Path
import subprocess
import sys
import unittest
from unittest.mock import patch

import numpy as np
import pandas as pd

if __package__:
    from . import report_micro as m
else:
    import report_micro as m


def frame(n):
    a = np.arange(1, n + 1, dtype=float)
    return pd.DataFrame(
        dict(
            net=a * 1_000_000 + 271_828,
            deposit=a * 10_000_000 + 750_000,
            rent=a * 2_000_000 + 333_333,
            income=a * 1_000_000,
            w=1.0,
            area="Urban",
            local=1,
            province=15,
            decile=1,
        )
    )


def sample_report(i, sample, *, public=True, factor=0.1):
    year = 1404 if i == 95 else 1403
    with (
        patch.object(m, "PUBLIC", public),
        patch.object(m, "_frame", return_value=sample),
        patch.object(Path, "is_file", return_value=True),
        patch.object(Path, "stat"),
    ):
        return m.compute(
            dict(
                id=i,
                years=[year],
                price=1403,
                factors={year: factor},
                provinces=[15],
                areas=["Urban", "Rural"],
                deciles=[1],
                items=["c11211", "c11212"],
            )
        )


def values(report):
    return [row[2][0] for row in report["rows"]]


class PublicReports(unittest.TestCase):
    def test_import_settings(self):
        # A fresh process tests the same import-time flags as a worker restart.
        cmd = (
            "from dashboard import report_micro as m;"
            "print(m.PUBLIC, m.DIR.name, m._frame.cache_info().maxsize, "
            "m._basket.cache_info().maxsize)"
        )
        for flag, text in [("1", "True private 1 1"), ("0", "False private 15 4")]:
            env = dict(os.environ, HBSIR_PUBLIC=flag, HBSIR_PRIVATE_MICRO="private")
            output = subprocess.check_output(
                [sys.executable, "-B", "-c", cmd],
                env=env,
                cwd=Path(__file__).resolve().parents[1],
                text=True,
            )
            self.assertEqual(output.strip(), text)

    def test_small_samples_and_tails(self):
        for rid in (96, 97, 129):
            with self.subTest(id=rid):
                result = sample_report(rid, frame(29))
                self.assertTrue(all(x is None for x in values(result)))
                self.assertTrue(result["warnings"])
                self.assertTrue(
                    all(
                        x is not None
                        for x in values(sample_report(rid, frame(29), public=False))
                    )
                )
                for pos in (0, 99):
                    weighted = frame(100)
                    weighted.loc[pos, "w"] = 1_000
                    self.assertTrue(
                        all(x is None for x in values(sample_report(rid, weighted)))
                    )
        self.assertIsNotNone(values(sample_report(96, frame(30)))[0])
        self.assertIsNone(values(sample_report(97, frame(50)))[0])
        self.assertIsNotNone(values(sample_report(97, frame(60)))[0])

    def test_quantiles_rounded_before_deflation(self):
        data = frame(100)
        for rid, expected in {
            96: [5_000_000],
            97: [5_000_000, 2_500_000, 7_500_000, 1_000_000, 9_000_000],
            129: [
                50_100_000,
                10_000_000,
                25_100_000,
                75_100_000,
                5_000_000,
                15_000_000,
            ],
        }.items():
            with self.subTest(id=rid):
                result = sample_report(rid, data)
                self.assertIn("۱۰۰ هزار تومان", result["note"])
                self.assertEqual(values(result)[: len(expected)], expected)
                adjusted = values(sample_report(rid, data, factor=0.173))
                np.testing.assert_allclose(adjusted, np.array(values(result)) * 1.73)
                self.assertNotEqual(
                    values(sample_report(rid, data, public=False))[: len(expected)],
                    expected,
                )

    def test_joint_decile_suppression(self):
        data = frame(90)
        self.assertEqual(values(sample_report(95, data))[2], 0)
        for n in [1, 4, 5, 29, 30]:
            x = data.copy()
            x.loc[: n - 1, "local"] = 2
            result = sample_report(95, x)
            self.assertEqual(all(v is None for v in values(result)), n < 5)
            self.assertEqual(bool(result["warnings"]), n < 30)
            self.assertIn("هر دو میانگین", result["note"])
            self.assertIsNotNone(values(sample_report(95, x, public=False))[2])
        # Same group size is not the same as identical membership.
        x = data.copy()
        x.loc[:1, "local"] = 2
        x.loc[2:3, "decile"] = 2
        self.assertEqual(values(sample_report(95, x)), [None] * 3)
        x.loc[:85, "local"] = 2
        self.assertEqual(values(sample_report(95, x)), [None] * 3)

    def test_rare_basket_component(self):
        facts = pd.DataFrame(
            dict(
                pos=list(range(35)) + [0, 1, 1, 2, 3],
                code=[11211] * 35 + [11212] * 5,
                cost=100,
                qty=2.0,
                method=1,
            )
        )
        with (
            patch.object(m, "_codes", return_value=(11211, 11212)),
            patch.object(m, "_basket", return_value=facts),
        ):
            for rid in [8, 28, 64, 65]:
                result = sample_report(rid, frame(50))
                self.assertTrue(all(x is None for x in values(result)))
                self.assertTrue(result["warnings"])
            self.assertIsNotNone(values(sample_report(8, frame(50), public=False))[0])

    @unittest.skipUnless((m.DIR / "1404.parquet").exists(), "private data unavailable")
    def test_real_default_deciles(self):
        with patch.object(m, "PUBLIC", True):
            result = m.compute(
                dict(
                    id=95,
                    years=[1404],
                    price=1404,
                    factors={1404: 0.1},
                    provinces=[15],
                    areas=["Urban", "Rural"],
                    deciles=[1],
                )
            )
        np.testing.assert_allclose(
            values(result), [95994296.17, 78072204.38, -17922091.79], atol=0.01, rtol=0
        )
        self.assertEqual(set(result), {"rows", "warnings", "note"})
        self.assertNotIn("parquet", json.dumps(result, allow_nan=False))


if __name__ == "__main__":
    unittest.main()
