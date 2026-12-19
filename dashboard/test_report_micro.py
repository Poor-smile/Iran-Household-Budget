"""Verify private micro-report boundaries and aggregate reconciliation."""

import json
import sqlite3
import unittest
from contextlib import closing

import numpy as np
import pandas as pd
import pyarrow.parquet as pq

if __package__:
    from . import report_micro as m
else:
    import report_micro as m


def report(rid, **updates):
    q = dict(
        id=rid,
        years=[1403],
        provinces=list(range(31)),
        areas=["Urban", "Rural"],
        deciles=list(range(1, 11)),
        items=["c11211", "c11212"],
        price=1403,
        factors={y: 0.1 for y in range(1390, 1405)},
        threshold=10,
        basis="household",
    )
    return m.compute({**q, **updates})


def first(rid, **updates):
    return report(rid, **updates)["rows"][0][2][0]


class MicroMath(unittest.TestCase):
    def test_weighted_quantile_and_lorenz(self):
        frame = pd.DataFrame(dict(w=[1.0, 3.0], net=[0.0, 2.0]))
        self.assertEqual(
            list(m.quantiles(frame, "net", [0.25, 0.5, 0.75])), [0.0, 2.0, 2.0]
        )
        self.assertAlmostEqual(m.lorenz(frame)[0], 0.25)
        self.assertIsNone(m.lorenz(frame.assign(net=0)))

    def test_unsupported(self):
        for rid, args in [
            (135, {}),
            (95, {}),
            (65, dict(items=["h01"])),
            (8, dict(items=["c11211", "c11211"])),
        ]:
            with self.assertRaises(ValueError):
                report(rid, **args)


@unittest.skipUnless(
    (m.DIR / "1403.parquet").exists() and (m.DIR / "1404.parquet").exists(),
    "Private local report inputs not built",
)
class LocalMicroReports(unittest.TestCase):
    def test_cells_match_survey_and_no_source_ids(self):
        axes = ["area", "province", "decile"]
        with closing(
            sqlite3.connect((m.ROOT / "survey.sqlite").as_uri() + "?mode=ro", uri=True)
        ) as db:
            cells = pd.read_sql(
                "select year,area,province,decile,n,w,wi,net,income from cells", db
            )
        for year in sorted(cells.year.unique()):
            with self.subTest(year=year):
                frame = pd.read_parquet(m.DIR / f"{year}.parquet")
                self.assertFalse({"ID", "ADDRESS", "block"}.intersection(frame.columns))
                if year != 1404:
                    schema = pq.read_schema(m.DIR / f"{year}_items.parquet")
                    self.assertEqual(
                        set(schema.names), {"pos", "code", "qty", "cost", "method"}
                    )
                sums = frame.assign(
                    n=1, income=frame.income * frame.wi, net=frame.net * frame.w
                )
                actual = (
                    sums.groupby(axes)[["n", "w", "wi", "income", "net"]]
                    .sum()
                    .sort_index()
                )
                ref = cells[cells.year == year].set_index(axes).sort_index()
                self.assertTrue(actual.index.equals(ref.index))
                np.testing.assert_allclose(
                    actual.income, ref.income * ref.wi, rtol=1e-10
                )
                np.testing.assert_allclose(actual.net, ref.net * ref.w, rtol=1e-10)
                np.testing.assert_allclose(
                    actual[["n", "w", "wi"]], ref[["n", "w", "wi"]], rtol=1e-10
                )

    def test_every_report_and_coverage(self):
        self.assertEqual(len(m.IDS), 31)
        for rid in sorted(m.IDS):
            with self.subTest(id=rid):
                kwargs = dict(provinces=[15], deciles=[1]) if rid == 95 else {}
                result = report(rid, years=[1402, 1403, 1404], **kwargs)
                self.assertEqual(set(result), {"note", "warnings", "rows"})
                json.dumps(result, allow_nan=False)
                self.assertTrue(result["note"])
                self.assertTrue(any(v is not None for v in result["rows"][0][2]))
                for label, unit, values in result["rows"]:
                    self.assertTrue(label and unit)
                    self.assertEqual(len(values), 3)
                    if rid in m.DETAIL or rid in m.HOME:
                        self.assertIsNone(values[2])
                    if rid in m.HOME:
                        self.assertIsNone(values[0])
                    if rid == 95:
                        self.assertEqual(values[:2], [None, None])

    def test_common_denominator_and_basket(self):
        g = pd.read_parquet(m.DIR / "1403.parquet")
        inc = g.dropna(subset=["income"])
        self.assertLess(len(inc), len(g))

        def mean(a):
            return np.average(a, weights=inc.w)

        self.assertAlmostEqual(first(6), mean(inc.income - inc.net) / 10, places=5)
        self.assertAlmostEqual(first(7), 100 * mean(inc.income) / mean(inc.net))
        self.assertAlmostEqual(first(9), 100 * mean(inc.income < inc.net))
        self.assertAlmostEqual(
            first(24), 100 * mean(inc.filter(regex="^s0[1-6]$").gt(0).sum(axis=1) >= 2)
        )
        self.assertAlmostEqual(first(29), 100 * mean(inc.s04 > 0))
        self.assertAlmostEqual(first(30), mean(inc.s04) / mean(inc.s04 > 0) / 10)
        facts = pd.read_parquet(
            m.DIR / "1403_items.parquet", filters=[("code", "in", [11211, 11212])]
        )
        costs = facts.groupby("pos").cost.sum().reindex(inc.index, fill_value=0)
        self.assertAlmostEqual(first(8), mean(inc.income - costs) / 10, places=5)
        self.assertAlmostEqual(first(28), 100 * mean(inc.s04) / mean(costs))
        qty = facts.groupby("pos").qty.sum()
        qty = qty[qty > 0]
        self.assertAlmostEqual(
            first(65), np.average(qty, weights=g.loc[qty.index, "w"])
        )
        self.assertAlmostEqual(sum(row[2][0] for row in report(64)["rows"]), 100)
        self.assertAlmostEqual(
            first(53), g.w[(g.net > 0) & (g.h06 > 0.1 * g.net)].sum()
        )

    def test_summary_deciles_and_default_group(self):
        raw = pd.read_parquet(m.ROOT.parent / "HBSIR/4_cleaned/summary/1404.parquet")
        sample = raw[raw.ID.astype(str).str[1:3] == "15"]
        rows = report(95, years=[1404], provinces=[15], deciles=[1])["rows"]
        for row, col in zip(
            rows, ["Net_Expenditure_Decile", "Province_Net_Expenditure_Decile"]
        ):
            d = sample[sample[col] == 1]
            self.assertAlmostEqual(
                row[2][0],
                np.average(d.Net_Expenditure, weights=d.Weight) / 10,
                places=4,
            )
        self.assertAlmostEqual(first(99), first(99, deciles=[1, 2, 3]))

    def test_suppression_and_cpi(self):
        for rid in m.IDS - {95}:
            with self.subTest(id=rid):
                result = report(rid, areas=["Urban"], provinces=[20], deciles=[10])
                self.assertTrue(
                    all(v is None for _, _, values in result["rows"] for v in values)
                )
                self.assertTrue(result["warnings"])
        self.assertIsNone(first(100))
        self.assertIsNotNone(first(100, years=[1404]))
        self.assertTrue(report(100, years=[1404])["warnings"])
        for rid in [6, 8, 10, 30, 55, 96, 97, 121, 129]:
            self.assertAlmostEqual(first(rid) * 2, first(rid, factors={1403: 0.2}))
        for rid in [
            7,
            9,
            24,
            28,
            29,
            39,
            45,
            53,
            64,
            65,
            98,
            99,
            125,
            126,
            127,
            128,
            130,
        ]:
            self.assertEqual(first(rid), first(rid, factors={1403: 0.2}))


if __name__ == "__main__":
    unittest.main()
