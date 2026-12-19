"""Reproduce national item estimates directly from cleaned HBSIR input files."""

from pathlib import Path

import numpy as np
import pandas as pd


ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / "Data/HBSIR/4_cleaned"
ENERGY = {45111, 45211, 45212, *range(45311, 45315), *range(45411, 45415)}
FEES = {45113, 45213}
BIRDS = 11233


def weights(year):
    if year < 1396:
        table = pd.read_parquet(ROOT / "Data/External_Data/hbsir_weights.parquet")
        series = table.xs(year, level="Year").Weight
    else:
        table = pd.read_parquet(BASE / f"{year}_household_information.parquet")
        series = table.set_index("ID").Weight
    series = series.astype(float)
    if (
        not series.index.is_unique
        or series.index.hasnans
        or not (np.isfinite(series) & series.gt(0)).all()
    ):
        raise ValueError(f"{year}: invalid survey weights")
    return series


def annual_mean(table, measure, weight):
    values = table[measure].astype(float)
    if not np.isfinite(values).all() or not table.ID.isin(weight.index).all():
        raise ValueError(f"Missing measure or unmatched weight for {measure}")
    household = values.groupby(table.ID).sum().reindex(weight.index, fill_value=0)
    return 12 * np.average(household, weights=weight)


def inspect_year(year):
    weight = weights(year)
    food = pd.read_parquet(
        BASE / f"{year}_food.parquet",
        columns=["ID", "Commodity_Code", "Kilos", "Grams", "Price", "Expenditure"],
    )
    food = food.loc[food.ID.isin(weight.index)].copy()
    observed = food.Kilos.notna() | food.Grams.notna()
    estimate = ~observed & food.Price.gt(0) & food.Expenditure.gt(0)
    amount = (
        food.Kilos.astype(float).fillna(0) + food.Grams.astype(float).fillna(0) / 1000
    )
    amount.loc[estimate] = (
        food.loc[estimate, "Expenditure"].astype(float) / food.loc[estimate, "Price"]
    )
    food["quantity"] = amount.where(amount > 0)
    food["estimated"] = estimate
    coverage = food.groupby("Commodity_Code").agg(
        records=("ID", "size"),
        valid=("quantity", "count"),
        imputed=("estimated", "sum"),
    )
    birds = food.loc[food.Commodity_Code == BIRDS]
    home = pd.read_parquet(
        BASE / f"{year}_home.parquet",
        columns=["ID", "Commodity_Code", "Expenditure"],
        filters=[("Commodity_Code", ">=", 45000), ("Commodity_Code", "<", 46000)],
    )
    if birds.empty or set(home.Commodity_Code) != ENERGY | FEES:
        raise ValueError(f"{year}: missing or changed item codes")
    direct = home.loc[home.Commodity_Code.isin(ENERGY)]
    print(
        year,
        len(weight),
        birds.ID.nunique(),
        int(birds.estimated.sum()),
        f"{annual_mean(birds, 'quantity', weight):.6f}",
        f"{annual_mean(direct, 'Expenditure', weight):.2f}",
        f"{annual_mean(home, 'Expenditure', weight):.2f}",
    )
    return coverage


def main():
    print(
        "Year households reporting_birds imputed_rows kg_per_hh direct_IRR full_045_IRR"
    )
    by_wave = pd.concat({year: inspect_year(year) for year in range(1390, 1404)})
    by_code = by_wave.groupby(level=1).sum()
    print("food row totals:", by_code.sum().to_dict())
    print("codes without usable amounts:", by_code[by_code.valid == 0].index.tolist())
    print(
        "incomplete:", by_code[(by_code.valid > 0) & (by_code.valid < by_code.records)]
    )
    for year, wave in by_wave.groupby(level=0):
        absent = by_code.index.difference(wave.index.get_level_values(1))
        if len(absent):
            print(year, "unobserved codes:", absent.tolist())


if __name__ == "__main__":
    main()
