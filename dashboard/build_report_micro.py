"""Rebuild private local report inputs. Never ship this directory with the site."""

import argparse
import os
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
import pandas as pd

if __package__:
    from . import build_data
else:
    import build_data

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "Data/dashboard/report_micro"
SRC = ROOT / "Data/HBSIR/4_cleaned"


def extra(frame, year):
    def table(name):
        return pd.read_parquet(SRC / f"{year}_{name}.parquet")

    def assign(key, data, column):
        frame[key] = data.groupby("ID")[column].sum(min_count=1)

    if year == 1404:
        rec = pd.read_parquet(SRC / "summary/1404.parquet").set_index("ID")
        frame["local"] = rec.Province_Net_Expenditure_Decile
        return
    people = table("members_properties")
    head = (
        people[people.Relationship.eq("Head")]
        .drop_duplicates("ID", keep=False)
        .set_index("ID")
    )
    for k in ["Age", "Activity_Status", "Sex", "Is_Literate"]:
        frame[k] = head[k]
    age = people.Age
    for k, v in {
        "school": people.Relationship.eq("Child") & age.between(6, 17),
        "child": age.lt(18),
        "senior": age.ge(65),
        "workers": people.Activity_Status.eq("Employed"),
    }.items():
        frame[k] = v.groupby(people.ID).sum()
    jobs = table("employment_income")
    jobs = jobs[
        jobs.Employment_Status.eq("Employed")
        & jobs.Member_Number.eq(jobs.ID.map(head.Member_Number))
    ].copy()
    jobs = jobs.drop_duplicates("ID", keep=False).set_index("ID")
    valid = jobs.Working_Hours_per_Day.between(
        1, 24
    ) & jobs.Working_Day_per_Week.between(1, 7)
    frame["hours"] = (
        jobs.Working_Hours_per_Day.astype(float) * jobs.Working_Day_per_Week
    ).where(valid)
    frame["wage"] = jobs.Monthly_Net_Income
    frame["sector"] = jobs.Sector
    home = table("home")
    assign("deposit", home[home.Commodity_Code.eq(42212)], "Security_Deposit")
    assign(
        "rent",
        home[
            home.Commodity_Code.isin([41111, 41112])
            & home.Provision_Method.eq("Purchase")
        ],
        "Expenditure",
    )
    if year == 1403:
        housing = table("house_specifications").set_index("ID")
        for k in (
            "Tenure",
            "House_Area",
            "Number_of_Rooms",
            "Pipe_Water",
            "Electricity",
            "Internet",
            "Natural_Gas",
            "Car",
            "Motorcycle",
            "PC",
            "Washing_Machine",
            "Cellphone",
        ):
            frame[k] = housing[k]
        inv = table("investment")
        for prefix in [33, 34]:
            purchased = inv[
                inv.Provision_Method.eq("Purchase")
                & (inv.Commodity_Code // 1000).eq(prefix)
            ]
            assign("buy" + str(prefix), purchased, "Expenditure")
        assign(
            "sale", inv[inv.Provision_Method.eq("Secondhand_Sale")], "Secondhand_Sale"
        )


def detail(frame, rows, out):
    pos = frame.index.get_indexer(rows.ID)
    if (pos < 0).any():
        raise ValueError("Unmatched expenditure")
    code = rows.Commodity_Code.fillna(0).to_numpy(dtype=np.int32)
    cost = rows.Net_Expenditure.to_numpy(dtype=float)
    qty = pd.to_numeric(rows.Amount, errors="coerce").to_numpy(dtype=float)
    qty = np.where(
        rows.Table_Name.eq("food") & (qty > 0) & np.isfinite(qty), qty, np.nan
    )
    how = rows.Provision_Method
    # Never retain survey household identifiers. A row offset joins only one wave.
    facts = pd.DataFrame(
        dict(
            pos=pos.astype(np.int32),
            code=code,
            cost=cost,
            qty=qty,
            method=np.select(
                [how.eq("Purchase"), how.eq("Home_Production"), how.isna()],
                [1, 2, 0],
                default=3,
            ).astype("int8"),
        )
    )
    food = facts[(code // 1000 == 11) & (cost > 0)]
    frame["food_groups"] = (
        (food.code // 100)
        .groupby(food.pos)
        .nunique()
        .reindex(range(len(frame)), fill_value=0)
        .to_numpy()
    )
    frame["housing"] = np.bincount(
        pos,
        weights=np.where((code >= 41000) & (code < 44000), cost, 0),
        minlength=len(frame),
    )
    facts.sort_values("code", kind="stable").to_parquet(
        out, index=False, compression="zstd", row_group_size=16384
    )


def build(year):
    os.chdir(ROOT)
    import hbsir as h

    defaults = h.api.defaults
    defaults.functions.load_table.on_missing = "error"
    defaults.functions.load_external_table.on_missing = "error"
    OUT.mkdir(exist_ok=True, parents=True)
    with TemporaryDirectory(dir=OUT) as tmp:
        folder = Path(tmp)
        defaults.dir.cached = folder / "cache"

        class Capture:
            def load_table(self, name, *args, **kwargs):
                result = h.load_table(name, *args, **kwargs)
                if name == "Expenditures":
                    self.items = result
                return result

        reader = Capture()
        frame = build_data.households(reader, year)
        extra(frame, year)
        if year != 1404:
            detail(frame, reader.items, folder / f"{year}_items.parquet")
        frame.to_parquet(folder / f"{year}.parquet", index=False, compression="zstd")
        for f in folder.glob("*.parquet"):
            f.replace(OUT / f.name)
    print(year, len(frame), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--years", default="1390-1404")
    parser.add_argument("--workers", type=int, default=2)
    args = parser.parse_args()
    with ProcessPoolExecutor(max_workers=args.workers) as pool:
        list(pool.map(build, sorted(build_data.year_list(args.years), reverse=True)))
