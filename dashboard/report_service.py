"""Loopback-only production report API. No generic file serving or raw query endpoint."""

import argparse
import gzip
import hmac
import json
import os
import re
import secrets
import sys
import time
from collections import Counter, deque
from contextlib import closing
from http.cookies import CookieError, SimpleCookie
from pathlib import Path
from threading import Lock


if __name__ == "__main__":
    for var in (
        "OPENBLAS_NUM_THREADS",
        "MKL_NUM_THREADS",
        "OMP_NUM_THREADS",
        "NUMEXPR_NUM_THREADS",
        "VECLIB_MAXIMUM_THREADS",
        "UV_THREADPOOL_SIZE",
    ):
        os.environ[var] = "1"
    os.environ.setdefault("ARROW_DEFAULT_MEMORY_POOL", "system")

if __package__:
    from . import backend, report_jobs, report_queue
else:
    import backend
    import report_jobs
    import report_queue


ORIGIN = "https://hbsir.khordad.site"
JOBS, CHECK, WIZARD = "/api/report-jobs", "/api/report-check", "/api/report-wizard"
FORM = "application/x-www-form-urlencoded"
JSON = "application/json; charset=utf-8"
MAX_BODY = 4096


def encode(data):
    return json.dumps(
        data, ensure_ascii=False, allow_nan=False, separators=(",", ":")
    ).encode()


class Limit:
    """Bound preflight CPU even for clients submitting invalid or changing selections."""

    def __init__(self):
        self.lock = Lock()
        self.requests = deque()
        self.by_owner = Counter()

    def allow(self, owner):
        with self.lock:
            now = time.monotonic()
            while self.requests and self.requests[0][0] <= now - 60:
                _, old = self.requests.popleft()
                self.by_owner[old] -= 1
                if not self.by_owner[old]:
                    del self.by_owner[old]
            if len(self.requests) >= 600 or self.by_owner[owner] >= 60:
                return False
            self.requests.append((now, owner))
            self.by_owner[owner] += 1
            return True


class ReportService:
    def __init__(self, storage):
        self.limit = Limit()
        self.cat = backend.trends.catalog(backend.EXPENSE_LABELS, backend.SOURCE_LABELS)
        self.wizard = encode(
            dict(
                report_jobs.engine.manifest(),
                reports=list(report_jobs.catalogue().values()),
            )
        )
        self.compressed = gzip.compress(self.wizard, compresslevel=3, mtime=0)
        storage = Path(storage).resolve()
        if storage.is_relative_to(backend.PUBLIC.resolve()):
            raise ValueError("Report storage must be private")
        storage.mkdir(mode=0o700, parents=True, exist_ok=True)
        key = storage / "sessions.key"
        if not key.exists():
            with os.fdopen(
                os.open(key, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "wb"
            ) as stream:
                stream.write(secrets.token_bytes(32))
        self.secret = key.read_bytes()
        if len(self.secret) != 32:
            raise RuntimeError("Incomplete report session key")
        self.jobs = report_queue.ReportQueue(storage, self._build_pdf)

    def _build_pdf(self, query):
        data = report_jobs.build(query, self.cat)
        if not data.startswith(b"%PDF-") or not data[-1024:].rstrip().endswith(
            b"%%EOF"
        ):
            raise RuntimeError("Incomplete PDF")
        return data

    def close(self):
        self.jobs.close()

    def sign(self, nonce):
        return (
            nonce + hmac.digest(self.secret, nonce.encode("ascii"), "sha256")[:16].hex()
        )

    def owner(self, raw):
        cookies = SimpleCookie()
        try:
            cookies.load(raw)
        except CookieError:
            return None
        if "report_session" in cookies:
            token = cookies["report_session"].value
            if re.fullmatch("[a-f0-9]{64}", token) and hmac.compare_digest(
                token, self.sign(token[:32])
            ):
                return token
        return None

    def __call__(self, env, start_response):
        method = env.get("REQUEST_METHOD", "")
        path = env.get("PATH_INFO", "")
        headers = [
            ("Cache-Control", "private, no-store"),
            ("Vary", "Cookie, Accept-Encoding"),
            ("X-Content-Type-Options", "nosniff"),
            ("Referrer-Policy", "no-referrer"),
        ]

        def send(body, status="200 OK", mime=JSON):
            headers.extend([("Content-Type", mime), ("Content-Length", str(len(body)))])
            start_response(status, headers)
            return [] if method == "HEAD" else [body]

        def error(status, message):
            return send(encode({"error": message}), status)

        download = re.fullmatch(JOBS + "/([a-f0-9]{32})", path)
        if path not in (JOBS, CHECK, WIZARD, "/healthz") and not download:
            return error("404 Not Found", "Not found")
        allowed = (
            ("POST",)
            if path == CHECK
            else ("GET", "HEAD", "POST")
            if path == JOBS
            else ("GET", "HEAD")
        )
        if method not in allowed:
            headers.append(("Allow", ", ".join(allowed)))
            return error("405 Method Not Allowed", "Method not allowed")
        if env.get("QUERY_STRING"):
            return error("400 Bad Request", "No parameters expected")
        if env.get("HTTP_ORIGIN", ORIGIN) != ORIGIN:
            return error("403 Forbidden", "Origin not allowed")
        if path == "/healthz":
            return send(b"ok\n", mime="text/plain; charset=utf-8")

        try:
            owner = self.owner(env.get("HTTP_COOKIE", ""))
            if download:
                content = self.jobs.download(owner, download[1]) if owner else None
                if not content:
                    return error("404 Not Found", "Not found")
                if content.startswith(b"%PDF-"):
                    ext, mime = "pdf", "application/pdf"
                elif content.startswith(b"<!doctype html>"):
                    ext, mime = "html", "text/html; charset=utf-8"
                else:
                    return error("404 Not Found", "Not found")
                headers.append(
                    (
                        "Content-Disposition",
                        f'attachment; filename="report-{download[1]}.{ext}"',
                    )
                )
                return send(content, mime=mime)
            new = not owner
            if new:
                if method == "POST":
                    return error(
                        "422 Unprocessable Entity",
                        "برای دریافت گزارش، کوکی مرورگر را فعال و صفحه را بازخوانی کنید.",
                    )
                owner = self.sign(secrets.token_hex(16))
            if new or path == WIZARD or method == "POST":
                headers.append(
                    (
                        "Set-Cookie",
                        f"report_session={owner}; HttpOnly; Secure; SameSite=Strict; Path=/api/; Max-Age=604800",
                    )
                )
            if path == WIZARD:
                if "gzip" in {
                    s.strip()
                    for s in env.get("HTTP_ACCEPT_ENCODING", "").lower().split(",")
                }:
                    headers.append(("Content-Encoding", "gzip"))
                    return send(self.compressed)
                return send(self.wizard)
            if method != "POST":
                return send(encode(self.jobs.list_jobs(owner)))
            if (
                env.get("HTTP_X_REPORT") != "wizard"
                or env.get("CONTENT_TYPE", "").partition(";")[0].strip().lower() != FORM
            ):
                return error("400 Bad Request", "درخواست را از فرم گزارش ثبت کنید.")
            size = env.get("CONTENT_LENGTH", "")
            if not re.fullmatch("[0-9]{1,5}", size) or not 1 <= int(size) <= MAX_BODY:
                return error("400 Bad Request", "اندازهٔ درخواست معتبر نیست.")
            if not self.limit.allow(owner):
                headers.append(("Retry-After", "60"))
                return error(
                    "429 Too Many Requests",
                    "تعداد درخواست‌ها زیاد است. یک دقیقهٔ دیگر دوباره تلاش کنید.",
                )
            raw = env["wsgi.input"].read(int(size))
            if len(raw) != int(size) or not raw.isascii():
                return error("400 Bad Request", "ورودی گزارش معتبر نیست.")
            try:
                query = report_jobs.checked(
                    raw.decode("ascii"), self.cat, suggest=path == CHECK
                )
                if path == CHECK:
                    return send(encode(query))
                job = self.jobs.submit(owner, query)
            except ValueError as exc:
                message = str(exc)
                if not re.match("[آ-ی۰-۹]", message):
                    message = "ورودی‌های گزارش را بازبینی کنید."
                return error("422 Unprocessable Entity", message[:480])
            return send(encode(job), "202 Accepted")
        except Exception:
            # Never include server paths, raw data or exception details in the response.
            return error(
                "503 Service Unavailable",
                "خدمت گزارش فعلاً در دسترس نیست. دوباره تلاش کنید.",
            )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=18745)
    parser.add_argument("--storage", type=Path, required=True)
    args = parser.parse_args()
    sys.path.insert(0, str(backend.ROOT / "waitress-3.0.2-py3-none-any.whl"))
    from waitress import serve
    import pyarrow

    pyarrow.set_cpu_count(1)
    pyarrow.set_io_thread_count(1)
    os.umask(0o077)
    with closing(ReportService(args.storage)) as app:
        serve(
            app,
            host="127.0.0.1",
            port=args.port,
            threads=2,
            connection_limit=18,
            backlog=16,
            channel_timeout=30,
            cleanup_interval=10,
            max_request_header_size=16 * 1024,
            max_request_body_size=MAX_BODY,
            outbuf_overflow=256 * 1024,
            outbuf_high_watermark=512 * 1024,
            log_socket_errors=False,
            expose_tracebacks=False,
            ident="",
        )
