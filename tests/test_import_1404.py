"""Exercise the split weight files with small, artificial survey rows."""

import unittest
from unittest.mock import patch
from zipfile import ZipFile

import hbsir
from bssir import archive_handler
from hbsir.api import defaults
from scripts.import_1404 import YEAR, check_households, staging


class TestImport1404(unittest.TestCase):
    def setUp(self):
        context = staging()
        paths = context.__enter__()
        self.addCleanup(context.__exit__, None, None, None)
        patcher = patch.object(paths, "original", paths.cleaned.parent / "original")
        patcher.start()
        self.addCleanup(patcher.stop)
        source = paths.original / str(YEAR)
        source.mkdir(parents=True)
        with ZipFile(source / "sample.zip", "w") as archive:
            for prefix, address, month, weight in [
                ("U", "10100000001", 2, 200),
                ("R", "20200000001", 1, 150),
            ]:
                archive.writestr(
                    f"{prefix}1404Data.csv",
                    "ADDRESS,MAHMORAJEH,NOEKHN,TAKMIL,JAYGOZIN\n"
                    f"{address},{month},1,1,0\n",
                )
                name = "WU1404.csv" if prefix == "U" else "survey_WR1404.csv"
                archive.writestr(name, f"ADDRESS,WEIGHT\n{address},{weight}\n")
        archive_handler.unpack([YEAR], lib_defaults=defaults, replace=False)
        archive_handler.extract([YEAR], lib_defaults=defaults, replace=False)
        for name in ("weight", "household_information"):
            hbsir.load_table(name, YEAR, form="cleaned", on_missing="create")

    def test_households(self):
        rows = check_households().set_index("Urban_Rural")
        self.assertEqual(rows["Weight"].to_dict(), {"Urban": 200, "Rural": 150})
        self.assertEqual(
            rows["Season"].to_dict(), {"Urban": "Spring", "Rural": "Winter"}
        )

    def test_invalid_weights(self):
        file = defaults.dir.cleaned / "1404_weight.parquet"
        weights = hbsir.load_table("weight", YEAR, form="cleaned", on_missing="error")
        for bad in (weights.iloc[:1], weights.iloc[[0, 0]], weights.assign(Weight=0)):
            with self.subTest(rows=len(bad)):
                bad.to_parquet(file, index=False)
                with self.assertRaises(ValueError):
                    check_households()
