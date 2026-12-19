"""Audit local report engines against real aggregate data, without exporting any records."""

import json
from pathlib import Path
import sys
import time
from urllib.parse import urlencode

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from dashboard import backend as b, report_engine as e  # noqa: E402


def audit():
    assert not e.SUPPORTED.intersection(e.MISSING)
    assert e.SUPPORTED.union(e.MISSING) == set(range(1, 146))
    cat = b.trends.catalog(b.EXPENSE_LABELS, b.SOURCE_LABELS)
    results = {}
    for i in sorted(e.SUPPORTED - e.ORIGINAL):
        years = [e.SINGLE[i]] if i in e.SINGLE else list(range(1393, 1404))
        params = dict(id=i, years=",".join(map(str, years)), provinces="5,12,15,16")
        if i == 95:
            params.update(provinces="15", deciles="1")
        try:
            start = time.monotonic()
            data = e.request(urlencode(params), cat)
            json.dumps(data, allow_nan=False)
            assert all(len(vs) == len(years) for k, u, vs in data["rows"])
            assert set(data) == {"insight", "rows", "note", "warnings"}
            label, unit, values = data["rows"][0]
            print(
                i,
                round(time.monotonic() - start, 2),
                len(data["rows"]),
                label,
                values[-1],
                flush=True,
            )
            results[i] = dict(
                label=label,
                unit=unit,
                first=values[0],
                last=values[-1],
                rows=len(data["rows"]),
                warnings=len(data["warnings"]),
            )
        except Exception as exc:
            print("FAILED", i, type(exc).__name__, str(exc)[:180], flush=True)
    (ROOT / "temp/report-audit.json").write_text(
        json.dumps(results, ensure_ascii=False), encoding="utf8"
    )
    assert set(results) == e.SUPPORTED - e.ORIGINAL


if __name__ == "__main__":
    audit()
