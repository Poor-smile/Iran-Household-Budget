"""Reproduce the policy brief from local HBSIR tables without network access."""

import numpy as np
import pandas as pd

import hbsir


def mean(rows: pd.DataFrame, field: str) -> float:
    valid = rows.dropna(subset=[field])
    return float(np.average(valid[field], weights=valid.Weight.astype(float)))


def share(rows: pd.DataFrame, field: str, total: str = "Net_Expenditure") -> float:
    valid = rows.dropna(subset=[total])
    weight = valid.Weight.astype(float)
    denominator = np.dot(weight, valid[total])
    if denominator <= 0:
        raise ValueError(f"Non-positive denominator for {field} / {total}")
    # Blank component cells have no contribution in the reconciled SCI totals.
    return 100 * np.dot(weight, valid[field].fillna(0)) / denominator


def main():
    keys = ["Year", "ID"]
    previous = hbsir.load_table("Weight", 1403, on_missing="error")
    previous = hbsir.add_attribute(previous, name="Urban_Rural")
    for name in ("Total_Income", "Total_Expenditure"):
        previous = previous.merge(
            hbsir.load_table(name, 1403, on_missing="error"),
            on=keys,
            how="left",
            validate="one_to_one",
        )
    survey = hbsir.load_table("Household_Summary", 1404, on_missing="error")
    np.testing.assert_array_equal(
        survey.VKhorak.fillna(0), survey.H01.fillna(0) + survey.H02.fillna(0)
    )
    for area, group in survey.groupby("Urban_Rural", observed=True):
        baseline = previous.loc[previous.Urban_Rural == area]
        print(f"{area}: n={len(baseline)}/{len(group)}")
        for year, rows in [(1403, baseline), (1404, group)]:
            print(
                f"  {year} missing income={rows.Income.isna().sum()}, "
                f"negative income={(rows.Income < 0).sum()}, "
                f"negative net expenditure={(rows.Net_Expenditure < 0).sum()}"
            )
        for field in ("Net_Expenditure", "Income"):
            before, after = mean(baseline, field), mean(group, field)
            print(f"  {field} nominal growth: {100 * (after / before - 1):.2f}%")
        print(f"  H04 / net: {share(group, 'H04'):.2f}%")
        for decile in (1, 10):
            part = group.loc[group.Net_Expenditure_Decile == decile]
            print(
                f"  Decile {decile}: n={len(part)}, "
                f"H01 / net={share(part, 'H01'):.2f}%, "
                f"K01 / gross={share(part, 'K01', 'Gross_Expenditure'):.2f}%, "
                f"subsidy / income={share(part, 'Daramad16', 'Income'):.2f}%"
            )
        if area == "Urban":
            for province in ("Tehran", "Bushehr"):
                local = group.loc[group.Province == province]
                print(
                    f"  {province}: n={len(local)}, H04 / net={share(local, 'H04'):.2f}%"
                )


if __name__ == "__main__":
    main()
