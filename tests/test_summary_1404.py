"""Offline tests for the SCI summary and optional checks against the local wave."""

import unittest

import numpy as np
import pandas as pd

import hbsir
from hbsir.api import defaults
from scripts.import_1404 import staging
from scripts.import_summary_1404 import DECILES, normalize


def example():
    row = dict(
        ADDRESS="10100000001",
        weight=1.25,
        C01=2,
        Fasl="2",
        NHazineh=10,
        GHazineh=15,
        VKhorak=None,
        VGheirehKhorak=15,
        Daramad=-10,
        DARAMAD07=-12,
        DARAMAD11=2,
        DARAMAD16=2,
    )
    for i in range(1, 17):
        row.setdefault(f"DARAMAD{i:02}", 0)
    for i in range(1, 14):
        row[f"H{i:02}"] = 10 if i == 1 else np.nan
        row[f"K{i:02}"] = 15 if i == 1 else np.nan
    row.update(dict.fromkeys(DECILES, 0))
    return pd.DataFrame([row])


class SummaryTests(unittest.TestCase):
    def test_summary_is_separate(self):
        with staging() as paths:
            target = paths.cleaned / "summary" / "1404.parquet"
            target.parent.mkdir(parents=True)
            normalize(example()).to_parquet(target, index=False)
            hh = hbsir.load_table("Household_Summary", 1404)
            self.assertEqual(hh.Income_Decile.item(), 1)
            self.assertEqual(hh.C11New.item(), 0)
            self.assertTrue(hh.VKhorak.isna().all())
            income = hbsir.load_table("Total_Income", 1404, on_missing="error")
            self.assertEqual(income.Income.item(), -10)
            self.assertEqual(hbsir.add_weight(income).Weight.item(), 1.25)
            with self.assertRaises(FileNotFoundError):
                hbsir.load_table("food", 1404, on_missing="error")
            with self.assertRaises(ValueError):
                hbsir.load_table("Household_Summary", 1403)
            # Raw imports take priority, but leave the published summary available.
            hh[["ID", "Weight"]].assign(Weight=8).to_parquet(
                paths.cleaned / "1404_weight.parquet", index=False
            )
            self.assertEqual(hbsir.load_table("Weight", 1404).Weight.item(), 8)
            self.assertEqual(
                hbsir.load_table("Household_Summary", 1404).Weight.item(), 1.25
            )

    def test_invalid_inputs(self):
        row = example()
        for data in (
            row.assign(weight=0),
            row.assign(Daramad=-8),
            row.assign(H01=11),
            row.assign(C11New=10),
            pd.concat([row, row]),
        ):
            with self.assertRaises(ValueError):
                normalize(data)

    @unittest.skipUnless(
        (defaults.dir.cleaned / "summary/1404.parquet").exists(),
        "Local 1404 summary is not installed",
    )
    def test_published_results(self):
        # Annual household means, thousands of rials. Source in LOCAL_FA.md.
        hh = hbsir.load_table("Household_Summary", 1404)
        self.assertEqual(hh.ID.nunique(), 36624)
        self.assertEqual(len(hh), 36624)
        for area, count, expense, income in [
            ("Urban", 18768, 3919427, 4846105),
            ("Rural", 17856, 2203738, 2971074),
        ]:
            group = hh.loc[hh.Urban_Rural == area]
            self.assertEqual(len(group), count)
            self.assertEqual(group.Province.nunique(), 31)
            means = hbsir.calculate.weighted_average(
                group, columns=["Net_Expenditure", "Income"]
            )
            self.assertEqual(round(means.Net_Expenditure / 1000), expense)
            self.assertEqual(round(means.Income / 1000), income)
