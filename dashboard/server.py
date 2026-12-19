"""Loopback WSGI server for the single-CPU dashboard deployment."""

import argparse
import gzip
import hashlib
import json
import re
from http.client import HTTPConnection, HTTPException
import sqlite3
import sys
from functools import lru_cache
from threading import BoundedSemaphore
from urllib.parse import parse_qsl

if __package__:
    from . import backend
else:
    import backend


SNAPSHOTS = {
    "/api/catalog": backend.ROOT / "snapshots" / "catalog.json.gz",
    "/api/rollups": backend.ROOT / "snapshots" / "rollups.json.gz",
}
STATIC = {
    "/appearance.js": "text/javascript",
    "/theme.css": "text/css",
    "/theme.js": "text/javascript",
    "/loading.css": "text/css",
    "/loading.js": "text/javascript",
    "/home.html": "text/html",
    "/home-data.json": "application/json",
    "/home.js": "text/javascript",
    "/home.css": "text/css",
    "/guide.js": "text/javascript",
    "/guide.css": "text/css",
    "/tour-1-dark.webp": "image/webp",
    "/tour-2-dark.webp": "image/webp",
    "/tour-3-dark.webp": "image/webp",
    "/tour-1.webp": "image/webp",
    "/tour-2.webp": "image/webp",
    "/tour-3.webp": "image/webp",
    "/reports.html": "text/html",
    "/report-wizard.js": "text/javascript",
    "/wizard-controls.js": "text/javascript",
    "/report-wizard.css": "text/css",
    "/wizard-controls.css": "text/css",
    "/report-icons.svg": "image/svg+xml",
    "/material-symbols-license.txt": "text/plain",
    "/shifts-map.js": "text/javascript",
    "/shifts-map.css": "text/css",
    "/shifts-grid.js": "text/javascript",
    "/shifts-grid.css": "text/css",
    "/basket-subset.js": "text/javascript",
    "/shifts.html": "text/html",
    "/shifts.js": "text/javascript",
    "/shifts.css": "text/css",
    "/shifts-chart.css": "text/css",
    "/shifts-chart.js": "text/javascript",
    "/shifts-data.js": "text/javascript",
    "/cross-results.js": "text/javascript",
    "/cross-results.css": "text/css",
    "/cross-model.js": "text/javascript",
    "/combined.html": "text/html",
    "/combined.js": "text/javascript",
    "/combined.css": "text/css",
    "/combo-visual.css": "text/css",
    "/combo-visual.js": "text/javascript",
    "/combo-reading.js": "text/javascript",
    "/trends.html": "text/html",
    "/index.html": "text/html",
    "/app.js": "text/javascript",
    "/inflation.js": "text/javascript",
    "/inflation.html": "text/html",
    "/inflation-table.js": "text/javascript",
    "/inflation.css": "text/css",
    "/cpi.json": "application/json",
    "/cpi-annual.csv": "text/csv",
    "/cpi-monthly.csv": "text/csv",
    "/plot.js": "text/javascript",
    "/trends.js": "text/javascript",
    "/analysis-nav.js": "text/javascript",
    "/navigation.css": "text/css",
    "/quick-pick.js": "text/javascript",
    "/map-data.js": "text/javascript",
    "/map-png.js": "text/javascript",
    "/trend-map.js": "text/javascript",
    "/trend-map.css": "text/css",
    "/categories.js": "text/javascript",
    "/category-data.js": "text/javascript",
    "/categories.css": "text/css",
    "/style.css": "text/css",
    "/trends.css": "text/css",
    "/Vazirmatn.woff2": "font/woff2",
    "/iran.json": "application/json",
    "/map-license.txt": "text/plain",
    "/map-source.txt": "text/plain",
    "/OFL.txt": "text/plain",
}
JSON = "application/json"
PAGES = ("home", "index", "trends", "inflation", "combined", "shifts", "reports")
BUNDLES = {
    f"/{page}.bundle.{ext}": mime
    for page in PAGES
    for ext, mime in (("js", "text/javascript"), ("css", "text/css"))
}
HEAVY = BoundedSemaphore(1)
MAX_QUERY = 16 * 1024  # accommodates the complete URL-encoded item list


def accepts_gzip(header):
    wildcard = False
    for token in header.lower().split(","):
        name, _, param = token.strip().partition(";")
        try:
            quality = float(param.strip().removeprefix("q=")) if param else 1.0
        except ValueError:
            quality = 0.0
        if name.strip() == "gzip":
            return 0 < quality <= 1
        if name.strip() == "*":
            wildcard = 0 < quality <= 1
    return wildcard


def chunks(path, compressed):
    # Bound memory even for clients requesting uncompressed rollup JSON.
    opener = open if compressed else gzip.open
    with opener(path, "rb") as stream:
        while chunk := stream.read(64 * 1024):
            yield chunk


@lru_cache(maxsize=80)
def static_body(path, stamp, compress):
    raw = path.read_bytes()
    digest = hashlib.sha256(raw).hexdigest()[:20]
    return digest, gzip.compress(raw, compresslevel=5, mtime=0) if compress else raw


@lru_cache(maxsize=4)
def snapshot_digest(path, stamp):
    digest = hashlib.sha256()
    for chunk in chunks(path, True):
        digest.update(chunk)
    return digest.hexdigest()[:20]


REPORT_ROUTES = re.compile(r"/api/report-(?:wizard|check|jobs(?:/[a-f0-9]{32})?)")


def reports(environ, start_response, error):
    """Fixed loopback destination. Only the four report routes cross this boundary."""
    method = environ["REQUEST_METHOD"]
    if method not in {"GET", "HEAD", "POST"} or environ.get("QUERY_STRING"):
        return error("400 Bad Request", "Invalid request")
    data = None
    if method == "POST":
        size = environ.get("CONTENT_LENGTH", "")
        if not re.fullmatch("[0-9]{1,4}", size) or not 1 <= int(size) <= 4096:
            return error("400 Bad Request", "Invalid request size")
        data = environ["wsgi.input"].read(int(size))
        if len(data) != int(size):
            return error("400 Bad Request", "Incomplete request")
    headers = {
        key: environ[field] for key, field in (
            ("Cookie", "HTTP_COOKIE"), ("Origin", "HTTP_ORIGIN"),
            ("Accept-Encoding", "HTTP_ACCEPT_ENCODING"),
            ("Content-Type", "CONTENT_TYPE"), ("X-Report", "HTTP_X_REPORT")
        ) if field in environ
    }
    conn = HTTPConnection("127.0.0.1", 18745, timeout=6)
    try:
        conn.request(method, environ["PATH_INFO"], data, headers)
        res = conn.getresponse()
        safe = {"cache-control", "vary", "x-content-type-options", "referrer-policy",
                "content-length", "content-type", "content-disposition", "content-encoding",
                "set-cookie", "retry-after", "allow"}
        response_headers = [(k, v) for k,v in res.getheaders() if k.lower() in safe]
        body = res.read(8 * 1024**2 + 1)
        if len(body) > 8 * 1024**2 or (method != "HEAD" and len(body) != int(res.getheader("Content-Length", "-1"))):
            return error("502 Bad Gateway", "Invalid response")
        start_response(f"{res.status} {res.reason}", response_headers)
        return [] if method == "HEAD" else [body]
    except (HTTPException, OSError, ValueError):
        return error("503 Service Unavailable", "خدمت گزارش فعلاً در دسترس نیست.")
    finally:
        conn.close()


def app(environ, start_response):
    method = environ["REQUEST_METHOD"]
    path = environ.get("PATH_INFO", "")
    query = environ.get("QUERY_STRING", "")
    compressed = accepts_gzip(environ.get("HTTP_ACCEPT_ENCODING", ""))

    def respond(status, mime, body, *, size=None, encoded=False, extra=(),
                digest=None, policy="no-store"):
        if mime not in ("font/woff2", "image/webp"):
            mime += "; charset=utf-8"
        headers = [
            ("Content-Type", mime),
            ("Cache-Control", policy),
            ("Vary", "Accept-Encoding"),
            ("X-Content-Type-Options", "nosniff"),
            ("Referrer-Policy", "no-referrer"),
            ("X-Frame-Options", "DENY"),
            (
                "Content-Security-Policy",
                "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
            ),
            *extra,
        ]
        if digest:
            tag = f'"{digest}"'
            headers.append(("ETag", "W/" + tag))
            tags = environ.get("HTTP_IF_NONE_MATCH", "").split(",")
            if any(t.strip().removeprefix("W/") in ("*", tag) for t in tags):
                start_response("304 Not Modified", headers)
                return []
        headers.append(("Content-Length", str(len(body) if size is None else size)))
        if encoded:
            headers.append(("Content-Encoding", "gzip"))
        start_response(status, headers)
        if method == "HEAD":
            return []
        return [body] if isinstance(body, bytes) else body

    def error(status, message, extra=()):
        return respond(
            status,
            JSON,
            json.dumps({"error": message}, ensure_ascii=False).encode(),
            extra=extra,
        )

    if REPORT_ROUTES.fullmatch(path):
        return reports(environ, start_response, error)
    if method not in ("GET", "HEAD"):
        return error(
            "405 Method Not Allowed", "Method not allowed", [("Allow", "GET, HEAD")]
        )
    if len(query) > MAX_QUERY:
        return error("414 URI Too Long", "Query too long")
    try:
        if path == "/healthz":
            return respond("200 OK", "text/plain", b"ok\n")
        if path in SNAPSHOTS:
            if query:
                return error("400 Bad Request", "No parameters expected")
            source = SNAPSHOTS[path]
            stat = source.stat()
            size = stat.st_size
            digest = snapshot_digest(source, (stat.st_ino, stat.st_mtime_ns, size))
            if not compressed:
                # Each built snapshot is one gzip member smaller than 4 GiB.
                with source.open("rb") as stream:
                    stream.seek(-4, 2)
                    size = int.from_bytes(stream.read(4), "little")
            return respond(
                "200 OK",
                JSON,
                chunks(source, compressed),
                size=size,
                encoded=compressed,
                digest=digest,
                policy="private, no-cache",
            )
        if path in ("/api/trends", "/api/combined", "/api/cross"):
            # Use the same decoded parameters as trends.parse. Keep a worker
            # free for navigation while one broad SQLite query is running.
            heavy = path == "/api/cross" or any(
                (k == "items" and (v.count(",") >= 32 or v == "all"))
                or (k == "split" and v == "grid")
                for k, v in parse_qsl(query, keep_blank_values=True, max_num_fields=9)
            )
            if heavy and not HEAVY.acquire(blocking=False):
                return error(
                    "503 Service Unavailable",
                    "گزارش سنگین دیگری در حال اجراست. کمی بعد دوباره تلاش کنید.",
                    [("Retry-After", "5")],
                )
            try:
                data = backend.analysis_response(path, query, compressed)
            finally:
                if heavy:
                    HEAVY.release()
            return respond("200 OK", JSON, data, encoded=compressed)
        else:
            path = backend.page_path(path, query)
            if path not in STATIC and path not in BUNDLES:
                return error("404 Not Found", "Not found")
            source = backend.PUBLIC / path[1:]
            if source.is_symlink() or not source.is_file():
                return error("404 Not Found", "Not found")
            mime = STATIC.get(path) or BUNDLES[path]
            stat = source.stat()
            compressed = compressed and mime not in ("font/woff2", "image/webp") and stat.st_size > 1024
            stamp = (stat.st_ino, stat.st_mtime_ns, stat.st_size)
            digest, data = static_body(source, stamp, compressed)
            policy = "no-cache"
            if path in BUNDLES and query == "v=" + digest:
                policy = "public, max-age=31536000, immutable"
            elif mime in ("font/woff2", "image/webp", "image/svg+xml"):
                policy = "public, max-age=86400"
            return respond("200 OK", mime, data, encoded=compressed,
                           digest=digest, policy=policy)
    except ValueError as exc:
        return error("400 Bad Request", str(exc))
    except (sqlite3.Error, OSError):
        return error("503 Service Unavailable", "داده در دسترس نیست.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=18741)
    args = parser.parse_args()
    sys.path.insert(0, str(backend.ROOT / "waitress-3.0.2-py3-none-any.whl"))
    from waitress import serve

    serve(
        app,
        host="127.0.0.1",
        port=args.port,
        threads=2,
        connection_limit=32,
        backlog=32,
        channel_timeout=60,
        cleanup_interval=10,
        max_request_header_size=32 * 1024,
        max_request_body_size=4096,
        outbuf_overflow=256 * 1024,
        outbuf_high_watermark=512 * 1024,
        log_socket_errors=False,
        expose_tracebacks=False,
        ident="",
    )
