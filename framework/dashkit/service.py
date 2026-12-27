"""Loopback HTTP host. No filesystem URL mapping and no query logging."""
import hashlib
import json
import re
import secrets
import select
import socket
import time
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit, parse_qsl

from . import __version__
from .engine import Project
from .reports import Reports
from .runtime import Busy, Runtime, percentile
from .queue import ReportQueue

STATIC = Path(__file__).parent / "static"
WEB = {"index.html":"text/html", "app.js":"text/javascript","plot.js":"text/javascript",
       "style.css":"text/css", "Vazirmatn.woff2":"font/woff2","OFL.txt":"text/plain"}
WEB.update({"report-icons.svg":"image/svg+xml","material-symbols-license.txt":"text/plain",
            "chart-policy.js":"text/javascript"})
WEB.update({f"{series}-{i}{theme}.webp":"image/webp"
            for series in ("tour","budget") for i in (1,2,3) for theme in ("","-dark")})
POLICY = "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
ID = re.compile("[a-z0-9_-]{1,60}")


def encode(x):
    return json.dumps(x, ensure_ascii=False, sort_keys=True, allow_nan=False, separators=(",",":")).encode()


def validate(c):
    if not ID.fullmatch(c["id"]) or not re.fullmatch("#[a-fA-F0-9]{6}", c["accent"]):
        raise ValueError("شناسه یا رنگ معتبر نیست.")
    for name in ("pages","reports"):
        ids = [s["id"] for s in c.get(name, [])]
        if len(set(ids))!=len(ids) or not all(ID.fullmatch(i) for i in ids):
            raise ValueError("شناسه‌ها باید معتبر و یکتا باشند.")
    pages = {p["id"] for p in c["pages"]}
    if not pages or not any(p["kind"]=="explore" for p in c["pages"]):
        raise ValueError("صفحهٔ کاوش تعریف نشده است.")
    for p in c["pages"]:
        if p["kind"] not in ("home","explore") or not p["title"] or (
            "metric" in p and p["metric"] not in {m["id"] for m in c["metrics"]}):
            raise ValueError("صفحه معتبر نیست.")
    if any(card["page"] not in pages for card in c.get("cards", [])):
        raise ValueError("صفحهٔ کارت پیدا نشد.")
    for spec in c.get("reports",[]):
        fields = [f["id"] for f in spec["fields"]]
        if not fields or set(fields)-{"metric","start","end","regions","unit"} or len(fields)!=len(set(fields)):
            raise ValueError("فیلد گزارش معتبر نیست.")


class Installation:
    def __init__(self, path, state, *, project=None, calculators=None, font_dir=None, extra_policy=""):
        self.project = project or Project(path)
        c = self.config = self.project.config
        validate(c)
        self.id = c["id"]
        self.web = {("static/"+f if f!="index.html" else ""): (STATIC/f,t) for f,t in WEB.items()}
        if c.get("map"):
            geo = path/"map.json"
            if geo.is_symlink() or json.loads(geo.read_text("utf-8-sig"))["type"]!="FeatureCollection":
                raise ValueError("مرز جغرافیایی معتبر نیست.")
            self.web["api/map"] = geo, "application/json"
        self.policy = POLICY + "; worker-src 'none'" + extra_policy
        self.reports = Reports(c, calculators, font_dir)
        limits = c.get("limits",{})
        def size(k, default, cap):
            n = limits.get(k,default)
            if type(n)!=int or not 1<=n<=cap:
                raise ValueError("ظرفیت معتبر نیست.")
            return n
        stamp = hashlib.sha256(encode(c)+__version__.encode())
        if project is None:
            stamp.update((path/"rows.json").read_bytes())
        self.stamp = stamp.hexdigest()[:24]
        self.runtime = Runtime(self.project.query,(self.id,c["version"],self.stamp,c.get("minSample",0)),
                               parallel=size("parallel",2,16), entries=size("cache",64,512),
                               timeout=size("timeout",8,120), cooperative=True)
        self.queue = ReportQueue(state/self.id/self.stamp, self.build, capacity=size("jobs",12,100),
                                 per_owner=size("perOwner",3,20))

    def build(self, request):
        job = json.loads(request)
        spec = self.reports.validate(job)
        for attempt in range(50):
            try:
                result = self.runtime.query(job["params"])
                return self.reports.render(spec,result)
            except Busy:
                time.sleep(.1)
        raise Busy()

    def health(self):
        with self.queue._condition:
            queue = self.queue._thread.is_alive() and not self.queue._stopping
            wait = percentile(self.queue.waits)
        return dict(version=self.config["version"], source=bool(self.project.axes), queue=queue,
                    wait_p95_ms=wait, **self.runtime.stats())


class Server(ThreadingHTTPServer):
    daemon_threads = True
    def __init__(self, installs, port):
        self.apps = {a.id:a for a in installs}
        if len(self.apps)!=len(installs) or not self.apps:
            raise ValueError("شناسهٔ پروژه باید یکتا باشد.")
        super().__init__(("127.0.0.1",port), Handler)

    def server_close(self):
        super().server_close()
        for app in self.apps.values():
            app.queue.close()


class Handler(BaseHTTPRequestHandler):
    server_version = "Dashkit"
    sys_version = ""
    def log_message(self,*args):
        pass

    def send(self, body, mime="application/json", status=200, *, public=False, file=None):
        self.code = status
        if not isinstance(body,bytes):
            body = encode(body)
        tag = '"'+hashlib.sha256(body).hexdigest()+'"'
        if public and self.headers.get("If-None-Match")==tag and status==200:
            status = 304
        self.send_response(status)
        self.send_header("Content-Security-Policy", self.app.policy if self.app else POLICY)
        self.send_header("Referrer-Policy","no-referrer")
        self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("Cross-Origin-Resource-Policy","same-origin")
        self.send_header("Cache-Control", "private, no-cache" if public else "no-store")
        self.send_header("Content-Type",mime+("; charset=utf-8" if mime.startswith("text/") else ""))
        if public:
            self.send_header("ETag",tag)
        if self.cookie:
            self.send_header("Set-Cookie",self.cookie)
        if file:
            self.send_header("Content-Disposition",'attachment; filename="'+file+'"')
        if status!=304:
            self.send_header("Content-Length",str(len(body)))
        self.end_headers()
        if status!=304:
            self.wfile.write(body)

    def disconnected(self):
        return bool(select.select([self.connection],[],[],0)[0]) and not self.connection.recv(1,socket.MSG_PEEK)

    def route(self):
        host = self.headers.get("Host")
        if host not in (f"127.0.0.1:{self.server.server_port}",f"localhost:{self.server.server_port}") or (
            self.headers.get("Origin", "http://"+host)!="http://"+host):
            return self.send({},status=403)
        url = urlsplit(self.path)
        get = self.command=="GET"
        if get and url.path=="/health":
            return self.send({"core":__version__,"projects":{k:a.health() for k,a in self.server.apps.items()}})
        route = re.fullmatch(r"/p/([a-z0-9_-]+)/(.*)",url.path)
        if not route or route[1] not in self.server.apps:
            return self.send({},status=404)
        app = self.app = self.server.apps[route[1]]
        part = route[2]
        name = "dk_"+app.id
        cookies = SimpleCookie(self.headers.get("Cookie",""))
        owner = cookies[name].value if name in cookies else ""
        if not re.fullmatch("[a-f0-9]{64}",owner):
            owner = secrets.token_hex(32)
            self.cookie = f"{name}={owner}; Path=/p/{app.id}/; HttpOnly; SameSite=Strict; Max-Age=86400"
        if get and part in app.web:
            path,mime = app.web[part]
            return self.send(path.read_bytes(),mime,public=True)
        if get and part=="api/config":
            return self.send(app.config,public=True)
        if get and part=="api/query":
            pairs = parse_qsl(url.query,keep_blank_values=True,strict_parsing=True,max_num_fields=5)
            if len(dict(pairs))!=len(pairs):
                raise ValueError()
            return self.send(app.runtime.query(dict(pairs),self.disconnected))
        if part=="api/jobs":
            if get:
                return self.send(app.queue.list_jobs(owner))
            n = int(self.headers.get("Content-Length",0))
            if not 0<n<=8192 or self.headers.get_content_type()!="application/json":
                raise ValueError()
            body = json.loads(self.rfile.read(n))
            app.reports.validate(body)
            result = app.runtime.query(body["params"],self.disconnected)
            if not result["coverage"]["valid"]:
                raise ValueError("این انتخاب داده‌ای برای گزارش ندارد.")
            return self.send(app.queue.submit(owner,encode(body).decode()),status=202)
        if get and re.fullmatch(r"api/jobs/[a-f0-9]{32}",part):
            pdf = app.queue.download(owner,part.split("/")[-1])
            if pdf:
                return self.send(pdf,"application/pdf",file=app.id+".pdf")
        return self.send({},status=404)

    def do_GET(self):
        start = time.monotonic()
        self.app = self.cookie = None
        self.code = 500
        self.connection.settimeout(15)
        try:
            self.route()
        except (ValueError,TypeError,KeyError) as err:
            message = str(err)
            self.send({"error":message if message and "آ"<=message[0]<="ی" else "ورودی معتبر نیست."},status=400)
        except Busy:
            self.send({"error":"سامانه مشغول است. دوباره تلاش کنید."},status=503)
        except (ConnectionError,TimeoutError):
            pass
        except Exception:
            self.send({"error":"خطای داخلی سرویس"},status=500)
        finally:
            if self.app:
                self.app.runtime.observe(time.monotonic()-start,self.code)

    do_POST = do_GET