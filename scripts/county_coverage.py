"""Audit 1404 sampling geography. Export county sample sizes only, without IDs."""

import csv
import json
from pathlib import Path
import re

import pandas as pd
import yaml

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "output/trends/county-coverage-1404.csv"


def county_names():
    """Match the Persian comments to the year-specific HBSIR codebook entries."""
    text = (ROOT / "src/hbsir/metadata/id_information.yaml").read_text(encoding="utf-8")
    fields = yaml.safe_load(text)["County"]["name"]
    english = {
        code: value[max(y for y in value if y <= 1404)]
        if isinstance(value, dict)
        else value
        for code, value in fields.items()
    }
    names = {}
    code = None
    for line in (
        text.split("\nCounty:")[1]
        .split("\nGeoDiv:")[0]
        .split("\n  name:")[1]
        .splitlines()
    ):
        match = re.match(r"^    (\d+):", line)
        if match:
            code = int(match[1])
        entry, _, comment = line.partition("#")
        if comment and entry.partition(":")[2].strip() == english.get(code):
            names[code] = comment.strip()
    return names


def audit():
    path = ROOT / "Data/HBSIR/4_cleaned/summary/1404.parquet"
    frame = pd.read_parquet(path, columns=["ADDRESS", "ID", "block"])
    address = frame.ADDRESS.astype("string")
    # Guide p. 5: area, province, county, cluster, household sequence.
    assert address.notna().all() and address.is_unique
    assert address.str.fullmatch(r"[12]\d{10}").all()
    assert address.eq(frame.ID.astype("string")).all()
    sizes = address.str[1:5].astype(int).value_counts().sort_index()
    geo = json.loads((ROOT / "dashboard/public/iran.json").read_text(encoding="utf-8"))
    provinces = {
        f["properties"]["code"]: f["properties"]["name"] for f in geo["features"]
    }
    names = county_names()
    assert set(sizes.index) <= names.keys()
    assert sizes.sum() == len(frame)
    print(
        "households, provinces, county codes, clusters, distinct block values:",
        len(frame),
        address.str[1:3].nunique(),
        len(sizes),
        address.str[:9].nunique(),
        frame.block.nunique(),
    )
    print("counties with n < 30:", (sizes < 30).sum())
    OUT.parent.mkdir(exist_ok=True, parents=True)
    with OUT.open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(
            [
                "سال",
                "استان",
                "کد ترکیبی استان و شهرستان",
                "نام شهرستان طبق HBSIR",
                "تعداد خانوار نمونه بدون وزن",
                "ملاحظه",
            ]
        )
        for code, n in sizes.items():
            writer.writerow(
                [
                    1404,
                    provinces[code // 100],
                    f"{code:04}",
                    names[code],
                    n if n >= 5 else "",
                    "کمتر از پنج خانوار، تعداد پنهان است"
                    if n < 5
                    else "نمونه کمتر از ۳۰ خانوار"
                    if n < 30
                    else "فقط پوشش نمونه",
                ]
            )


if __name__ == "__main__":
    audit()
