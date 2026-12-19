"""Local read-only server. Run with .venv/Scripts/python dashboard/backend.py."""

import argparse
import gzip
import json
import mimetypes
import sqlite3
import re
import secrets
from http.cookies import SimpleCookie
from collections import OrderedDict
from concurrent.futures import Future
from contextlib import closing
from functools import lru_cache
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from itertools import product
from pathlib import Path
from threading import Lock
from urllib.parse import parse_qsl, unquote, urlsplit

if __package__:
    from . import residential, trends
else:
    import residential
    import trends


ROOT = Path(__file__).resolve().parent
PUBLIC = ROOT / "public"
DATABASE = ROOT.parent / "Data" / "dashboard" / "survey.sqlite"
EXPENSE_LABELS = [
    "خوراک و نوشیدنی",
    "دخانیات",
    "پوشاک و کفش",
    "جمع اصلی H04 (بدون تفکیک)",
    "اثاث و لوازم خانه",
    "بهداشت و درمان",
    "حمل‌ونقل",
    "ارتباطات",
    "تفریح و فرهنگ",
    "آموزش",
    "غذا و اقامت",
    "متفرقه و طبقه‌بندی‌نشده",
    "انتقالات",
]
SOURCE_LABELS = [
    "مزد و حقوق",
    "مشاغل آزاد کشاورزی",
    "مشاغل آزاد غیرکشاورزی",
    "یارانه",
    "سایر درآمدهای غیرشغلی نقدی",
    "درآمد غیرشغلی غیرنقدی",
]
NOTES = [
    "در خلاصهٔ ۱۴۰۴، شناسهٔ آماری خانوار نوع سکونت، استان، شهرستان، خوشه و ردیف خانوار را مشخص می‌کند. کد پستی و گشت پستی مستند در داده وجود ندارد. انتخاب جغرافیا در داشبورد تا استان و نوع سکونت است.",
    "مأخذ، طرح هزینه و درآمد خانوار مرکز آمار ایران است. سال ۱۴۰۴ از خلاصهٔ خانوار و سال‌های قبل از جداول تفصیلی HBSIR استخراج شده‌اند.",
    "ارقام، میانگین سالانهٔ هر خانوار با وزن نمونه و به ریال جاری‌اند. تغییرات اسمی اثر تورم را هم در بر می‌گیرند.",
    "دهک‌ها بر پایهٔ هزینهٔ خالص خانوار در هر سال و جداگانه برای شهر و روستا تعیین شده‌اند. فیلتر استان، دهک‌ها را تغییر نمی‌دهد.",
    "در سال ۱۴۰۴ از کد وزنی C09New و در سال‌های قبل از رتبهٔ وزنی میانی هر مبلغ یکسان استفاده شده است.",
    "برای سال‌های تفصیلی گروه هزینه از کد کالا استخراج شده است. در خلاصهٔ ۱۴۰۴ عنوان گروه‌های H01 تا H13 بر مبنای همان طبقه‌بندی استنباط شده و به تأیید با ریزاقلام نیاز دارد.",
    trends.H04_NOTE,
    "گروه‌های هزینه بر پایهٔ هزینهٔ خالص‌اند. خوراک و نوشیدنی، دخانیات و غذای بیرون از خانه را در بر نمی‌گیرد.",
    "در ۱۴۰۱ پنج ردیف و در ۱۴۰۲ دو ردیف کالای بادوام کد معتبر نداشتند. برای حفظ جمع هزینه، مبلغ خالص این ردیف‌ها در گروه متفرقه و طبقه‌بندی‌نشده منظور شده است.",
    "درآمد شامل دریافتی‌های غیرنقدی و اجارهٔ برآوردی است. یارانه از درآمد غیرشغلی نقدی جدا شده تا دوبار شمرده نشود.",
    "درآمد ثبت‌نشده فقط از محاسبهٔ درآمد و اجزای آن کنار می‌رود. مقادیر منفی حفظ شده‌اند. برای ترکیب گروه‌ها از وزن wi برای درآمد و از w برای بقیهٔ میانگین‌ها استفاده کنید.",
    "گروه‌های کمتر از پنج خانوار نمایش داده نمی‌شوند، اما در جمع گروه‌های بزرگ‌تر لحاظ شده‌اند. برش‌های کم‌نمونه برای رتبه‌بندی یا نتیجه‌گیری قطعی مناسب نیستند.",
]
KEYS = ("year", "area", "province", "decile")
EXPENSES = [f"h{i:02}" for i in range(1, len(EXPENSE_LABELS) + 1)]
SOURCES = [f"s{i:02}" for i in range(1, len(SOURCE_LABELS) + 1)]
MEASURES = ("net", "gross", "members", *EXPENSES)
EARNINGS = ("income", *SOURCES)


def overview_bookmark(query):
    """Recognize pre-trends bookmarks by their singular filter names."""
    names = {key for key, _ in parse_qsl(query)}
    legacy = {"province", "decile", "area", "year", "tab", "group", "base"}
    return bool(names & legacy) and names <= legacy | {"metric", "price"}


TREND_PARAMS = {
    "items", "years", "provinces", "deciles", "areas", "style", "metric",
    "basis", "split", "price", "coverage", "example", "mapMode", "frame",
    "focus", "mapItem", "mapDecile",
}


def page_path(path, query):
    """Keep the original root permalinks working in both HTTP servers."""
    if path == "/overview" or (path == "/" and overview_bookmark(query)):
        return "/index.html"
    if path != "/":
        return path
    if any(key in TREND_PARAMS for key, _ in parse_qsl(query, keep_blank_values=True)):
        return "/trends.html"
    return "/home.html"


def parse_filters(query):
    """Only allow exact dimensions. An omitted or 'all' dimension is unrestricted."""
    filters = {}
    seen = set()
    limits = {"year": range(1390, 1405), "province": range(31), "decile": range(1, 11)}
    for key, value in parse_qsl(
        query, keep_blank_values=True, strict_parsing=True, max_num_fields=4
    ):
        if key not in KEYS or key in seen:
            raise ValueError("Invalid or duplicate filter")
        seen.add(key)
        if value == "all":
            continue
        if key == "area":
            if value not in ("Urban", "Rural"):
                raise ValueError("area must be Urban, Rural or all")
            filters[key] = value
        elif value.isdecimal() and int(value) in limits[key]:
            filters[key] = int(value)
        else:
            raise ValueError(f"Invalid {key}")
    return filters


def rollup_sql():
    """Recombine weighted means before suppressing small samples at each level."""
    averages = [
        f"SUM({metric}*{weight})/SUM({weight}) AS {metric}"
        for metrics, weight in ((MEASURES, "w"), (EARNINGS, "wi"))
        for metric in metrics
    ]
    selects = []
    for mask in product((False, True), repeat=3):
        levels = [k for k, keep in zip(KEYS[1:], mask) if keep]
        dims = [k if k in levels else f"'all' AS {k}" for k in KEYS[1:]]
        columns = [*dims, "SUM(n) AS n", "SUM(w) AS w", "SUM(wi) AS wi", *averages]
        selects.append(
            "SELECT year,"
            + ",".join(columns)
            + " FROM cells GROUP BY "
            + ",".join(["year", *levels])
            + " HAVING SUM(n)>=5"
        )
    return " UNION ALL ".join(selects)


def payload(query="", database=DATABASE, *, rollups=False):
    filters = parse_filters(query)
    source = f"({rollup_sql()})" if rollups else "cells"
    sql = f"SELECT * FROM {source} WHERE n>=5"
    if filters:
        sql += " AND " + " AND ".join(f"{key}=?" for key in filters)
    sql += " ORDER BY year, area, province, decile"
    rows = []
    with closing(
        sqlite3.connect(database.as_uri() + "?mode=ro", uri=True)
    ) as connection:
        connection.row_factory = sqlite3.Row
        coverage = connection.execute(
            "SELECT year, missing_income FROM coverage ORDER BY year"
        ).fetchall()
        for result in connection.execute(sql, tuple(filters.values())):
            row = dict(result)
            row["expense"] = [row.pop(name) for name in EXPENSES]
            row["sources"] = [row.pop(name) for name in SOURCES]
            rows.append(row)
    digits = str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹")
    years = "، ".join(str(year) for year, _ in coverage).translate(digits)
    missing = "، ".join(f"{year} ({n})" for year, n in coverage if n).translate(digits)
    notes = [*NOTES, f"سال‌های موجود در پایگاه محلی شامل {years} است."]
    if missing:
        notes.append(
            f"تعداد خانوارهای فاقد درآمد ثبت‌شده در کل نمونه به تفکیک سال، {missing}."
        )
    if any(year == 1390 for year, _ in coverage):
        notes.append(
            "در سال ۱۳۹۰ یک ردیف کمک نقدی با هیچ خانوار دارای وزن و هزینه تطبیق نداشت. این ردیف در محاسبهٔ درآمد منظور نشد."
        )
    if rollups and database == DATABASE:
        residential.attach(rows, trends.catalog(EXPENSE_LABELS, SOURCE_LABELS))
    return dict(
        rows=rows, expenseLabels=EXPENSE_LABELS, sourceLabels=SOURCE_LABELS, notes=notes
    )


def data_version():
    # All aggregate databases are published by replacement, never edited in place.
    return tuple(
        (s.st_ino, s.st_size, s.st_mtime_ns)
        for s in ((trends.DIR / (name + ".sqlite")).stat()
                  for name in ("survey", "items", "earnings"))
    )


class TrendCache:
    """Share completed gzip responses and short, identical in-flight calculations."""

    def __init__(self, budget=6 * 1024**2, limit=256):
        self.budget = budget
        self.limit = limit
        self.size = 0
        self.entries = OrderedDict()
        self.pending = {}
        self.lock = Lock()

    def get(self, query, compress, *, combined_view=False, cross=False):
        # Sorting parameter names is safe. Preserve the order of every item
        # and retain duplicate keys so invalid requests can never hit a valid one.
        params = tuple(sorted(parse_qsl(query, keep_blank_values=True, max_num_fields=9)))
        key = data_version(), params, combined_view, cross
        with self.lock:
            data = self.entries.get(key)
            if data is not None:
                self.entries.move_to_end(key)
            else:
                future = self.pending.get(key)
                owner = future is None
                if owner:
                    self.pending[key] = future = Future()
        if data is None:
            if owner:
                try:
                    cat = trends.catalog(EXPENSE_LABELS, SOURCE_LABELS)
                    if cross:
                        if __package__:
                            from . import cross_search
                        else:
                            import cross_search
                        result = cross_search.query(query, cat)
                    elif combined_view:
                        if __package__:
                            from . import combined
                        else:
                            import combined
                        result = combined.query(query, cat)
                    else:
                        result = trends.query(query, cat)
                    raw = json.dumps(
                        result, ensure_ascii=False, allow_nan=False, separators=(",", ":")
                    ).encode()
                    data = gzip.compress(raw, compresslevel=3, mtime=0)
                    if len(data) <= self.budget:
                        with self.lock:
                            self.entries[key] = data
                            self.size += len(data)
                            while len(self.entries) > self.limit or self.size > self.budget:
                                self.size -= len(self.entries.popitem(last=False)[1])
                    future.set_result(data)
                    return data if compress else raw
                except BaseException as exc:
                    future.set_exception(exc)
                    raise
                finally:
                    with self.lock:
                        del self.pending[key]
            data = future.result()
        return data if compress else gzip.decompress(data)


trend_cache = TrendCache()
cross_cache = TrendCache(budget=8 * 1024**2, limit=6)


def analysis_response(path, query, compress):
    if path == "/api/cross":
        return cross_cache.get(query, compress, cross=True)
    return trend_cache.get(query, compress, combined_view=path == "/api/combined")


@lru_cache(maxsize=2)
def encoded_catalog(version, compress):
    cat = trends.catalog(EXPENSE_LABELS, SOURCE_LABELS)
    body = json.dumps(cat, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode()
    return gzip.compress(body, compresslevel=3, mtime=0) if compress else body


def encode(query, rollups, compress):
    body = json.dumps(
        payload(query, rollups=rollups),
        ensure_ascii=False,
        allow_nan=False,
        separators=(",", ":"),
    ).encode()
    return gzip.compress(body, compresslevel=3) if compress else body


@lru_cache(maxsize=4)
def cached_snapshot(mtime_ns, rollups, compress):
    # Only complete snapshots are cached, keyed by atomic database replacement.
    return encode("", rollups, compress)


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        if self.path not in ("/api/report-jobs", "/api/report-check"):
            return self.send_error(404)
        self.report_request(self.path, False, submit=True)

    def report_request(self, path, head, submit=False):
        if __package__:
            from . import report_jobs
        else:
            import report_jobs
        cookie = SimpleCookie()
        cookie.load(self.headers.get("Cookie", ""))
        owner = cookie["report_session"].value if "report_session" in cookie else ""
        new = not re.fullmatch(r"[a-f0-9]{64}", owner)
        if new:
            owner = secrets.token_hex(32)
        status, content, filename = 200, None, None
        try:
            if path == "/api/report-wizard":
                result = dict(report_jobs.engine.manifest(), reports=list(report_jobs.catalogue().values()))
            elif submit:
                size = int(self.headers.get("Content-Length", "0"))
                if not 0 < size <= 4096 or self.headers.get("X-Report") != "wizard":
                    return self.send_error(400)
                if new:
                    raise ValueError("برای دریافت گزارش، کوکی محلی را فعال و صفحه را بازخوانی کنید.")
                cat = trends.catalog(EXPENSE_LABELS, SOURCE_LABELS)
                raw_query = self.rfile.read(size).decode("ascii")
                if path == "/api/report-check":
                    result = report_jobs.checked(raw_query, cat, suggest=True)
                else:
                    query = report_jobs.checked(raw_query, cat)
                    result = self.server.jobs.submit(owner, query)
                    status = 202
            elif path == "/api/report-jobs":
                result = self.server.jobs.list_jobs(owner)
            else:
                job_id = path.rsplit("/", 1)[-1]
                content = self.server.jobs.download(owner, job_id)
                if content is None:
                    return self.send_error(404)
                filename = "report-" + job_id + (".pdf" if content.startswith(b"%PDF-") else ".html")
        except ValueError as exc:
            status = 422
            result = {"error": str(exc) if re.match("[آ-ی]", str(exc)) else "ورودی‌های گزارش را بازبینی کنید."}
        except (OSError, sqlite3.Error):
            status, result = 503, {"error":"خدمت گزارش فعلاً در دسترس نیست. دوباره تلاش کنید."}
        if content is None:
            content = json.dumps(result, ensure_ascii=False, allow_nan=False).encode()
        compress = not filename and len(content)>1024 and "gzip" in self.headers.get("Accept-Encoding", "")
        if compress:
            content = gzip.compress(content, compresslevel=2)
        self.send_response(status)
        mime = "application/pdf" if filename and filename.endswith(".pdf") else "text/html; charset=utf-8"
        self.send_header("Content-Type", mime if filename else "application/json; charset=utf-8")
        if filename:
            self.send_header("Content-Disposition", f'attachment; filename="{filename}"')
        if new:
            self.send_header("Set-Cookie", f"report_session={owner}; HttpOnly; SameSite=Strict; Path=/api/; Max-Age=604800")
        if compress:
            self.send_header("Content-Encoding","gzip")
        self.send_header("Cache-Control", "private, no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        if not head:
            self.wfile.write(content)

    def do_GET(self):
        self.serve(head=False)

    def do_HEAD(self):
        self.serve(head=True)

    def serve(self, head):
        status = 200
        try:
            url = urlsplit(self.path)
            path = page_path(unquote(url.path), url.query)
            compress = "gzip" in self.headers.get("Accept-Encoding", "")
            if path in ("/api/report-wizard", "/api/report-jobs") or re.fullmatch(r"/api/report-jobs/[A-Za-z0-9_-]{10,100}", path):
                return self.report_request(path, head)
            if path in ("/api/report", "/api/report-options"):
                mime = "application/json; charset=utf-8"
                try:
                    if __package__:
                        from . import report_engine
                    else:
                        import report_engine
                    result = (
                        report_engine.manifest() if path == "/api/report-options"
                        else report_engine.request(url.query, trends.catalog(EXPENSE_LABELS, SOURCE_LABELS))
                    )
                except ValueError as exc:
                    status = 400
                    message = str(exc)
                    result = {"error": message if message and "آ" <= message[0] <= "ی" else "ورودی گزارش معتبر نیست."}
                except (ImportError, OSError, sqlite3.Error):
                    status, result = 503, {"error":"منبع محلی این گزارش در دسترس نیست."}
                body = json.dumps(result, ensure_ascii=False, allow_nan=False).encode()
                if compress:
                    body = gzip.compress(body, compresslevel=3, mtime=0)
            elif path in ("/api/catalog", "/api/trends", "/api/combined", "/api/cross"):
                try:
                    body = (
                        encoded_catalog(data_version(), compress)
                        if path == "/api/catalog"
                        else analysis_response(path, url.query, compress)
                    )
                except ValueError as exc:
                    status, result = 400, {"error": str(exc)}
                except (sqlite3.Error, OSError):
                    status, result = (
                        503,
                        {
                            "error": "پایگاه روندها در دسترس نیست. راهنمای ساخت داده را ببینید."
                        },
                    )
                if status != 200:
                    body = json.dumps(result, ensure_ascii=False).encode()
                    if compress:
                        body = gzip.compress(body, compresslevel=3, mtime=0)
                mime = "application/json; charset=utf-8"
            elif path in ("/api/data", "/api/query", "/api/rollups"):
                rollups = path == "/api/rollups"
                if url.query:
                    body = encode(url.query, rollups, compress)
                else:
                    body = cached_snapshot(
                        data_version(), rollups, compress
                    )
                mime = "application/json; charset=utf-8"
            else:
                # Serve plain files only, never repository sources, data or directory listings.
                filename = path.lstrip("/")
                file = (PUBLIC / filename).resolve()
                if not file.is_relative_to(PUBLIC) or not file.is_file():
                    return self.send_error(404)
                mime = {
                    ".js": "text/javascript",
                    ".json": "application/json",
                    ".woff2": "font/woff2",
                    ".webp": "image/webp",
                    ".txt": "text/plain",
                }.get(
                    file.suffix,
                    mimetypes.guess_type(file.name)[0] or "application/octet-stream",
                )
                if mime.startswith("text/"):
                    mime += "; charset=utf-8"
                body = file.read_bytes()
                compress = compress and file.suffix not in (".woff2", ".webp") and len(body) > 1024
                if compress:
                    body = gzip.compress(body, compresslevel=3)
        except ValueError:
            return self.send_error(400, "Invalid query")
        except (sqlite3.Error, OSError):
            return self.send_error(
                503, "Data unavailable. Run dashboard/build_data.py."
            )

        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Vary", "Accept-Encoding")
        if compress:
            self.send_header("Content-Encoding", "gzip")
        self.end_headers()
        if not head:
            self.wfile.write(body)


class LocalServer(ThreadingHTTPServer):
    # Developer mode serves individual scripts. Concurrent browser connections
    # can exceed the platform's default listen backlog during first paint.
    request_queue_size = 64


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8741)
    args = parser.parse_args()
    if not DATABASE.is_file():
        parser.error("Build the database with dashboard/build_data.py first.")
    with LocalServer(("127.0.0.1", args.port), Handler) as server:
        print(f"http://127.0.0.1:{server.server_port}/", flush=True)
        if __package__:
            from . import report_jobs, report_queue
        else:
            import report_jobs
            import report_queue
        def build_report(query):
            return report_jobs.build(query, trends.catalog(EXPENSE_LABELS, SOURCE_LABELS))

        with closing(report_queue.ReportQueue(DATABASE.parent / "report_jobs", build_report)) as server.jobs:
            server.serve_forever()
