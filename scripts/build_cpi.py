"""Reproduce the national CPI downloads with python scripts/build_cpi.py input.xlsx.

Input: https://files.irdatahub.com/CPI/CPI-groups-total.xlsx
The published series uses the SCI all-household price index, base 1400 = 100.
Tir 1405 workbook SHA-256:
a637085d82a59d89169d0af0955c40d515232dae284b6ba282d2d9e651eb4676
"""

import argparse
import csv
import json
import math
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory

from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[1]
SOURCE = "https://irdatahub.com/cpi/groups/"
# SCI monthly statements after the workbook cutoff. The one-decimal
# releases are displayed separately from the completed survey years.
# Month, all-household index, monthly, same month last year, rolling year.
RELEASES_1405 = [
    (5, 700.1, 3.4, 89.0, 69.9),
    (6, 729.8, 4.2, 89.8, 73.6),
    (7, 761.8, 4.4, 88.7, 76.8),
    (8, 797.5, 4.7, 91.0, 80.1),
]
RELEASE_SOURCES = [
    "https://nournews.ir/fa/news/341860/تورم-مرداد-اعلام-شد",
    "https://www.tasnimnews.ir/fa/news/1405/07/08/3710197/",
    "https://www.tasnimnews.ir/fa/news/1405/08/06/3733225/",
    "https://www.tasnimnews.ir/fa/news/1405/09/13/3764855/",
]
SHEETS = {
    "index": ("شاخص", 0),
    "mom": ("تورم ماهانه", 1),
    "yoy": ("تورم نقطه‌ای", 12),
    "rate": ("تورم سالانه", 23),
}
YEAR = "سال"
INDEX = "شاخص کل کشور (۱۴۰۰ = ۱۰۰)"
HEADERS = {
    "annual": [YEAR, "میانگین سالانهٔ " + INDEX, "تغییر میانگین نسبت به سال قبل (درصد)"],
    "monthly": [
        YEAR,
        "ماه",
        INDEX,
        "تورم ماهانه (درصد)",
        "تورم نقطه‌به‌نقطه (درصد)",
        "تورم دوازده‌ماهه (درصد)",
    ],
}


def extract(path):
    with closing(load_workbook(path, read_only=True, data_only=True)) as book:
        title = book["راهنما"]["A1"].value
        if not isinstance(title, str) or "کل خانوارهای کشور" not in title:
            raise ValueError("Expected the all-household national workbook")
        series = {}
        for field, (name, offset) in SHEETS.items():
            rows = book[name].iter_rows(max_col=4, values_only=True)
            if next(rows)[3] != "شاخص کل" or next(rows) != (
                "Year",
                "Month",
                "Month name",
                "All items",
            ):
                raise ValueError(f"{name}: unexpected columns")
            values = []
            for i, (year, month, _, v) in enumerate(rows, offset):
                if (year, month) != (1390 + i // 12, 1 + i % 12):
                    raise ValueError(
                        f"{name}: missing, duplicate or unordered month at {i}"
                    )
                if (
                    isinstance(v, bool)
                    or not isinstance(v, (float, int))
                    or not math.isfinite(v)
                    or (field == "index" and v <= 0)
                ):
                    raise ValueError(f"{name}: invalid value in {year}/{month}")
                values.append(v)
            if len(values) + offset != 184:
                raise ValueError(f"{name}: expected the release through Tir 1405")
            series[field] = [None] * offset + values
    monthly = [
        dict(
            year=1390 + i // 12,
            month=i % 12 + 1,
            **{k: v[i] for k, v in series.items()},
        )
        for i in range(len(series["index"]))
    ]
    for month, index, mom, yoy, rate in RELEASES_1405:
        monthly.append(
            dict(year=1405, month=month, index=index, mom=mom, yoy=yoy, rate=rate)
        )
    return calculate(monthly)


def calculate(monthly):
    # Keep the rates from the workbook. Its four-decimal index is less
    # precise than the underlying levels used to publish the rates.
    levels = [r["index"] for r in monthly]
    annual = []
    for i, row in enumerate(monthly):
        for field, (name, offset) in SHEETS.items():
            if field == "index":
                continue
            if i < offset:
                if row[field] is not None:
                    raise ValueError(f"{name}: expected an unavailable comparison")
                continue
            ratio = (
                math.fsum(levels[i - 11 : i + 1]) / math.fsum(levels[i - 23 : i - 11])
                if field == "rate"
                else levels[i] / levels[i - offset]
            )
            # The late 1405 bulletins round both levels and rates to tenths.
            tolerance = 0.07 if i >= 184 else 0.001
            if row[field] is None or abs(row[field] - 100 * (ratio - 1)) > tolerance:
                raise ValueError(f"{name}: inconsistent rate in month {i + 1}")
        if row["month"] == 12:
            mean = math.fsum(levels[i - 11 : i + 1]) / 12
            rate = 100 * (mean / annual[-1]["index"] - 1) if annual else None
            annual.append(dict(year=row["year"], index=mean, rate=rate))
    if not math.isclose(annual[10]["index"], 100, abs_tol=0.00005):
        raise ValueError("Expected base year 1400 = 100")
    return dict(
        annual=annual, monthly=monthly, source=SOURCE, releases1405=RELEASE_SOURCES
    )


def write(payload, destination):
    destination.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=destination) as folder:
        stage = Path(folder)
        (stage / "cpi.json").write_text(
            json.dumps(
                payload, ensure_ascii=False, allow_nan=False, separators=(",", ":")
            )
            + "\n",
            encoding="utf-8",
            newline="\n",
        )
        for kind, names in HEADERS.items():
            with (stage / f"cpi-{kind}.csv").open(
                "w", encoding="utf-8-sig", newline=""
            ) as file:
                writer = csv.writer(file)
                writer.writerow(names)
                writer.writerows(row.values() for row in payload[kind])
        for file in stage.iterdir():
            file.replace(destination / file.name)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workbook", type=Path)
    parser.add_argument("--output", type=Path, default=ROOT / "dashboard" / "public")
    args = parser.parse_args()
    payload = extract(args.workbook)
    write(payload, args.output)
    print(f"{len(payload['annual'])} complete years, {len(payload['monthly'])} months")
