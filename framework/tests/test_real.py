"""Cross-domain acceptance checks, including independent local totals if present."""
import csv
import json
import sys
import unittest
from pathlib import Path

FRAMEWORK = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(FRAMEWORK))
from dashkit.engine import Project

PROJECTS = FRAMEWORK / "projects"
TOTALS = FRAMEWORK.parent.parent / "energy" / "Iran-Power-v2" / "national_totals.csv"


class AggregateExamples(unittest.TestCase):
    @unittest.skipUnless((PROJECTS / "power" / "rows.json").is_file(), "Optional local power data not installed")
    def test_peak(self):
        project = Project(PROJECTS / "power")
        result = project.query({"metric": "peak", "start": "1403", "end": "1404"})
        self.assertEqual(result["unit"], "MW")
        first, last = result["total"]["points"]
        self.assertEqual([first, last], [{"value": 79872, "status": "ok"}, {"value": 77497, "status": "ok"}])
        self.assertAlmostEqual((last["value"] / first["value"] - 1) * 100, -2.973507612)
        self.assertEqual(result["total"]["summary"]["value"], 79872)
        self.assertEqual(project.query({"metric":"peak"})["series"][0]["points"][0]["status"], "qualified")
        self.assertAlmostEqual(project.query({"metric":"peak","unit":"GW"})["total"]["summary"]["value"],79.872)
        with self.assertRaises(ValueError):
            project.query({"metric":"peak", "start":"1395"})
        with self.assertRaises(ValueError):
            project.query({"metric":"peak", "unit":"GWh"})

    @unittest.skipUnless((PROJECTS / "power" / "rows.json").is_file(), "Optional local power data not installed")
    def test_energy_and_capacity(self):
        project = Project(PROJECTS / "power")
        r = project.query({"metric":"sales", "start":"1403", "unit":"TWh"})
        self.assertEqual(r["periods"], ["1403", "1404"])
        self.assertAlmostEqual(r["total"]["summary"]["value"], (339678 + 346737.985) / 1000)
        self.assertEqual(r["total"]["summary"]["status"], "qualified")
        self.assertEqual(project.query({"metric":"capacity_nominal"})["total"]["summary"]["value"], 98965)
        with self.assertRaises(ValueError):
            project.query({"metric":"generation_net", "end":"1404"})

    @unittest.skipUnless(TOTALS.exists(), "Local Iran-Power-v2 comparison table not installed")
    @unittest.skipUnless((PROJECTS / "power" / "rows.json").is_file(), "Optional local power data not installed")
    def test_all_national_totals(self):
        project = Project(PROJECTS / "power")
        with TOTALS.open(encoding="utf-8-sig", newline="") as fh:
            reference = {r["year"]: r for r in csv.DictReader(fh)}
        count = 0
        for metric in project.config["metrics"]:
            result = project.query({"metric":metric["id"]})
            for period, point in zip(result["periods"], result["total"]["points"]):
                with self.subTest(metric=metric["id"], period=period):
                    self.assertAlmostEqual(point["value"], float(reference[period][metric["id"]]), places=5)
                    count += 1
        self.assertEqual(count, 185)

    @unittest.skipUnless((PROJECTS / "budget" / "rows.json").is_file(), "Optional local budget data not installed")
    def test_budget_weighted_means_and_map(self):
        project = Project(PROJECTS / "budget")
        geo = json.loads((PROJECTS / "budget" / "map.json").read_text(encoding="utf-8-sig"))
        provinces = [str(i) for i in range(31)]
        self.assertCountEqual([str(f["properties"]["code"]) for f in geo["features"]], provinces)
        for key, expected in [("net",2375466304.5369015), ("income",3221725840.353012)]:
            result = project.query({"metric":key, "regions":",".join(provinces)})
            self.assertAlmostEqual(result["total"]["summary"]["value"], expected, places=4)
            self.assertEqual([s["id"] for s in result["series"] if s["summary"]["status"] == "qualified"],
                             ["8","16","20"])
            in_million = project.query({"metric":key, "regions":",".join(provinces), "unit":"میلیون تومان"})
            self.assertAlmostEqual(in_million["total"]["summary"]["value"], expected / 10_000_000)
            for key_private in ('"sample":', '"weight":'):
                self.assertNotIn(key_private, json.dumps(result))

    def test_coincident_power(self):
        project = Project(PROJECTS / "hourly")
        result = project.query({"regions":"a,b", "metric":"load"})
        self.assertEqual(result["unit"], "MW")
        self.assertEqual([p["value"] for p in result["total"]["points"]], [130, 130])
        self.assertEqual(result["total"]["summary"]["value"], 130)
        self.assertEqual(sum(r["summary"]["value"] for r in result["series"]), 180)
        energy = project.query({"regions":"a,b", "metric":"energy"})
        self.assertEqual(energy["unit"], "MWh")
        self.assertEqual(energy["total"]["summary"]["value"], 260)


if __name__ == "__main__":
    unittest.main()
