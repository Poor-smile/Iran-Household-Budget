"""Offline tests for item grouping, labels and published totals."""

import sqlite3
import unittest
from contextlib import closing

import numpy as np
import pandas as pd

if __package__:
    from . import build_items as b
else:
    import build_items as b


class GroupingTests(unittest.TestCase):
    def setUp(self):
        self.weights = pd.DataFrame({"ID": [10100000001], "Weight": [2]})
        self.items = pd.DataFrame(
            {
                "ID": [10100000001] * 5,
                "Commodity_Code": pd.array(
                    [11233, 11233, 11234, 45111, pd.NA], dtype="Int64"
                ),
                "Amount": [1.5, 2, 0, 9, None],
                "Table_Name": ["food", "food", "food", "home", "durable"],
                "Net_Expenditure": [10, 20, 7, 5, -3],
            }
        )

    def test_duplicates_and_unavailable_quantities(self):
        facts, stats, invalid = b.aggregate(self.items, self.weights, 1401)
        self.assertEqual(invalid, 1)
        self.assertEqual(stats.excluded.item(), -6)
        self.assertEqual(stats.expected.item(), 78)
        data = facts.set_index("code")
        self.assertEqual(
            data.loc[11233, ["cost", "qty", "reporters", "measured"]].tolist(),
            [60, 7, 1, 1],
        )
        self.assertTrue(data.loc[[11234, 45111], "qty"].isna().all())
        self.assertEqual(data.measured.sum(), 1)

    def test_bad_keys_and_weights(self):
        for wrong in [
            self.weights.assign(Weight=0),
            self.weights.assign(ID=20200000001),
            pd.concat([self.weights] * 2),
        ]:
            with self.assertRaises(ValueError):
                b.aggregate(self.items, wrong, 1401)
        with self.assertRaises(ValueError):
            b.aggregate(self.items.assign(ID=np.nan), self.weights, 1401)

    def test_versioned_label(self):
        record = {"title": "پایه", "literal_title": {1393: "قدیمی", 1399: "تازه"}}
        self.assertEqual(
            [b.label_for_year(record, y) for y in [1390, 1397, 1399]],
            ["پایه", "قدیمی", "تازه"],
        )


@unittest.skipUnless(b.DATABASE.is_file(), "local item database is absent")
class PublishedTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = sqlite3.connect(b.DATABASE.as_uri() + "?mode=ro", uri=True)
        cls.addClassCleanup(cls.db.close)

    def test_contract(self):
        columns = [row[1] for row in self.db.execute("PRAGMA table_info(items)")]
        self.assertEqual(
            columns, [*b.KEYS, "code", "cost", "qty", "reporters", "measured"]
        )
        plan = self.db.execute(
            "EXPLAIN QUERY PLAN SELECT * FROM items WHERE code=11233 AND year=1403"
        ).fetchone()
        self.assertIn("SEARCH items", plan[-1])
        self.assertEqual(
            self.db.execute(
                "SELECT DISTINCT year FROM checks ORDER BY year"
            ).fetchall(),
            [(year,) for year in b.YEARS],
        )
        errors = self.db.execute("""
            SELECT COUNT(*) FROM items
            WHERE measured>reporters OR reporters<1 OR measured<0
                OR (qty IS NULL) != (measured=0) OR qty<=0
        """).fetchone()[0]
        self.assertEqual(errors, 0)

    def test_catalog(self):
        self.assertEqual(
            self.db.execute("SELECT COUNT(*) FROM catalog").fetchone()[0], 1074
        )
        self.assertEqual(
            self.db.execute("SELECT COUNT(*) FROM catalog WHERE unit='kg'").fetchone()[
                0
            ],
            194,
        )
        absent = {
            c
            for (c,) in self.db.execute(
                "SELECT code FROM catalog WHERE code<20000 AND unit=''"
            )
        }
        self.assertEqual(absent, b.UNMEASURED_FOODS)
        self.assertEqual(
            self.db.execute(
                "SELECT SUM(measured) FROM items WHERE code=11218"
            ).fetchone()[0],
            0,
        )
        self.assertEqual(
            self.db.execute(
                "SELECT MAX(year) FROM item_years WHERE code=11319"
            ).fetchone()[0],
            1401,
        )
        labels = self.db.execute(
            "SELECT COUNT(DISTINCT label) FROM item_years WHERE code=11321 AND year IN (1394,1395)"
        ).fetchone()[0]
        self.assertEqual(labels, 2)
        gaps = self.db.execute("""
            SELECT DISTINCT code,year FROM items
            EXCEPT SELECT code,year FROM item_years JOIN catalog USING(code)
            WHERE LENGTH(TRIM(item_years.label))>0 AND LENGTH(TRIM(catalog.label))>0
        """).fetchall()
        self.assertEqual(gaps, [])

    def test_weights_and_annual_totals(self):
        survey = b.DIRECTORY / "survey.sqlite"
        with closing(sqlite3.connect(survey.as_uri() + "?mode=ro", uri=True)) as db:
            expected = (
                pd.read_sql_query(
                    """
                SELECT year,area,province,decile,n,w,net*w AS expected
                FROM cells WHERE year BETWEEN 1390 AND 1403
            """,
                    db,
                )
                .set_index(b.KEYS)
                .sort_index()
            )
        actual = (
            pd.read_sql_query("SELECT * FROM checks", self.db)
            .set_index(b.KEYS)
            .sort_index()
        )
        pd.testing.assert_frame_equal(
            actual[expected.columns], expected, check_dtype=False, rtol=1e-11, atol=1e-6
        )
        costs = dict(self.db.execute("SELECT year,SUM(cost) FROM items GROUP BY year"))
        yearly = actual.groupby(level="year").sum()
        self.assertEqual(set(yearly.index[yearly.excluded.ne(0)]), {1401, 1402})
        np.testing.assert_allclose(
            pd.Series(costs).sort_index() + yearly.excluded, yearly.expected, rtol=1e-11
        )

    def test_independent_food_and_energy_references(self):
        # Direct 1394–1403 cleaned food/home table calculations. The energy
        # basket excludes late fees and reconnection charges (45113, 45213).
        rows = self.db.execute("""
            WITH weights AS (SELECT year,SUM(w) AS w FROM checks GROUP BY year)
            SELECT year, SUM(qty)/MAX(w),
                SUM(CASE WHEN code<>11233 THEN cost END)/MAX(w)
            FROM items JOIN weights USING(year)
            WHERE year>=1394 AND code IN
              (11233,45111,45211,45212,45311,45312,45313,45314,45411,45412,45413,45414)
            GROUP BY year ORDER BY year
        """).fetchall()
        np.testing.assert_allclose(
            [row[1] for row in rows],
            [
                0.297186,
                0.369474,
                0.345694,
                0.368038,
                0.428366,
                0.505887,
                0.459143,
                0.378745,
                0.341805,
                0.406363,
            ],
            atol=0.0000005,
            rtol=0,
        )
        self.assertEqual(
            [round(row[2]) for row in rows],
            [
                7079028,
                7738906,
                8199052,
                8253541,
                8892109,
                10239763,
                11857163,
                14066037,
                17418607,
                22198016,
            ],
        )
        self.assertEqual(
            self.db.execute(
                "SELECT SUM(reporters), SUM(measured) FROM items WHERE code=11233 AND year=1403"
            ).fetchone(),
            (356, 356),
        )


if __name__ == "__main__":
    unittest.main()
