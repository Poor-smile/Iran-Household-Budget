"""Build weighted component sums. Check every cell against published aggregates."""

import os
import sqlite3
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
import pandas as pd

if __package__:
    from . import build_data as build
else:
    import build_data as build

db = build.db
if __package__:
    from .components import GROUPS, FIELDS, RAW
else:
    from components import GROUPS, FIELDS, RAW


def main():
    os.chdir(db.ROOT.parent)
    import hbsir as h

    defaults = h.api.defaults
    defaults.functions.load_table.on_missing = "error"
    defaults.functions.load_external_table.on_missing = "error"
    dest = db.DATABASE.with_name("earnings.sqlite")
    with TemporaryDirectory(dir=dest.parent) as tmp:
        defaults.dir.cached = Path(tmp) / "cache"
        out = Path(tmp) / dest.name
        with (
            closing(sqlite3.connect(out)) as con,
            closing(
                sqlite3.connect(db.DATABASE.as_uri() + "?mode=ro", uri=True)
            ) as survey,
        ):
            for year in range(1404, 1389, -1):
                frame = build.households(h, year)
                if year == 1404:
                    parts = h.load_table(
                        "Household_Summary", year, on_missing="error"
                    ).set_index("ID")
                    parts = parts.rename(columns=str.upper)[RAW].astype(float)
                else:
                    data = h.load_table("Income_Breakdown", year, on_missing="error")
                    parts = data.pivot(
                        index="ID", columns="Income_Type", values="Income"
                    )
                    print(year, "missing", set(FIELDS) - set(parts), flush=True)
                    parts = parts.reindex(index=frame.index, columns=FIELDS).astype(
                        float
                    )
                    for key, fields in GROUPS.items():
                        np.testing.assert_allclose(
                            parts[fields].sum(axis=1), frame[key].fillna(0), atol=0.01
                        )
                valid = frame.income.notna()
                rows = frame[list(db.KEYS)].copy()
                rows["ni"] = valid.astype(int)
                rows["people_i"] = frame.wi * frame.members
                rows["income_check"] = frame.wi * frame.income
                rows = rows.join(parts.fillna(0).mul(frame.wi, axis=0), validate="1:1")
                cells = rows.groupby(list(db.KEYS)).sum().sort_index()
                existing = (
                    pd.read_sql(
                        "select * from cells where year=?", survey, params=(year,)
                    )
                    .set_index(list(db.KEYS))
                    .sort_index()
                )
                assert existing.index.equals(cells.index)
                np.testing.assert_allclose(
                    cells.pop("income_check"),
                    existing.income * existing.wi,
                    rtol=1e-11,
                    atol=0.1,
                )
                cells.reindex(
                    columns=["ni", "people_i"] + FIELDS + RAW
                ).reset_index().to_sql("earnings", con, index=False, if_exists="append")
                print(year, int(cells.ni.sum()), flush=True)
            con.execute(
                "create unique index cells on earnings(year,area,province,decile)"
            )
            con.commit()
        os.replace(out, dest)


if __name__ == "__main__":
    main()
