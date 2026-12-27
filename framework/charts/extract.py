"""Reproduce the chart inputs using approved application aggregates only.
Run at the repository root with .venv and the private local installations.
The temporary JSON is for validation only. Never copy it to a web root.
"""

import json
import os
from pathlib import Path
import sys
import argparse
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]


def extract(target):
    sys.path.insert(0, str(ROOT))
    sys.path.insert(0, str(ROOT / "framework"))
    os.environ["HBSIR_PUBLIC"] = "1"
    from dashboard import backend as b, report_jobs as jobs
    from dashkit.engine import Project

    cat = b.trends.catalog(b.EXPENSE_LABELS, b.SOURCE_LABELS)
    out = {}
    for i, r in jobs.catalogue().items():
        key = f"report-{i}"
        out[key] = entry = dict(
            id=key,
            question=r["question"],
            title=r["title"],
            reason=r["reason"],
            family=r["family"],
        )
        if r["reason"]:
            continue
        v = r["preset"]
        query = jobs.checked(jobs.encode(v), cat)

        def captured(selection, data, cat):
            entry.update(opt=jobs.options(selection[0], cat), data=data)
            return b""

        with patch.object(jobs, "_layout", captured):
            jobs.registry.cache_clear()
            jobs.layout(query, cat)
        assert "data" in entry, i
        print(i, flush=True)
    for project in ("budget", "power", "hourly", "starter"):
        proj = Project(ROOT / "framework" / "projects" / project)
        for metric in proj.config["metrics"]:
            key = project + "-" + metric["id"]
            r = proj.query(
                {"metric": metric["id"], "regions": ",".join(metric["regions"])}
            )
            out[key] = dict(
                id=key, title=metric["label"], data=r, version=proj.config["version"]
            )
    target.write_text(
        json.dumps(out, ensure_ascii=False, allow_nan=False), encoding="utf-8"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    target = parser.parse_args().out
    if not target.resolve().is_relative_to((ROOT / "temp").resolve()):
        raise ValueError("use a private path under temp")
    extract(target)
