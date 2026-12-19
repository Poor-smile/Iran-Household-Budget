"""Import local SCI archives and validate the 1404 wave before publishing tables."""

from contextlib import contextmanager
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
from bssir import archive_handler

import hbsir
from hbsir.api import api, defaults

YEAR = 1404
KEY = ["Year", "ID"]


@contextmanager
def staging():
    """Keep intermediate data and derived caches separate from previous runs."""
    original = defaults.dir
    with TemporaryDirectory(dir=defaults.local_dir) as tmp:
        defaults.dir = original.model_copy(
            update={
                k: Path(tmp) / k for k in ("unpacked", "extracted", "cleaned", "cached")
            }
        )
        try:
            yield defaults.dir
        finally:
            defaults.dir = original


def check_households():
    weights = hbsir.load_table("Weight", YEAR, on_missing="error")
    if (
        weights.empty
        or weights[KEY].isna().any().any()
        or weights.duplicated(KEY).any()
    ):
        raise ValueError("Missing or duplicate household keys in the weight table")
    values = weights.Weight.to_numpy(dtype=float, na_value=np.nan)
    if not (np.isfinite(values) & (values > 0)).all():
        raise ValueError("Missing, non-finite or non-positive household weight")
    households = hbsir.load_table("household_information", YEAR, on_missing="error")
    if (
        households.duplicated(KEY).any()
        or households.Weight.isna().any()
        or len(households) != len(weights)
    ):
        raise ValueError("Household IDs and weight IDs do not match one-to-one")
    if households.Season.isna().any():
        raise ValueError("Invalid survey season")
    households = hbsir.add_attribute(households, name="Urban_Rural")
    if set(households.Urban_Rural) != {"Urban", "Rural"}:
        raise ValueError("Expected both urban and rural households")
    return households


def check_totals(households):
    for table, field in (
        ("Total_Expenditure", "Net_Expenditure"),
        ("Total_Income", "Income"),
    ):
        totals = hbsir.load_table(table, YEAR, on_missing="error")
        joined = households.merge(totals, on=KEY, how="outer", validate="one_to_one")
        if joined.Weight.isna().any():
            raise ValueError(f"{table} contains unknown household IDs")
        for area, group in joined.groupby("Urban_Rural", observed=True):
            valid = group.dropna(subset=[field])
            if valid.empty or not np.isfinite(valid[field]).all():
                raise ValueError(f"Invalid {area} {field}")
            mean = np.average(valid[field], weights=valid.Weight)
            print(
                f"{area} {field}: n={len(group)}, missing={len(group) - len(valid)}, "
                f"weighted mean (rials)={mean:,.0f}"
            )


def main():
    target = defaults.dir
    source = target.original / str(YEAR)
    if not source.is_dir() or not any(p.is_file() for p in source.iterdir()):
        raise SystemExit(
            f"Place the 1404 survey archive, Access or CSV files in {source}"
        )
    if any(target.cleaned.glob(f"{YEAR}_*.parquet")) or any(
        target.cached.glob(f"*_{YEAR}.*")
    ):
        raise SystemExit(
            "Local 1404 tables already exist. Import into a fresh data directory."
        )
    names = [name for name, _ in api.utils.create_table_year_pairs("all", YEAR)]
    with staging() as paths:
        archive_handler.unpack([YEAR], lib_defaults=defaults, replace=False)
        archive_handler.extract([YEAR], lib_defaults=defaults, replace=False)
        for name in names:
            table = hbsir.load_table(name, YEAR, form="cleaned", on_missing="create")
            if table.empty or "ID" not in table:
                raise ValueError(f"Missing data or ID in {name}")
            print(f"{name}: {len(table):,}")
        check_totals(check_households())
        target.cleaned.mkdir(exist_ok=True, parents=True)
        for name in names:
            file = paths.cleaned / f"{YEAR}_{name}.parquet"
            file.rename(target.cleaned / file.name)
    print(f"Imported {len(names)} tables into {target.cleaned}")


if __name__ == "__main__":
    main()
