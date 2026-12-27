"""Production dashboard profile with branded pages and streaming assets.

The product supplies a page manifest, query handlers, optional snapshots
and a private report worker. Nothing on disk is served by discovery.
"""
import gzip
import hashlib
import json
import re
import sqlite3
from collections import OrderedDict
from concurrent.futures import Future
from functools import lru_cache
from http.client import HTTPConnection, HTTPException
from threading import Lock, BoundedSemaphore


class Portal:
    def __init__(self, config, *, bookmarks=()):
        if config["schema"]!=1 or not re.fullmatch(r"[a-z0-9_-]+",config["id"]):
            raise ValueError("Invalid portal profile")
        self.id = config["id"]
        self.pages = {}
        self.paths = {}
        for page in config["pages"]:
            key, url = page["id"], page["route"]
            if not re.fullmatch(r"[a-z0-9_-]+",key) or not re.fullmatch(r"/[a-z0-9_.-]*",url):
                raise ValueError("Invalid page")
            if key in self.pages or url in self.paths or url in ("/.","/.."):
                raise ValueError("Duplicate or invalid route")
            self.pages[key] = page
            self.paths[url] = f"/{key}.html"
        if "/" not in self.paths:
            raise ValueError("Missing landing page")
        self.bookmarks = tuple(bookmarks)
        if any(page not in self.pages for page, _ in self.bookmarks):
            raise ValueError("Unknown bookmark target")
        self.bundles = {f"/{page}.bundle.{ext}":mime for page in self.pages
                        for ext,mime in (("js","text/javascript"),("css","text/css"))}

    def resolve(self, path, query):
        if path=="/":
            for page,predicate in self.bookmarks:
                if predicate(query):
                    return f"/{page}.html"
        return self.paths.get(path,path)


class ResultCache:
    """Store gzip bytes only. Each cache is owned by a product instance."""

    def __init__(self, budget=6 * 1024**2, limit=256):
        self.budget = budget
        self.limit = limit
        self.size = 0
        self.entries = OrderedDict()
        self.pending = {}
        self.lock = Lock()

    def resolve(self, key, compress, compute):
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
                    result = compute()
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



JSON = "application/json"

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


def reports(environ, start_response, error, port):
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
    conn = HTTPConnection("127.0.0.1", port, timeout=6)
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


class PortalHost:
    """One registered product per WSGI mount. The worker remains on loopback."""
    def __init__(self, portal, *, public, assets, snapshots, endpoints,
                 costly, report_paths, report_port=18745, limit=1, max_query=16384):
        self.portal, self.public = portal, public
        self.assets, self.snapshots = assets, snapshots
        self.endpoints, self.costly = endpoints, costly
        self.limit = BoundedSemaphore(limit)
        self.report_paths, self.report_port = report_paths, report_port
        self.max_query = max_query
        for path in self.assets:
            if not re.fullmatch(r"/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*", path):
                raise ValueError("Only named files can be served")
        if not set(portal.paths.values()) <= set(self.assets):
            raise ValueError("Unregistered page asset")

    def __call__(self, environ, start_response):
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

        if self.report_paths.fullmatch(path):
            return reports(environ, start_response, error, self.report_port)
        if method not in ("GET", "HEAD"):
            return error(
                "405 Method Not Allowed", "Method not allowed", [("Allow", "GET, HEAD")]
            )
        if len(query) > self.max_query:
            return error("414 URI Too Long", "Query too long")
        try:
            if path == "/healthz":
                return respond("200 OK", "text/plain", b"ok\n")
            if path in self.snapshots:
                if query:
                    return error("400 Bad Request", "No parameters expected")
                source = self.snapshots[path]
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
            if path in self.endpoints:
                heavy = self.costly(path,query)
                if heavy and not self.limit.acquire(blocking=False):
                    return error(
                        "503 Service Unavailable",
                        "گزارش سنگین دیگری در حال اجراست. کمی بعد دوباره تلاش کنید.",
                        [("Retry-After", "5")],
                    )
                try:
                    data = self.endpoints[path](query, compressed)
                finally:
                    if heavy:
                        self.limit.release()
                return respond("200 OK", JSON, data, encoded=compressed)
            else:
                path = self.portal.resolve(path, query)
                if path not in self.assets and path not in self.portal.bundles:
                    return error("404 Not Found", "Not found")
                source = self.public() / path[1:]
                if source.is_symlink() or not source.is_file():
                    return error("404 Not Found", "Not found")
                mime = self.assets.get(path) or self.portal.bundles[path]
                stat = source.stat()
                compressed = compressed and mime not in ("font/woff2", "image/webp") and stat.st_size > 1024
                stamp = (stat.st_ino, stat.st_mtime_ns, stat.st_size)
                digest, data = static_body(source, stamp, compressed)
                policy = "no-cache"
                if path in self.portal.bundles and query == "v=" + digest:
                    policy = "public, max-age=31536000, immutable"
                elif mime in ("font/woff2", "image/webp", "image/svg+xml"):
                    policy = "public, max-age=86400"
                return respond("200 OK", mime, data, encoded=compressed,
                               digest=digest, policy=policy)
        except ValueError as exc:
            return error("400 Bad Request", str(exc))
        except (sqlite3.Error, OSError):
            return error("503 Service Unavailable", "داده در دسترس نیست.")
