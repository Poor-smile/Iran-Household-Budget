"""Refresh dashboard/public/home-data.json with .venv/Scripts/python -B scripts/build_home_data.py.

Uses the same read-only aggregates and coverage rules as the explorer. Trends
converts annual household rials to tomans once. Income uses valid income weights
(wi), expenditure uses all survey weights (w). Only money is CPI-adjusted.
"""

import json
import math
from pathlib import Path
import sys
import tempfile
from urllib.parse import urlencode

ROOT = Path(__file__).resolve().parents[1]
if __name__ == "__main__":
    sys.path.insert(0, str(ROOT))

from dashboard import backend, combined, report_inputs, trends  # noqa: E402


def example(cat, factors, base_year):
    years = list(range(1394, 1404))
    filters = dict(
        items="c11211",
        years=",".join(map(str, years)),
        provinces="all",
        deciles="all",
        areas="all",
        basis="household",
    )
    (series,) = combined.query(urlencode(filters, safe=",") + "&split=none", cat)[
        "series"
    ]
    points = series["points"]
    if [p["year"] for p in points] != years or any(
        p["small"] or None in p["values"] for p in points
    ):
        raise ValueError("Incomplete combined series")
    endpoints = [points[0], points[-1]]
    query = urlencode(
        dict(filters, price=base_year, mode="none", sort=2, kind="expense"), safe=","
    )
    return dict(
        label=series["label"],
        query=query,
        years=[p["year"] for p in endpoints],
        notes=[p["note"] for p in endpoints],
        values=[
            [
                v if i in (2, 3) else v * factors[p["year"]]
                for i, v in enumerate(p["values"])
            ]
            for p in endpoints
        ],
    )


def build():
    cat = trends.catalog(backend.EXPENSE_LABELS, backend.SOURCE_LABELS)
    years = cat["years"][-10:]
    year = years[-1]
    if years != list(range(year - 9, year + 1)) or len(cat["provinces"]) != 31:
        raise ValueError("Incomplete home geography or time coverage")
    cpi = json.loads((backend.PUBLIC / "cpi.json").read_text(encoding="utf-8"))
    annual = {r["year"]: r for r in cpi["annual"]}
    factors = {y: annual[year]["index"] / row["index"] for y, row in annual.items()}

    def series(items, period, *, area="all", split="item"):
        query = urlencode(
            dict(
                items=items,
                years=",".join(map(str, period)),
                areas=area,
                split=split,
                basis="household",
                metric="cost",
            )
        )
        rows = trends.query(query, cat)["series"]
        result = {}
        for row in rows:
            points = row["points"]
            if [p["year"] for p in points] != period or any(
                p["value"] is None or (p["n"] or 0) < 30 for p in points
            ):
                raise ValueError("Missing or too small home aggregate")
            result[row["id"]] = [p["value"] * factors[p["year"]] for p in points]
        return result

    areas = {
        key: series("income,net", years, area=key) for key in ("all", *trends.AREAS)
    }
    income = series("income", [year], split="province")
    net = series("net", [year], split="province")
    provinces = [
        dict(
            id=p["id"],
            label=p["label"],
            income=income[str(p["id"])][0],
            net=net[str(p["id"])][0],
        )
        for p in cat["provinces"]
    ]
    total = areas["all"]["net"][-1]
    amounts = series(",".join(backend.EXPENSES), [year])
    if total <= 0 or not math.isclose(sum(a[0] for a in amounts.values()), total):
        raise ValueError("Expense groups do not reconcile to national net expenditure")
    labels = dict(zip(backend.EXPENSES, backend.EXPENSE_LABELS))
    labels["h04"] = "مسکن، آب و انرژی"
    expenses = [
        dict(id=code, label=labels[code], amount=value, share=100 * value / total)
        for code, (value,) in amounts.items()
    ]
    expenses.sort(key=lambda item: item["share"], reverse=True)
    reports = report_inputs.inputs()
    return dict(
        year=year,
        baseYear=year,
        years=years,
        areas=areas,
        provinces=provinces,
        expenses=expenses,
        inflation=dict(year=year, rate=annual[year]["rate"]),
        reports=dict(
            available=sum(not r["reason"] for r in reports),
            total=len(reports),
            families=len({r["family"] for r in reports}),
        ),
        combined=example(cat, factors, year),
    )


def write(path=backend.PUBLIC / "home-data.json"):
    payload = json.dumps(
        build(), ensure_ascii=False, allow_nan=False, separators=(",", ":")
    )
    with tempfile.TemporaryDirectory(dir=path.parent) as work:
        temp = Path(work) / path.name
        temp.write_text(payload, encoding="utf-8")
        temp.replace(path)


if __name__ == "__main__":
    write()
