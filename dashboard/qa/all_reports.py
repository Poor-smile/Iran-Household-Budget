"""Run from the repository root with the private aggregate databases installed.

Using the same Python environment and local data, run once in the old checkout:
  python -B dashboard/qa/all_reports.py --out temp/reference.json --layout-only
Then in the new checkout:
  python -B dashboard/qa/all_reports.py --compare temp/reference.json --out temp/reports-audit.json

This audit uses public-mode disclosure rules. Only manifests, aggregate digests,
metadata and check results are persisted, never rows, report contents or PDFs.
"""

import argparse
from contextlib import closing
from hashlib import sha256
import io
import json
import math
import os
from pathlib import Path
import re
import sqlite3
import subprocess
import sys
import time
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]


def digest(value):
    return sha256(
        json.dumps(
            value,
            ensure_ascii=False,
            sort_keys=True,
            allow_nan=False,
            separators=(",", ":"),
        ).encode()
    ).hexdigest()


def require(condition, label):
    if not condition:
        raise AssertionError(label)


def verify_income_cost(backend, jobs, cat):
    """Rebuild report 1 in fixed 1404 tomans independently of the combined query."""
    growth = {}
    with closing(
        sqlite3.connect(backend.DATABASE.as_uri() + "?mode=ro", uri=True)
    ) as db:
        for area in ("Urban", "Rural"):
            # Start with all cells, not the public subset. These are national aggregates.
            actual = db.execute(
                """SELECT year, SUM(income*wi)/SUM(wi), SUM(net*w)/SUM(w)
                   FROM cells WHERE area=? AND year IN (1403,1404)
                   GROUP BY year ORDER BY year""",
                (area,),
            ).fetchall()
            params = dict(
                jobs.catalogue()[1]["preset"],
                areas=[area],
                years=[1403, 1404],
                price=1404,
            )
            query = jobs.checked(jobs.encode(params), cat)
            selection, _, _ = jobs.parse(query, cat)
            points = jobs.original(selection, cat)["series"]["points"]
            require(len(actual) == len(points) == 2, "policy periods")
            for (year, income, net), point in zip(actual, points):
                require(year == point["year"], "policy dates")
                factor = jobs.engine.ANNUAL[1404] / jobs.engine.ANNUAL[year] / 10
                for observed, raw in zip(point["values"][:2], (income, net)):
                    require(
                        math.isclose(observed, raw * factor, rel_tol=1e-10),
                        "weighted real income or spending mismatch",
                    )
            growth[area] = {
                name: (points[1]["values"][k] / points[0]["values"][k] - 1) * 100
                for k, name in enumerate(("income", "net"))
            }
    return growth


def audit_pdf(pdf, title, pages):
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(pdf), strict=True)
    require(len(reader.pages) == pages, "PDF page count")
    require(
        pdf.startswith(b"%PDF-") and pdf.rstrip().endswith(b"%%EOF"), "PDF structure"
    )
    require(reader.metadata and reader.metadata.title == title, "PDF title")

    def letters(s):
        return sorted(re.findall(r"[آ-غف-ی]", s))

    cover = reader.pages[0].extract_text()
    from collections import Counter

    require(not (Counter(letters(title)) - Counter(letters(cover))), "PDF cover title")
    faces = set()
    for page in reader.pages:
        require(
            abs(page.mediabox.width - 595.28) < 1
            and abs(page.mediabox.height - 841.89) < 1,
            "A4 portrait",
        )
        require(bool(page.get_contents().get_data().strip()), "blank PDF page")
        fonts = page["/Resources"]["/Font"]
        for ref in fonts.values():
            font = ref.get_object()
            for desc in font.get("/DescendantFonts", [ref]):
                desc = desc.get_object()["/FontDescriptor"]
                face = str(desc["/FontName"]).split("+")[-1].lstrip("/")
                if face in ("IRNazanin", "IRNazanin-Bold"):
                    require("/FontFile2" in desc, "missing embedded font")
                    faces.add(face)
    require(faces == {"IRNazanin", "IRNazanin-Bold"}, "missing IRNazanin faces")
    return {
        "pdf": True,
        "pages": pages,
        "faces": sorted(faces),
        "metadata_title": bool(reader.metadata and reader.metadata.title),
    }


def run_case(jobs, printer, cat, report, row, layout_only):
    i = report["id"]
    row.update(id=i, title=report["title"], spec=digest(report))
    if report["reason"]:
        require("preset" not in report and i in jobs.engine.MISSING, "missing guard")
        try:
            jobs.checked(f"id={i}&years=1403", cat)
        except ValueError as exc:
            require(str(exc) == report["reason"], "non-specific missing-data error")
        else:
            raise AssertionError("unavailable report accepted")
        row.update(state="blocked", reason=report["reason"])
        return
    query = jobs.checked(jobs.encode(report["preset"]), cat)
    require(jobs.checked(query, cat, suggest=True) == {"ok": True}, "preflight")
    row["query"] = query
    # Inspect the exact, pre-rounding input to the live renderer and then
    # delegate to it. Do not bypass the production path for PDF checks.
    native = subprocess.run

    def capture(argv, *args, **kwargs):
        if any(str(arg).endswith("render_job.cjs") for arg in argv):
            values = json.loads(kwargs["input"])
            require(
                values["opt"]["id"] == i and values["opt"]["title"] == row["title"],
                "input title",
            )
            require(bool(values["data"]), "empty computation")
            row["aggregate"] = digest(values["data"])
        return native(argv, *args, **kwargs)

    with patch.object(subprocess, "run", capture):
        if layout_only:
            doc = jobs.layout(query, cat)
        else:
            with patch.object(jobs, "_print", wraps=jobs._print) as printing:
                pdf = jobs.build(query, cat)
                printing.assert_called_once()
                doc = printing.call_args.args[0]
    require("aggregate" in row, "missing computation")
    model = printer.parse(doc)
    require(model["front"][1] == ["h1", report["title"]], "layout cover title")
    require(len(model["pages"]) >= 2, "short report")
    require(
        not re.search(
            r"NaN|undefined|Infinity|ثابت ۰(?:[^۰-۹]|$)|برای شاخص اصلی دادهٔ کافی نداریم",
            json.dumps(model, ensure_ascii=False),
        ),
        "invalid layout",
    )
    row.update(layout=digest(model), pages=1 + len(model["pages"]))
    if not layout_only:
        row.update(audit_pdf(pdf, row["title"], row["pages"]))
    row["state"] = "generated"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=ROOT)
    parser.add_argument("--compare", type=Path)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--layout-only", action="store_true")
    parser.add_argument(
        "--review-layout-changes",
        action="store_true",
        help="record renderer changes separately, keep all aggregate and pagination checks",
    )
    parser.add_argument(
        "--current",
        action="store_true",
        help="test the 37 additional nominal-price presets",
    )
    parser.add_argument(
        "--ids", type=str, help="comma-separated subset for diagnostics only"
    )
    opt = parser.parse_args()
    require(
        not opt.out.resolve().is_relative_to((ROOT / "dashboard/public").resolve()),
        "private output required",
    )
    os.environ["HBSIR_PUBLIC"] = "1"
    sys.path.insert(0, str(opt.source.resolve()))
    from dashboard import backend as b, report_jobs as jobs, print_report as printer

    require(
        jobs.ROOT.resolve() == opt.source.resolve() / "dashboard", "incorrect source"
    )
    cat = b.trends.catalog(b.EXPENSE_LABELS, b.SOURCE_LABELS)
    reports = jobs.catalogue()
    policy = verify_income_cost(b, jobs, cat)
    require(set(reports) == set(range(1, 146)), "catalogue IDs")
    require(
        set(jobs.engine.MISSING) == {50, 135, 140, 142, 143, 144, 145},
        "eligibility changed",
    )
    require(len({r["family"] for r in reports.values()}) == 29, "families")
    baseline = {}
    if opt.compare:
        baseline = {
            r["id"]: r for r in json.loads(opt.compare.read_text("utf8"))["cases"]
        }
        require(
            all(r["state"] != "error" for r in baseline.values()),
            "reference has errors",
        )
    rows = []
    ids = sorted(reports) if not opt.ids else list(map(int, opt.ids.split(",")))
    if opt.current:
        require(
            sum(bool(r["current"]) for r in reports.values()) == 37, "nominal inventory"
        )
        ids = [i for i in ids if reports[i]["current"]]
        require(ids, "no current-price reports selected")
    for i in ids:
        t = time.monotonic()
        row = {"id": i}
        try:
            report = reports[i]
            if opt.current:
                report = dict(report, preset=dict(report["preset"], price=0))
            run_case(jobs, printer, cat, report, row, opt.layout_only)
            if baseline:
                for key in (
                    "id",
                    "spec",
                    "title",
                    "state",
                    "reason",
                    "query",
                    "aggregate",
                    "layout",
                    "pages",
                ):
                    if key == "layout" and opt.review_layout_changes:
                        row["layout_changed"] = row.get(key) != baseline[i].get(key)
                    else:
                        require(row.get(key) == baseline[i].get(key), "differing " + key)
                row["matches"] = True
        except Exception as exc:
            error = type(exc).__name__
            if isinstance(exc, AssertionError):
                error += " " + str(exc)[:65]
            row.update(state="error", error=error)
        rows.append(row)
        print(
            i,
            row["state"],
            row.get("error", ""),
            round(time.monotonic() - t, 2),
            flush=True,
        )
        summary = dict(
            total=len(rows),
            available=sum(r["state"] == "generated" for r in rows),
            blocked=sum(r["state"] == "blocked" for r in rows),
            errors=sum(r["state"] == "error" for r in rows),
            pdf=sum(bool(r.get("pdf")) for r in rows),
            matches=sum(bool(r.get("matches")) for r in rows),
        )
        opt.out.parent.mkdir(parents=True, exist_ok=True)
        opt.out.write_text(
            json.dumps(
                dict(summary=summary, real_growth_1403_1404=policy, cases=rows),
                ensure_ascii=False,
                indent=2,
            ),
            "utf8",
        )
    print(summary, flush=True)
    require(not summary["errors"], "report failures")


if __name__ == "__main__":
    main()
