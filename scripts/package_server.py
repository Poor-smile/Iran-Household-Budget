"""Build a private release artifact with offline runtime and aggregate SQLite files."""

from pathlib import Path
import gzip
import json
import hashlib
import re
import shutil
import sqlite3
import sys
import tarfile
import tempfile
from contextlib import closing

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from dashboard import backend as b, server  # noqa: E402
from scripts import build_home_data  # noqa: E402

WHEEL = "waitress-3.0.2-py3-none-any.whl"
SHA = "c56d67fd6e87c2ee598b76abdd4e96cfad1f24cacdea5078d382b1f9d7b5ed2e"


def bundle_assets(public):
    """Combine the existing ordered, deferred scripts and local styles per page."""
    for page in server.PAGES:
        html = public / (page + ".html")
        text = html.read_text(encoding="utf-8")
        for ext, tag, separator in (
            ("js", '<script defer src="{}"></script>', b"\n;\n"),
            ("css", '<link rel="stylesheet" href="{}">', b"\n"),
        ):
            source_tag = tag.replace('defer src=', 'defer(?: blocking="render")? src=')
            pattern = re.compile(source_tag.format(r'(/[\w-]+\.' + ext + r')(?:\?v=[\w-]+)?'))
            files = pattern.findall(text)
            if not files or any(f not in server.STATIC for f in files):
                raise ValueError(f"Unexpected {ext} references in {page}")
            data = separator.join((public / f[1:]).read_bytes() for f in files)
            name = f"{page}.bundle.{ext}"
            (public / name).write_bytes(data)
            digest = hashlib.sha256(data).hexdigest()[:20]
            if ext == "js" and 'defer blocking="render"' in text:
                tag = tag.replace("defer ", 'defer blocking="render" ')
            text = pattern.sub(tag.format(f"/{name}?v={digest}"), text, count=1)
            text = pattern.sub("", text)
        html.write_text(text, encoding="utf-8", newline="\n")


REPORT_FILES = ("report_compare.py", "report_cpi.json", "report_economy.py", "report_engine.py",
                "report_inputs.py", "report_jobs.py", "report_micro.py", "report_queue.py",
                "report_service.py", "render_job.cjs", "print_report.py", "report.typ")
RENDER_ASSETS = ("chart-policy.js","report-book.js","report-pages.js","report-extra.js","reports.css","report-extra.css")


def copy_runtime(root):
    """Ship the audited production profile only, never demo projects or fonts."""
    from scripts.build_portal import BOOT, PUBLIC, TARGET, compile_portal
    if compile_portal(PUBLIC / "portal.json", BOOT) != TARGET.read_text("utf8"):
        raise ValueError("Rebuild appearance.js with scripts/build_portal.py")
    if (PUBLIC / "chart-policy.js").read_bytes() != (ROOT / "framework/charts/chart-policy.js").read_bytes():
        raise ValueError("Chart policy differs from print worker")
    target = root / "framework" / "dashkit"
    target.mkdir(parents=True, exist_ok=True)
    for name in ("__init__.py", "catalogue.py", "portal.py", "queue.py"):
        shutil.copyfile(ROOT / "framework/dashkit" / name, target / name)
    shutil.copyfile(b.ROOT / "core_bridge.py", root / "dashboard/core_bridge.py")
    shutil.copyfile(b.PUBLIC / "portal.json", root / "dashboard/public/portal.json")


def create():
    dest = ROOT / "output/server"
    dest.mkdir(exist_ok=True, parents=True)
    wheel = ROOT / "temp/server-wheels" / WHEEL
    if hashlib.sha256(wheel.read_bytes()).hexdigest() != SHA:
        raise ValueError("Unexpected wheel digest")
    with tempfile.TemporaryDirectory() as work:
        root = Path(work)
        app = root / "dashboard"
        public = app / "public"
        snap = app / "snapshots"
        db = root / "Data/dashboard"
        for path in (public, snap, db):
            path.mkdir(parents=True, exist_ok=True)
        build_home_data.write(public / "home-data.json")
        for filename in server.STATIC:
            if filename == "/home-data.json":
                continue
            shutil.copyfile(b.PUBLIC / filename[1:], public / filename[1:])
        copy_runtime(root)
        bundle_assets(public)
        for name in REPORT_FILES:
            shutil.copyfile(b.ROOT / name, app / name)
        for name in RENDER_ASSETS:
            shutil.copyfile(b.PUBLIC / name, public / name)
        for name in ("backend.py", "server.py", "components.py", "trends.py", "residential.py", "combined.py", "cross_search.py"):
            shutil.copyfile(b.ROOT / name, app / name)
        shutil.copyfile(wheel, app / WHEEL)
        licence = "LICENCE" if (ROOT / "LICENCE").exists() else "LICENSE"
        shutil.copyfile(ROOT / licence, root / licence)
        for name, expected in [
            ("items", {"items", "item_years", "catalog"}),
            ("earnings", {"earnings"}),
            ("survey", {"cells", "coverage"}),
        ]:
            target = db / (name + ".sqlite")
            with closing(sqlite3.connect(target)) as dst:
                with closing(b.trends.connect(name)) as src:
                    src.backup(dst)
                if name == "items":
                    dst.execute("drop table if exists checks")
                    dst.execute("drop index if exists item_cell")
                    dst.execute("vacuum")
                tables = {
                    row[0]
                    for row in dst.execute(
                        "select name from sqlite_master where type='table' and name not like 'sqlite_%'"
                    )
                }
                assert tables == expected
                for table in tables:
                    assert not {"id", "address", "block"} & {
                        r[1].lower() for r in dst.execute(f"pragma table_info({table})")
                    }
                assert dst.execute("pragma quick_check").fetchone()[0] == "ok"
        catalog = b.trends.catalog(b.EXPENSE_LABELS, b.SOURCE_LABELS)
        for name, obj in [("catalog", catalog), ("rollups", b.payload(rollups=True))]:
            data = json.dumps(
                obj, ensure_ascii=False, allow_nan=False, separators=(",", ":")
            ).encode()
            (snap / (name + ".json.gz")).write_bytes(
                gzip.compress(data, compresslevel=6, mtime=0)
            )
        out = dest / "hbsir-linux.tar.gz"
        with tarfile.open(out.with_suffix(".part"), "w:gz", compresslevel=3) as tar:
            for file in sorted(root.rglob("*")):
                if file.is_file():
                    tar.add(
                        file, arcname=file.relative_to(root).as_posix(), recursive=False
                    )
        out.with_suffix(".part").replace(out)
        with out.open("rb") as f:
            digest = hashlib.file_digest(f, "sha256").hexdigest()
        (dest / "SHA256SUMS").write_text(
            f"{digest}  {out.name}\n", encoding="ascii", newline="\n"
        )
        print(out.name, out.stat().st_size, digest, flush=True)


if __name__ == "__main__":
    create()
