"""Rebuild item aggregates from local HBSIR waves with verified detailed records.

Run .venv/Scripts/python dashboard/build_items.py after building survey.sqlite
with --years 1390-1404. The 1404 summary has no item records. In each wave,
the denominator for household means comes from the survey for the entire
selected cohort. Reporters and measured count households per item, so these
two fields must not be added across different codes.
"""

import argparse
import os
import sqlite3
from concurrent.futures import ProcessPoolExecutor
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
import pandas as pd

if __package__:
    from . import build_data
else:
    import build_data

ROOT = Path(__file__).resolve().parents[1]
DIRECTORY = ROOT / "Data" / "dashboard"
DATABASE = DIRECTORY / "items.sqlite"
KEYS = ["year", "area", "province", "decile"]
YEARS = range(1390, 1404)
# The 1403 questionnaire (pp. 6–15) has no quantity field for these items.
# Across 1390–1403 only one record (11218) contradicts this, so retain its
# spending but discard that isolated quantity.
UNMEASURED_FOODS = {
    11155,
    11156,
    11175,
    11218,
    11423,
    11434,
    11655,
    11665,
    11754,
    11842,
    11844,
    11915,
    11916,
    11917,
    11918,
    11919,
    11934,
    11935,
    11936,
    11945,
    11946,
    11947,
    12211,
    12212,
    12213,
    12214,
    12215,
    12216,
    12218,
}


def aggregate(items, weights, year):
    """Make deciles from total net (including uncoded rows), then aggregate by item."""
    hh = weights.set_index("ID")[["Weight"]].astype(float)
    if (
        not hh.index.is_unique
        or not np.isfinite(hh.Weight).all()
        or (hh.Weight <= 0).any()
    ):
        raise ValueError(f"{year}: invalid sampling weights")
    if items.ID.isna().any() or hh.index.hasnans:
        raise ValueError(f"{year}: missing household key")
    total = items.groupby("ID").Net_Expenditure.sum()
    if not total.index.symmetric_difference(hh.index).empty:
        raise ValueError(f"{year}: weights and item household keys differ")
    hh["net"] = total
    address = hh.index.astype(str)
    hh["area"] = address.str[0].map({"1": "Urban", "2": "Rural"})
    hh["province"] = address.str[1:3].astype(int)
    for _, group in hh.groupby("area"):
        hh.loc[group.index, "decile"] = build_data.deciles(group.net, group.Weight)
    hh["decile"] = hh.decile.astype(int)
    hh["cell"] = hh.groupby(KEYS[1:]).ngroup()
    hh["net"] *= hh.Weight
    lookup = hh.groupby("cell")[KEYS[1:]].first()
    lookup.insert(0, "year", year)
    stats = hh.groupby("cell").agg(
        w=("Weight", "sum"), n=("Weight", "size"), expected=("net", "sum")
    )
    pos = hh.index.get_indexer(items.ID)
    codes = items.Commodity_Code.fillna(0).to_numpy(dtype=np.int64)
    valid = (codes >= 10000) & (codes < 140000)
    amounts = pd.to_numeric(items.Amount, errors="coerce").to_numpy(dtype=float)
    measured = (
        items.Table_Name.eq("food").to_numpy() & np.isfinite(amounts) & (amounts > 0)
    )
    w = hh.Weight.to_numpy()[pos]
    cell = hh.cell.to_numpy()[pos]
    facts = pd.DataFrame(
        {
            "cell": cell,
            "code": codes,
            "cost": w * items.Net_Expenditure.to_numpy(dtype=float),
            "qty": np.where(measured, amounts * w, 0.0),
            "reporters": pos,
            "measured": np.where(measured, pos, -1),
        }
    )
    if not np.isfinite(facts.cost).all():
        raise ValueError(f"{year}: nonfinite costs")
    excluded = facts.loc[~valid].groupby("cell").cost.sum()
    facts = facts.loc[valid]
    facts.loc[facts.measured < 0, "measured"] = np.nan
    result = facts.groupby(["cell", "code"], sort=False).agg(
        cost=("cost", "sum"),
        qty=("qty", "sum"),
        reporters=("reporters", "nunique"),
        measured=("measured", "nunique"),
    )
    result.loc[result.measured == 0, "qty"] = np.nan
    sums = result.groupby(level=0).cost.sum()
    stats["excluded"] = excluded.reindex(stats.index, fill_value=0)
    np.testing.assert_allclose(
        sums.reindex(stats.index, fill_value=0) + stats.excluded,
        stats.expected,
        rtol=1e-11,
        atol=0.25,
    )
    return (
        result.reset_index().join(lookup, on="cell").drop(columns="cell"),
        lookup.join(stats),
        int((~valid).sum()),
    )


def extract(year, tmp):
    os.chdir(ROOT)
    import hbsir as h

    defaults = h.api.defaults
    defaults.functions.load_table.on_missing = "error"
    defaults.functions.load_external_table.on_missing = "error"
    defaults.dir.cached = tmp / f"cache_{year}"
    weights = h.load_table("Weight", year, on_missing="error")
    rows = h.load_table("Expenditures", year, on_missing="error")
    if not weights.Year.eq(year).all() or not rows.Year.eq(year).all():
        raise ValueError(f"{year}: inconsistent source year")
    facts, stats, missing = aggregate(rows, weights, year)
    with closing(
        sqlite3.connect((DIRECTORY / "survey.sqlite").as_uri() + "?mode=ro", uri=True)
    ) as survey:
        expected = pd.read_sql_query(
            "SELECT year,area,province,decile,n,w,net*w AS expected FROM cells WHERE year=?",
            survey,
            params=(year,),
        )
    actual = stats[expected.columns].sort_values(KEYS).reset_index(drop=True)
    pd.testing.assert_frame_equal(
        actual,
        expected.sort_values(KEYS).reset_index(drop=True),
        check_dtype=False,
        rtol=1e-11,
        atol=0.25,
    )
    print(year, len(facts), facts.code.nunique(), missing, flush=True)
    stats.to_parquet(tmp / f"checks_{year}.parquet", index=False)
    facts.to_parquet(tmp / f"items_{year}.parquet", index=False)


def classification():
    """Resolve SCI's detailed dictionary without confusing group codes with items."""
    import hbsir

    records = hbsir.api.metadata.commodities["sci_classification_1383"]["items"]
    return {entry["code"]: entry for entry in records.values() if entry["level"] == 5}


def label_for_year(entry, year):
    literal = entry["literal_title"]
    if isinstance(literal, dict):
        keys = [k for k in literal if k <= year]
        literal = literal[max(keys)] if keys else None
    return (literal or entry["title"]).strip()


def write_catalog(connection, observations):
    items = classification()
    annual = []
    catalog = []
    for code, records in observations.groupby("code"):
        first, last = int(records.year.min()), int(records.year.max())
        entry = items[int(code)]
        for year in records.year:
            annual.append((int(year), int(code), label_for_year(entry, int(year))))
        # HBSIR's food quantity is in survey kg, including the price fallback.
        # No unit for unsupported foods, tobacco, or any of the non-food groups.
        quantity = code // 10000 == 1 and code not in UNMEASURED_FOODS
        unit = "kg" if quantity and records.measured.sum() >= 5 else ""
        catalog.append((int(code), label_for_year(entry, last), unit, first, last))
    connection.executemany("INSERT INTO catalog VALUES (?,?,?,?,?)", catalog)
    connection.executemany("INSERT INTO item_years VALUES (?,?,?)", annual)
    # 11218 has only one reported quantity in all waves combined. Retain its
    # spending but do not advertise a quantity from a single observation.
    suppress_unusable_quantities(connection)


def suppress_unusable_quantities(connection):
    connection.execute("""
        UPDATE items SET qty=NULL, measured=0
        WHERE code IN (SELECT code FROM catalog WHERE unit='') AND measured>0
    """)


def publish(tmp):
    """Write all 14 years to a fresh DB and validate before replacing the old one."""
    out = tmp / "items.sqlite"
    with closing(sqlite3.connect(out)) as connection:
        connection.executescript("""
            PRAGMA journal_mode=OFF;
            PRAGMA synchronous=OFF;
            PRAGMA cache_size=-128000;
            CREATE TABLE items(
                year INTEGER NOT NULL, area TEXT NOT NULL, province INTEGER NOT NULL,
                decile INTEGER NOT NULL, code INTEGER NOT NULL, cost REAL NOT NULL,
                qty REAL, reporters INTEGER NOT NULL, measured INTEGER NOT NULL,
                PRIMARY KEY (code,year,area,province,decile),
                CHECK (reporters>=1 AND measured BETWEEN 0 AND reporters),
                CHECK ((qty IS NULL AND measured=0) OR
                       (qty IS NOT NULL AND qty>0 AND measured>0))
            ) WITHOUT ROWID;
            CREATE TABLE catalog(
                code INTEGER PRIMARY KEY, label TEXT NOT NULL, unit TEXT NOT NULL,
                first_year INTEGER NOT NULL, last_year INTEGER NOT NULL);
            CREATE TABLE item_years(
                year INTEGER, code INTEGER, label TEXT NOT NULL,
                PRIMARY KEY(code,year)
            ) WITHOUT ROWID;
        """)
        observed = []
        for year in YEARS:
            facts = pd.read_parquet(tmp / f"items_{year}.parquet")
            observed.append(
                facts.groupby(["code", "year"], as_index=False).measured.sum()
            )
            facts = facts[[*KEYS, "code", "cost", "qty", "reporters", "measured"]]
            facts = facts.sort_values(["code", *KEYS])
            facts.to_sql("items", connection, index=False, if_exists="append")
            stats = pd.read_parquet(tmp / f"checks_{year}.parquet")
            stats.to_sql("checks", connection, index=False, if_exists="append")
        write_catalog(connection, pd.concat(observed, ignore_index=True))
        connection.execute(
            "CREATE UNIQUE INDEX check_cell ON checks(year,area,province,decile)"
        )
        connection.execute("CREATE INDEX item_cell ON items(year,area,province,decile)")
        connection.execute("ANALYZE")
        connection.commit()
        errors = connection.execute("""
            WITH totals AS (
                SELECT year,area,province,decile,SUM(cost) AS amount,MAX(reporters) AS max_n
                FROM items GROUP BY year,area,province,decile
            )
            SELECT COUNT(*) FROM checks
            LEFT JOIN totals USING(year,area,province,decile)
            WHERE amount IS NULL OR max_n > n
               OR abs(amount + excluded - expected) > 0.25 + abs(expected)*1e-11
        """).fetchone()[0]
        if errors:
            raise ValueError(f"{errors} failed weighted reconciliations")
        print(
            "items",
            connection.execute("SELECT COUNT(*) FROM items").fetchone()[0],
            "catalog",
            connection.execute("SELECT COUNT(*) FROM catalog").fetchone()[0],
            "kg",
            connection.execute(
                "SELECT COUNT(*) FROM catalog WHERE unit='kg'"
            ).fetchone()[0],
        )
    out.replace(DATABASE)


def build(workers):
    os.chdir(ROOT)
    DIRECTORY.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=DIRECTORY) as folder:
        tmp = Path(folder)
        with ProcessPoolExecutor(max_workers=workers) as pool:
            futures = [pool.submit(extract, year, tmp) for year in reversed(YEARS)]
            for future in futures:
                future.result()
        publish(tmp)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workers", type=int, default=2)
    build(parser.parse_args().workers)
