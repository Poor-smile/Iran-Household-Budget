"""Build a local aggregate SQLite database from offline HBSIR data.

Run from the project root using .venv/Scripts/python dashboard/build_data.py.
The default rebuilds 1403–1404. Use --years 1390-1404 for more available
waves, or --extend --years 1402 to add/replace specific years. A failed
validation never replaces the previous database.
"""

import argparse
import os
import sqlite3
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np

if __package__:
    from . import backend as db
else:
    import backend as db


def deciles(values, weights):
    """Weighted midrank for ties. Never split equal expenses by household ID."""
    groups = weights.groupby(values, sort=True).sum()
    ranks = (groups.cumsum() - 0.5 * groups) / groups.sum()
    return values.map(np.floor(10 * ranks).clip(0, 9) + 1).astype(int)


def detailed(h, year):
    def load(name):
        table = h.load_table(name, year, on_missing="error")
        if not table.Year.eq(year).all() or table.ID.isna().any():
            raise ValueError(f"{year} {name}: invalid year or ID")
        return table.set_index("ID")

    frame = load("Weight")[["Weight"]].astype(float)
    if not frame.index.is_unique:
        raise ValueError(f"{year}: duplicate household weight")
    frame["Members"] = load("Number_of_Members").Members

    # Part 13 of the raw questionnaire includes items from multiple groups.
    # Use the actual SCI commodity code, not the table name. Group 13 is transfers.
    items = load("Expenditures")
    category = items.Commodity_Code // 10_000
    # 1401/02 metadata converts alphanumeric durable codes to null. Retain
    # their signed expenditure in the explicitly labelled residual category.
    missing = category.isna()
    if missing.any():
        if (
            year not in (1401, 1402)
            or not items.loc[missing, "Table_Name"].eq("durable").all()
        ):
            raise ValueError(f"{year}: unexpected missing commodity code")
        category = category.fillna(12)
    if not category.isin(range(1, 14)).all():
        raise ValueError(f"{year}: unmapped expenditure codes")
    split = items.groupby([items.index, category], observed=True).Net_Expenditure.sum()
    expense = split.unstack(fill_value=0).reindex(columns=range(1, 14), fill_value=0)
    expense.columns = db.EXPENSES
    totals = items.groupby(level=0)[["Net_Expenditure", "Gross_Expenditure"]].sum()
    del items, category, split
    if not totals.index.symmetric_difference(frame.index).empty:
        raise ValueError(f"{year}: expenditure IDs and weights differ")
    frame = frame.join(totals, validate="1:1").join(expense, validate="1:1")

    income = load("Income_Breakdown")
    # One 1390 aid entry has neither a survey weight nor a matching expenditure
    # record. Do not assign it to the household whose income is missing.
    orphan = income.loc[~income.index.isin(frame.index)]
    if (
        year == 1390
        and len(orphan) == 1
        and orphan.Income_Type.iloc[0] == "Cash_Aid"
        and orphan.Income.iloc[0] == 3_500_000
    ):
        income = income.drop(index=orphan.index)
        print("1390: excluded one unweighted, unmatched Cash_Aid entry")
    if not income.index.difference(frame.index).empty or income.Income.isna().any():
        raise ValueError(f"{year}: invalid income records")
    parts = income.pivot(columns="Income_Type", values="Income").fillna(0)
    frame["Income"] = income.groupby(level=0).Income.sum()
    job = ("Public", "Private", "Cooperative")
    groups = [
        [f"{kind}_{sector}" for sector in job for kind in ("Cash", "NonCash")],
        ["Cash_Agricultural", "NonCash_Agricultural"],
        ["Cash_NonAgricultural", "NonCash_NonAgricultural"],
        ["Cash_Subsidy"],
        [
            "Cash_Aid",
            "Cash_Interest",
            "Cash_Rent",
            "Cash_Retirement",
            "Cash_Transfer",
            "Cash_Home_Production",
        ],
        [
            "NonCash_Donation",
            "NonCash_HomeProduction",
            "NonCash_ImputedRent_Mortgage",
            "NonCash_ImputedRent_Ownership",
        ],
    ]
    unknown = set(parts) - {key for group in groups for key in group}
    if unknown:
        raise ValueError(f"{year}: unknown income types {unknown}")
    for name, keys in zip(db.SOURCES, groups):
        frame[name] = parts.reindex(columns=keys, fill_value=0).sum(axis=1)
    return frame


def summary(h):
    data = h.load_table("Household_Summary", 1404, on_missing="error").set_index("ID")
    frame = data[
        ["Weight", "Members", "Net_Expenditure", "Gross_Expenditure", "Income"]
    ].copy()
    frame["decile"] = data["Net_Expenditure_Decile"]
    for name in db.EXPENSES:
        # A blank component is counted as zero only after checking against totals.
        frame[name] = data[name.upper()].fillna(0)
    income = data.rename(columns=str.upper)
    for name, codes in zip(
        db.SOURCES, [[1, 2, 4, 5, 13, 14], [7, 8], [9, 10], [16], [11], [12]]
    ):
        frame[name] = income[[f"DARAMAD{i:02}" for i in codes]].sum(axis=1)
    frame["s05"] -= frame["s04"]  # DARAMAD11 already includes the subsidy.
    return frame


def households(h, year):
    frame = summary(h) if year == 1404 else detailed(h, year)
    frame = frame.rename(
        columns={
            "Weight": "w",
            "Members": "members",
            "Net_Expenditure": "net",
            "Gross_Expenditure": "gross",
            "Income": "income",
        }
    ).astype(float)
    address = frame.index.astype(str)
    if (
        frame.empty
        or not frame.index.is_unique
        or not address.str.fullmatch(r"[12][0-9]{9,10}").all()
    ):
        raise ValueError(f"{year}: invalid household keys")
    if not np.isfinite(frame[["w", *db.MEASURES]]).all().all() or (frame.w <= 0).any():
        raise ValueError(f"{year}: invalid household measures or weights")
    if not np.isfinite(frame.loc[frame.income.notna(), list(db.EARNINGS)]).all().all():
        raise ValueError(f"{year}: incomplete income breakdown")
    frame["year"] = year
    frame["area"] = address.str[0].map({"1": "Urban", "2": "Rural"})
    frame["province"] = address.str[1:3].astype(int)
    frame["wi"] = frame.w.where(frame.income.notna(), 0)
    if year != 1404:
        for area, group in frame.groupby("area"):
            frame.loc[group.index, "decile"] = deciles(group.net, group.w)
    if not frame.decile.isin(range(1, 11)).all():
        raise ValueError(f"{year}: invalid expenditure deciles")
    frame["decile"] = frame.decile.astype(int)
    np.testing.assert_allclose(
        frame[db.EXPENSES].sum(axis=1), frame.net, rtol=0, atol=0.01
    )
    np.testing.assert_allclose(
        frame[db.SOURCES].sum(axis=1, min_count=1),
        frame.income,
        rtol=0,
        atol=0.01,
        equal_nan=True,
    )
    return frame


def aggregate(frame):
    weighted = frame.copy()
    weighted["n"] = 1
    weighted[list(db.MEASURES)] = frame[list(db.MEASURES)].mul(frame.w, axis=0)
    weighted[list(db.EARNINGS)] = frame[list(db.EARNINGS)].mul(frame.wi, axis=0)
    cells = weighted.groupby(list(db.KEYS), observed=True).sum().reset_index()
    if (cells.wi == 0).any():
        raise ValueError("No recorded income for an entire group")
    for names, field in [(db.MEASURES, "w"), (db.EARNINGS, "wi")]:
        cells[list(names)] = cells[list(names)].div(cells[field], axis=0)
    return cells


def check(frame, cells):
    if set(frame.area) != {"Urban", "Rural"}:
        raise ValueError("Missing urban or rural records")
    for area, group in frame.groupby("area"):
        if set(group.province) != set(range(31)) or set(group.decile) != set(
            range(1, 11)
        ):
            raise ValueError(f"Incomplete provincial or decile coverage in {area}")
    # Verify both national and province totals independently against the source.
    for keys in [["year"], ["area"], ["province"], ["province", "area"]]:
        raw = frame.groupby(keys)
        rolled = cells.groupby(keys)
        np.testing.assert_array_equal(raw.size(), rolled.n.sum())
        for names, weight in [(db.MEASURES, "w"), (db.EARNINGS, "wi")]:
            expected = (
                frame[list(names)]
                .mul(frame[weight], axis=0)
                .groupby([frame[k] for k in keys])
                .sum()
            )
            actual = (
                cells[list(names)]
                .mul(cells[weight], axis=0)
                .groupby([cells[k] for k in keys])
                .sum()
            )
            np.testing.assert_allclose(
                raw[weight].sum(), rolled[weight].sum(), rtol=1e-12
            )
            np.testing.assert_allclose(
                expected.div(raw[weight].sum(), axis=0),
                actual.div(rolled[weight].sum(), axis=0),
                rtol=1e-12,
                atol=0.01,
            )


def build(years, extend=False):
    os.chdir(db.ROOT.parent)
    import hbsir as h

    directory = db.DATABASE.parent
    directory.mkdir(parents=True, exist_ok=True)
    defaults = h.api.defaults
    defaults.functions.load_table.on_missing = "error"
    defaults.functions.load_external_table.on_missing = "error"
    with TemporaryDirectory(dir=directory) as tmp:
        # Keep derived HBSIR caches outside the shared input data.
        defaults.dir.cached = Path(tmp) / "cache"
        out = Path(tmp) / db.DATABASE.name
        with closing(sqlite3.connect(out)) as connection:
            if extend and db.DATABASE.is_file():
                with closing(
                    sqlite3.connect(db.DATABASE.as_uri() + "?mode=ro", uri=True)
                ) as old:
                    old.backup(connection)
            connection.execute(
                "CREATE TABLE IF NOT EXISTS coverage "
                "(year INTEGER PRIMARY KEY, households INTEGER, missing_income INTEGER)"
            )
            for year in years:
                frame = households(h, year)
                cells = aggregate(frame)
                check(frame, cells)
                missing = int(frame.income.isna().sum())
                if connection.execute(
                    "SELECT 1 FROM coverage WHERE year=?", (year,)
                ).fetchone():
                    connection.execute("DELETE FROM cells WHERE year=?", (year,))
                cells.to_sql("cells", connection, if_exists="append", index=False)
                connection.execute(
                    "INSERT OR REPLACE INTO coverage VALUES (?,?,?)",
                    (year, len(frame), missing),
                )
                print(
                    f"{year}: {len(frame)} households, {missing} missing incomes, "
                    f"{len(cells)} cells, minimum n={cells.n.min()}",
                    flush=True,
                )
            connection.execute(
                "CREATE UNIQUE INDEX IF NOT EXISTS cell_key ON cells(year,area,province,decile)"
            )
            connection.commit()
        out.replace(db.DATABASE)


def year_list(value):
    years = set()
    for part in value.split(","):
        start, _, end = part.partition("-")
        first, last = int(start), int(end or start)
        if not 1390 <= first <= last <= 1404:
            raise argparse.ArgumentTypeError("Expected 1390–1404")
        years.update(range(first, last + 1))
    return sorted(years)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--years", type=year_list, default="1403-1404")
    parser.add_argument(
        "--extend", action="store_true", help="Keep previously validated years"
    )
    args = parser.parse_args()
    build(args.years, args.extend)
