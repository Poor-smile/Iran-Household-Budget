"""Import SCI's two 1404 household summary workbooks, separately from raw tables."""

from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
import pandas as pd
from openpyxl import load_workbook

from hbsir.api import api, defaults
from hbsir.schema_functions.standard_tables import season_name

YEAR = 1404
DECILES = {
    "C09New": "Net_Expenditure_Decile",
    "C10New": "Gross_Expenditure_Decile",
    "C11New": "Income_Decile",
    "C12New": "Province_Net_Expenditure_Decile",
    "C13New": "Province_Gross_Expenditure_Decile",
    "C14New": "Province_Income_Decile",
}


def read_sheet(path: Path, area: str) -> pd.DataFrame:
    # These .xls files actually contain Office Open XML.
    with path.open("rb") as stream:
        book = load_workbook(stream, read_only=True, data_only=True)
        try:
            if book.sheetnames != [path.stem]:
                raise ValueError(f"Unexpected sheets in {path.name}")
            rows = book.active.values
            names = next(rows)
            if len(names) != 136 or len(set(names)) != 136 or None in names:
                raise ValueError(f"Unexpected header in {path.name}")
            data = pd.DataFrame(rows, columns=names)
        finally:
            book.close()
    if (
        data.empty
        or not data.ADDRESS.str.fullmatch(area + r"[0-9]{10}", na=False).all()
    ):
        raise ValueError(f"Invalid household addresses in {path.name}")
    return data


def reconcile(data: pd.DataFrame) -> None:
    if data.ADDRESS.duplicated().any():
        raise ValueError("Duplicate household address")
    core = data[["weight", "NHazineh", "GHazineh", "Daramad", "C01"]]
    if (
        not np.isfinite(core).all().all()
        or (data.weight <= 0).any()
        or (data.C01 < 1).any()
    ):
        raise ValueError("Invalid weight, household size or annual totals")
    if not data[list(DECILES)].isin(range(10)).all().all():
        raise ValueError("Expected decile codes 0 through 9")
    # DARAMAD03/06/15 are gross wages. Subsidy (16) is already included in 11.
    income = [1, 2, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14]
    fields = {name.upper(): name for name in data}
    checks = [
        ("NHazineh", [f"H{i:02}" for i in range(1, 14)]),
        ("GHazineh", [f"K{i:02}" for i in range(1, 14)]),
        ("GHazineh", ["VKhorak", "VGheirehKhorak"]),
        ("Daramad", [fields[f"DARAMAD{i:02}"] for i in income]),
    ]
    for total, parts in checks:
        # Skip blank components only for reconciliation. Preserve source nulls.
        computed = data[parts].sum(axis=1, min_count=1)
        if not computed.eq(data[total]).all():
            raise ValueError(f"{total} does not reconcile with {parts}")


def normalize(data: pd.DataFrame) -> pd.DataFrame:
    reconcile(data)
    frame = data.rename(
        columns={
            "weight": "Weight",
            "NHazineh": "Net_Expenditure",
            "GHazineh": "Gross_Expenditure",
            "Daramad": "Income",
            "C01": "Members",
            "Fasl": "Season_Number",
        }
    )
    frame.insert(0, "ID", frame.ADDRESS.astype("UInt64"))
    frame.insert(0, "Year", YEAR)
    frame["Season_Number"] = pd.to_numeric(frame.Season_Number).astype("Int8")
    frame = season_name(frame)
    for attribute in ("Urban_Rural", "Province"):
        frame = api.add_attribute(frame, name=attribute)
    if frame[["Season", "Urban_Rural", "Province"]].isna().any().any():
        raise ValueError("Invalid season or location")
    for code, label in DECILES.items():
        frame[label] = (frame[code] + 1).astype("Int8")
    return frame


def main():
    source = defaults.dir.cleaned.parent / "summary" / str(YEAR)
    sheets = [
        read_sheet(source / f"Sum_{name}1404_New_HK.xls", prefix)
        for name, prefix in (("U", "1"), ("R", "2"))
    ]
    if not sheets[0].columns.equals(sheets[1].columns):
        raise ValueError("Urban and rural columns differ")
    frame = normalize(pd.concat(sheets, ignore_index=True))
    for area, group in frame.groupby("Urban_Rural", observed=True):
        if group.Province.nunique() != 31:
            raise ValueError(f"Incomplete provincial coverage in {area}")
        means = np.average(
            group[["Net_Expenditure", "Income"]], weights=group.Weight, axis=0
        )
        print(
            f"{area}: n={len(group)}, weighted annual net expenditure and income (IRR)={means}"
        )
    target = defaults.dir.cleaned / "summary" / f"{YEAR}.parquet"
    target.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=target.parent) as temp:
        staged = Path(temp) / target.name
        frame.to_parquet(staged, index=False)
        pd.testing.assert_frame_equal(frame, pd.read_parquet(staged), check_exact=True)
        staged.replace(target)
    print(f"Saved {frame.shape} to {target}")


if __name__ == "__main__":
    main()
