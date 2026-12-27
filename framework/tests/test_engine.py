"""Contract checks with small counterexamples, no production data required."""
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from dashkit.engine import Project


class EngineTests(unittest.TestCase):
    def setUp(self):
        fixture = tempfile.TemporaryDirectory()
        self.addCleanup(fixture.cleanup)
        self.folder = Path(fixture.name)
        self.metric = dict(id="load", label="بار", description="میانگین توان در ساعت",
                           unit="MW", units={"MW": 1, "GW": 0.001}, digits=3,
                           space="sum", time="max", regions=["a", "b"], source="آزمون")
        self.times = ["2025-01-01T00:00", "2025-01-01T01:00"]
        self.config = dict(schema=1, id="example", title="آزمایشی", version="v1",
                           calendar="gregorian", timezone="UTC", frequency="hour",
                           periods=self.times, metrics=[self.metric], source="منبع",
                           regions=[dict(id="a", label="الف"), dict(id="b", label="ب")])
        self.rows = [dict(metric="load", region=r, period=t, value=v)
                     for r, values in (("a", (40, 90)), ("b", (90, 40)))
                     for t, v in zip(self.times, values)]
        self.both = {"regions": "a,b"}

    def build(self, **kwargs):
        for key, data in (("project", self.config), ("rows", self.rows)):
            (self.folder / f"{key}.json").write_text(json.dumps(data), encoding="utf-8")
        return Project(self.folder, **kwargs)

    def test_simultaneous_peak_then_hourly_energy(self):
        # 1 h observations. Numeric MWh per interval = mean MW x 1 h.
        self.config["metrics"].append(dict(
            self.metric, id="energy", label="انرژی", description="انرژی در هر ساعت",
            unit="MWh", units={"MWh": 1}, time="sum"))
        self.rows += [dict(r, metric="energy") for r in self.rows]
        project = self.build()
        peak = project.query(self.both)
        self.assertEqual([s["summary"]["value"] for s in peak["series"]], [90, 90])
        self.assertEqual(peak["total"]["summary"], dict(value=130, status="ok"))
        self.assertEqual(peak["axis"][0], dict(start="2025-01-01T00:00:00+00:00",
                                               end="2025-01-01T01:00:00+00:00",
                                               calendar="gregorian", timezone="UTC"))
        self.assertEqual(peak["coverage"], dict(valid=4, expected=4))
        self.assertEqual(peak["source"], "آزمون")
        self.assertEqual(peak["version"], "v1")
        energy = project.query(dict(self.both, metric="energy"))
        self.assertEqual(energy["total"]["summary"]["value"], 260)
        self.assertEqual(energy["unit"], "MWh")
        self.assertAlmostEqual(project.query(dict(self.both, unit="GW"))["total"]["summary"]["value"], .13)

    def test_missing_is_not_zero_or_partial_total(self):
        self.rows[0]["value"] = 0
        self.rows.pop()
        result = self.build().query(self.both)
        self.assertEqual(result["coverage"], dict(valid=3, expected=4))
        self.assertEqual(result["total"]["points"][0], dict(value=90, status="ok"))
        self.assertEqual(result["total"]["summary"], dict(value=None, status="missing"))
        self.assertEqual(result["series"][0]["points"][0], dict(value=0, status="ok"))

    def test_weights_negative_and_disclosure(self):
        self.config.update(minSample=5, warnBelow=30)
        self.metric.update(space="weighted_mean", time="last")
        for row, w, sample, v in zip(self.rows, (1, 2, 3, 5), (5, 4, 30, 30), (-40, 43210, 80, 60)):
            row.update(sample=sample, weight=w, value=v)
        data = self.build().query(self.both)
        self.assertEqual(data["total"]["points"][0], dict(value=50, status="qualified"))
        self.assertEqual(data["total"]["points"][1], dict(value=None, status="suppressed"))
        self.assertEqual(data["total"]["summary"], dict(value=None, status="suppressed"))
        for secret in ('"sample"', '"weight"', '43210'):
            self.assertNotIn(secret, json.dumps(data))
        self.rows[0]["weight"] = 0
        with self.assertRaises(ValueError):
            self.build()

    def test_source_registration_and_copy_isolation(self):
        disk = self.build()
        alternate = self.build(loader=lambda folder: (dict(r, value=20) for r in self.rows))
        snapshot = alternate.query({})
        self.assertEqual(snapshot["series"][0]["points"][0]["value"], 20)
        snapshot["metric"]["units"].clear()
        snapshot["axis"].clear()
        snapshot["series"][0]["points"][0]["value"] = -1
        self.assertEqual(alternate.query({})["series"][0]["points"][0]["value"], 20)
        self.assertEqual(disk.query({})["series"][0]["points"][0]["value"], 40)

    def test_illegal_filter_and_operator(self):
        project = self.build()
        for params in ({"regions": "a,a"}, {"regions": "a,c"}, {"metric": "x"},
                       {"operator": "avg"}, {"start": self.times[1], "end": self.times[0]},
                       {"metric": ["load"]}, {"unit": "MWh"}, {"end": "2025-01-01"},
                       {"regions": "a' OR 1=1"}, {"regions": ""}):
            with self.subTest(params=params), self.assertRaises(ValueError):
                project.query(params)

    def test_ingestion_rejects_bad_snapshot(self):
        for row in ({"value": float("inf")}, {"status": "ok", "value": None},
                    {"value": True}, {"period": "2024-12-01T00:00"}, {"status": "other"}):
            old = self.rows[0]
            self.rows[0] = dict(old, **row)
            with self.subTest(row=row), self.assertRaises(ValueError):
                self.build()
            self.rows[0] = old
        self.rows.append(self.rows[0])
        with self.assertRaises(ValueError):
            self.build()

    def test_duplicates_cannot_override_disclosure_settings(self):
        self.build()
        f = self.folder / "project.json"
        f.write_text('{"minSample":5,"minSample":0,' + f.read_text(encoding="utf-8")[1:],
                     encoding="utf-8")
        with self.assertRaises(ValueError):
            Project(self.folder)

    def test_metadata_is_allowlisted(self):
        self.config.update(limits=dict(parallel=2, cache=30, timeout=1.5, jobs=3, perOwner=1),
                           pages=[dict(id="inspect", kind="explore", title="کاوش", metric="load")],
                           cards=[dict(label="بار", page="inspect", metric="load")],
                           reports=[dict(id="summary", label="خلاصه", calculator="summary",
                                         fields=[dict(label="شاخص", id="metric")])])
        self.build()
        for item in (self.config, self.config["regions"][0], self.metric, self.config["pages"][0],
                     self.config["limits"], self.config["reports"][0]["fields"][0]):
            item["private"] = "private"
            with self.assertRaises(ValueError):
                self.build()
            del item["private"]

    def test_dependent_range_and_overlap_guard(self):
        self.config["regions"][1].update(start=self.times[1])
        self.rows.pop(2)
        project = self.build()
        self.assertEqual(project.query(self.both)["periods"], self.times[1:])
        with self.assertRaises(ValueError):
            project.query(dict(self.both, start=self.times[0]))
        self.config["regions"][0].update(total=True)
        with self.assertRaises(ValueError):
            self.build().query(self.both)

    def test_migration_jalali_leap_and_month_boundary(self):
        self.rows.clear()
        self.config.update(schema=0, years=[1403, 1404], calendar="jalali", timezone="Asia/Tehran")
        self.config.pop("periods")
        self.config.pop("frequency")
        annual = self.build().query({})
        self.assertEqual(annual["schema"], 1)
        self.assertEqual(annual["periods"], ["1403", "1404"])
        self.assertEqual(annual["axis"][0]["start"], "2024-03-20T00:00:00+03:30")
        self.assertEqual(annual["axis"][0]["end"], "2025-03-21T00:00:00+03:30")
        self.config.pop("years")
        self.config.update(schema=1, frequency="month", periods=["1403-12", "1404-01"])
        months = self.build().query({})["axis"]
        self.assertEqual(months[0]["end"], months[1]["start"])
        self.assertEqual(months[1]["start"], annual["axis"][0]["end"])
        self.assertTrue(months[1]["end"].startswith("2025-04-21"))

    def test_unknown_contract_and_calendar(self):
        for change in (dict(schema=2), dict(schema=True), dict(timezone="Unknown/Zone"),
                       dict(timezone="America/New_York", periods=["2025-03-09T02:00"]),
                       dict(frequency="month", periods=["2024-13"]), dict(calendar="x")):
            original = self.config
            self.config = dict(original, **change)
            with self.subTest(change=change), self.assertRaises(ValueError):
                self.build()
            self.config = original

    def test_release_compatibility(self):
        original = self.build()
        self.config["version"] = "v2"
        self.metric["units"]["kW"] = 1000
        self.build().assert_compatible(original)
        self.metric["units"]["GW"] = 1000
        with self.assertRaises(ValueError):
            self.build().assert_compatible(original)
        self.metric["units"]["GW"] = .001
        self.metric["time"] = "last"
        with self.assertRaises(ValueError):
            self.build().assert_compatible(original)


if __name__ == "__main__":
    unittest.main()
