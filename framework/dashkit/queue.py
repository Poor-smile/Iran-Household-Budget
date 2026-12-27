"""Single-worker queue for private aggregate reports on a single host.

The caller supplies canonical, validated query strings and an unguessable
session token. The result and its visibility become durable in one commit.
Keep this directory outside the web root and off shared network storage.
"""

import hashlib
import secrets
import sqlite3
import threading
import time
from collections import deque
from pathlib import Path
from typing import Callable


TTL = 24 * 3600
MAX_FILE = 8 * 1024**2
MAX_STORAGE = 512 * 1024**2
ERROR = "ساخت گزارش کامل نشد. کمی بعد دوباره درخواست بدهید."
FIELDS = "id,query,status,error,created,format,expires"


def _owner(token: str) -> str:
    if not token:
        raise ValueError("نشست مرورگر معتبر نیست. صفحه را دوباره باز کنید.")
    return hashlib.sha256(token.encode()).hexdigest()


class ReportQueue:
    def __init__(self, path: Path, build: Callable[[str], bytes], *, capacity=40, per_owner=5):
        self.capacity, self.per_owner = capacity, per_owner
        self.waits = deque(maxlen=256)
        path = Path(path)
        path.mkdir(mode=0o700, parents=True, exist_ok=True)
        self._build = build
        self._condition = threading.Condition()
        self._stopping = False
        # A separate SQLite lock guards restart recovery without holding a
        # transaction on the jobs database during potentially slow builds.
        self._lease = sqlite3.connect(
            path / "worker.lock", check_same_thread=False, timeout=0
        )
        try:
            self._lease.execute("BEGIN EXCLUSIVE")
            self._db = sqlite3.connect(path / "jobs.sqlite", check_same_thread=False)
            self._db.row_factory = sqlite3.Row
            with self._db as db:
                db.executescript("""
                    CREATE TABLE IF NOT EXISTS jobs (
                        seq INTEGER PRIMARY KEY,
                        id TEXT NOT NULL UNIQUE,
                        owner TEXT NOT NULL,
                        query TEXT NOT NULL,
                        created REAL NOT NULL,
                        ticket INTEGER NOT NULL,
                        status TEXT NOT NULL,
                        error TEXT NOT NULL DEFAULT '',
                        expires REAL,
                        file BLOB,
                        format TEXT NOT NULL DEFAULT 'html'
                    );
                    CREATE INDEX IF NOT EXISTS by_owner ON jobs(owner, query);
                    CREATE INDEX IF NOT EXISTS by_expiry ON jobs(expires);
                    CREATE INDEX IF NOT EXISTS by_time ON jobs(created);
                    CREATE INDEX IF NOT EXISTS by_ticket ON jobs(ticket);
                    CREATE INDEX IF NOT EXISTS by_size ON jobs(length(file));
                """)
                # Ready files from the previous release retain their original
                # bytes, expiry and owner. No BLOBs are read when polling.
                if "format" not in {
                    row["name"] for row in db.execute("PRAGMA table_info(jobs)")
                }:
                    db.execute(
                        "ALTER TABLE jobs ADD COLUMN format TEXT NOT NULL DEFAULT 'html'"
                    )
                db.execute(
                    "UPDATE jobs SET status='queued', format='pdf' WHERE status IN ('queued','running')"
                )
            self._thread = threading.Thread(
                target=self._work, name="report-worker", daemon=True
            )
            self._thread.start()
        except Exception:
            if hasattr(self, "_db"):
                self._db.close()
            self._lease.close()
            raise

    def close(self):
        """Finish the current job. Pending jobs resume on the next start."""
        with self._condition:
            self._stopping = True
            self._condition.notify()
        self._thread.join()
        with self._condition:
            self._db.close()
            self._lease.close()

    def _order(self):
        """Round robin across owners, FIFO within an owner's requests."""
        lines = {}
        current = None
        for row in self._db.execute(
            "SELECT id,owner,status FROM jobs WHERE expires IS NULL ORDER BY ticket,seq"
        ):
            if row["status"] == "running":
                current = row["owner"]
            else:
                lines.setdefault(row["owner"], deque()).append(row["id"])
        if current in lines:
            lines[current] = lines.pop(current)
        while lines:
            for key, line in list(lines.items()):
                yield line.popleft()
                if not line:
                    del lines[key]

    def _describe(self, rows):
        positions = {key: i for i, key in enumerate(self._order(), 1)}
        return [dict(row, position=positions.get(row["id"], 0)) for row in rows]

    def submit(self, owner: str, query: str) -> dict:
        owner = _owner(owner)
        if not query or len(query.encode()) > 8192:
            raise ValueError("ورودی گزارش معتبر نیست. گزینه‌ها را بازبینی کنید.")
        with self._condition, self._db as db:
            if self._stopping:
                raise ValueError(ERROR)
            now = time.time()
            db.execute("DELETE FROM jobs WHERE expires<=?", (now,))
            existing = db.execute(
                f"SELECT {FIELDS} FROM jobs WHERE owner=? AND query=? AND status!='failed' AND format='pdf'",
                (owner, query),
            ).fetchone()
            if existing:
                return self._describe([existing])[0]
            total, mine = db.execute(
                "SELECT COUNT(*),COUNT(*) FILTER (WHERE owner=?) FROM jobs WHERE expires IS NULL",
                (owner,),
            ).fetchone()
            if mine >= self.per_owner:
                count = str(self.per_owner).translate(str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹"))
                raise ValueError(
                    f"{count} درخواست شما در صف یا در حال ساخت است. تا پایان یکی از آن‌ها صبر کنید."
                )
            if total >= self.capacity:
                raise ValueError(
                    "صف ساخت گزارش پر است. چند دقیقهٔ دیگر دوباره درخواست بدهید."
                )
            recent, personal = db.execute(
                "SELECT COUNT(*),COUNT(*) FILTER (WHERE owner=?) FROM jobs WHERE created>?",
                (owner, now - 60),
            ).fetchone()
            if personal >= 10 or recent >= 120:
                raise ValueError(
                    "تعداد درخواست‌ها زیاد است. یک دقیقهٔ دیگر دوباره درخواست بدهید."
                )
            # Reserve enough room for every active job to succeed. Use only
            # the small covering index, never scan finished report bodies.
            used = db.execute(
                "SELECT COALESCE(SUM(length(file)),0) FROM jobs INDEXED BY by_size"
            ).fetchone()[0]
            if used + (total + 1) * MAX_FILE > MAX_STORAGE:
                raise ValueError(
                    "فضای نگهداری گزارش‌ها پر شده است. بعداً دوباره درخواست بدهید."
                )
            key = secrets.token_hex(16)
            db.execute(
                """INSERT INTO jobs(id,owner,query,created,ticket,status,format)
                   SELECT ?,?,?,?,COALESCE(MAX(ticket),0)+1,'queued','pdf' FROM jobs""",
                (key, owner, query, now),
            )
            self._condition.notify()
            return self._describe(
                db.execute(f"SELECT {FIELDS} FROM jobs WHERE id=?", (key,))
            )[0]

    def list_jobs(self, owner: str) -> list[dict]:
        with self._condition:
            return self._describe(
                self._db.execute(
                    f"""SELECT {FIELDS} FROM jobs WHERE owner=? AND
                    (expires IS NULL OR expires>?) ORDER BY seq DESC""",
                    (_owner(owner), time.time()),
                )
            )

    def download(self, owner: str, job_id: str) -> bytes | None:
        with self._condition:
            row = self._db.execute(
                "SELECT file FROM jobs WHERE id=? AND owner=? AND status='ready' AND expires>?",
                (job_id, _owner(owner), time.time()),
            ).fetchone()
            return row[0] if row else None

    def _render(self, query):
        try:
            content = self._build(query)
            if isinstance(content, bytes) and 0 < len(content) <= MAX_FILE:
                return content, ""
        except ValueError as exc:
            message = str(exc)
            if message and "آ" <= message[0] <= "ی":
                return None, message
        except Exception:
            # Never include exception details, paths or query traces in a job.
            pass
        return None, ERROR

    def _claim(self):
        with self._db as db:
            db.execute("DELETE FROM jobs WHERE expires<=?", (time.time(),))
            key = next(self._order(), None)
            if key:
                owner, query, created = db.execute(
                    "SELECT owner,query,created FROM jobs WHERE id=?", (key,)
                ).fetchone()
                db.execute("UPDATE jobs SET status='running' WHERE id=?", (key,))
                self.waits.append(max(0, time.time()-created))
                return key, owner, query

    def _finish(self, key, owner, content, error):
        with self._db as db:
            db.execute(
                "UPDATE jobs SET status=?,error=?,file=?,expires=? WHERE id=?",
                (
                    "failed" if error else "ready",
                    error,
                    content,
                    time.time() + TTL,
                    key,
                ),
            )
            # Put this owner's remaining work behind everyone already waiting.
            db.execute(
                """UPDATE jobs SET ticket=(SELECT MAX(ticket)+1 FROM jobs)
                   WHERE owner=? AND status='queued'""",
                (owner,),
            )

    def _work(self):
        pending = None
        while True:
            with self._condition:
                try:
                    if pending:
                        self._finish(*pending)
                        pending = None
                    if self._stopping:
                        return
                    job = self._claim()
                except sqlite3.Error:
                    # Preserve the rendered bytes through a transient write
                    # failure. On shutdown a running job is recovered at boot.
                    if self._condition.wait_for(lambda: self._stopping, timeout=1):
                        return
                    continue
                if not job:
                    self._condition.wait(timeout=60)
                    continue
            # Never block the HTTP handlers on report calculation or rendering.
            key, owner, query = job
            pending = key, owner, *self._render(query)
