"""Run with the local aggregate data. Set REPORT_RENDER_ALL=1 to render the full matrix."""

import os
import unittest
from pathlib import Path
from dashboard import backend as b, report_jobs as jobs


class Wizard(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.cat = b.trends.catalog(b.EXPENSE_LABELS, b.SOURCE_LABELS)
        cls.reports = jobs.catalogue()

    def check(self, i, **edits):
        return jobs.checked(
            jobs.encode(dict(self.reports[i]["preset"], **edits)), self.cat
        )

    def test_inventory(self):
        svg = (Path(__file__).parent / "public/report-icons.svg").read_text("utf8")
        self.assertEqual(len(self.reports), 145)
        self.assertEqual(len({r["family"] for r in self.reports.values()}), 29)
        self.assertEqual(sum(r["current"] for r in self.reports.values()), 37)
        for i, r in self.reports.items():
            for key in ["familyIcon", "icon"]:
                self.assertIn(f'id="{r[key]}"', svg)
            if r["reason"]:
                self.assertNotIn("preset", r)
                self.assertIn(i, jobs.engine.MISSING)
                continue
            with self.subTest(i=i):
                self.assertIn(i, jobs.engine.SUPPORTED)
                query = self.check(i)
                self.assertEqual(query, jobs.checked(query, self.cat))
                if r["current"]:
                    self.assertIn("price=0", self.check(i, price=0))

    def test_prevent_unusable_choices(self):
        for i, changes in [
            (95, dict(provinces=[23], deciles=[1], areas=["Rural"])),
            (61, dict(years=[1403, 1404])),
            (61, dict(basis="household")),
            (61, dict(items=["income"])),
            (61, dict(price=0)),
            (104, dict(items2=["c11211"])),
            (73, dict(years=[1391, 1392], month=1)),
            (105, dict(years=[1401, 1402, 1403])),
            (138, dict(years=[1402, 1403])),
            (82, dict(provinces=[])),
            (84, dict(provinces=[23])),
            (114, dict(items=["c11211"])),
            (109, dict(pattern="******")),
            (1, dict(unknown="ignored")),
        ]:
            with self.subTest(i=i, changes=changes), self.assertRaises(ValueError):
                self.check(i, **changes)
        self.check(95, provinces=[23], deciles=[2], areas=["Rural"])

    def test_repair_keeps_basket(self):
        raw = jobs.encode(
            dict(
                self.reports[61]["preset"],
                items=["c11233"],
                deciles=[1],
                provinces=[15],
            )
        )
        with self.assertRaises(ValueError):
            jobs.checked(raw, self.cat)
        repair = jobs.checked(raw, self.cat, suggest=True)
        self.assertIn("problem", repair)
        valid = jobs.checked(repair["alternative"], self.cat)
        self.assertIn("items=c11233", valid)
        self.assertIn("deciles=1", valid)
        self.assertNotIn("provinces=", valid)

    def test_canonical(self):
        self.assertEqual(
            self.check(61),
            self.check(61, items=["c11212", "c11211"], deciles=list(range(1, 11))),
        )
        self.assertNotEqual(self.check(2, price=0), self.check(2))
        v, q, r = jobs.parse(self.check(2, price=0), self.cat)
        self.assertEqual(q["factors"][1393], 0.1)
        self.assertEqual(v["price"], 0)

    def test_printed_ranks(self):
        for i, labels in [(32, ["۰۴۲۱۱۱", "۰۴۲۲۱۲", "۰۴۱۱۱۱", "۳۶٫۴۱۲"]),
                          (35, ["مسکن، آب و انرژی", "خوراک و نوشیدنی", "۷۶٫۲۴"])]:
            html = jobs.layout(self.check(i, years=[1402, 1403]), self.cat).decode()
            self.assertEqual(html.count('<article class="sheet cover">'), 1)
            self.assertIn('local("IRNazanin-Bold")', html)
            self.assertIn('local("IRNazanin")', html)
            self.assertNotIn("پیوست آماری  /", html)
            self.assertEqual(html.count('<div class="re-pair">'), 3)
            ranks = html.split('<div class="rank-table">')[-1].split('</table>')[0]
            row = ranks.split('۱۴۰۳')[-1]
            self.assertIn("۱۴۰۲", ranks)
            for label in labels:
                self.assertIn(label, row)

    def test_files(self):
        for i, r in self.reports.items():
            if r["reason"] or (
                not os.getenv("REPORT_RENDER_ALL") and i not in (61, 95, 141)
            ):
                continue
            for price in [1403, 0] if r["current"] else [1403]:
                with self.subTest(i=i, price=price):
                    query = self.check(i, price=price)
                    html = jobs.layout(query, self.cat).decode()
                    pdf = jobs.build(query, self.cat)
                    self.assertTrue(pdf.startswith(b"%PDF-"))
                    self.assertIn(b"+IRNazanin-Bold", pdf)
                    self.assertIn(b"+IRNazanin", pdf)
                    self.assertGreaterEqual(html.count('<article class="sheet'), 3)
                    self.assertIn('<article class="sheet cover">', html)
                    self.assertIn("data:font/woff2;base64,", html)
                    self.assertNotRegex(
                        html,
                        r"NaN|undefined|Infinity|ثابت ۰(?:[^۰-۹]|$)|برای شاخص اصلی دادهٔ کافی نداریم",
                    )
                    self.assertNotIn("fetch(", html)
                    self.assertNotIn("/api/", html)


if __name__ == "__main__":
    unittest.main()
