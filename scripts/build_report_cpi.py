"""Validate and extract annual CPI group averages from the archived local workbooks."""

import json
from pathlib import Path
from statistics import mean

import openpyxl

ROOT = Path(__file__).resolve().parents[1]
src = ROOT / "temp/econ_cpi"
national = json.loads((ROOT / "dashboard/public/cpi.json").read_text("utf8"))
indices = {r["year"]: r["index"] for r in national["annual"]}
out = {}
for scope in ("total", "urban", "rural"):
    wb = openpyxl.load_workbook(
        src / f"CPI-groups-{scope}.xlsx", read_only=True, data_only=True
    )
    records = iter(wb["شاخص"].values)
    labels = next(records)
    next(records)
    waves = {(r[0], r[1]): r for r in records if r[0] in indices}
    assert len(waves) == 12 * len(indices) and labels[3] == "شاخص کل"
    out[scope] = {}
    for i, label in enumerate(labels):
        if i < 3 or not label or labels.count(label) > 1:
            continue

        def annual(y):
            vals = [waves[y, m][i] for m in range(1, 13)]
            if all(isinstance(v, (float, int)) and v > 0 for v in vals):
                return mean(vals)

        series = {y: annual(y) for y in indices}
        if series[1400] and abs(series[1400] - 100) < 0.02 and series[1403]:
            out[scope][label] = series
    wb.close()
    print(scope, len(out[scope]), out[scope]["شاخص کل"][1400])
assert all(abs(out["total"]["شاخص کل"][y] - v) < 1e-6 for y, v in indices.items())
(ROOT / "dashboard/report_cpi.json").write_text(
    json.dumps(out, ensure_ascii=False), encoding="utf8"
)
