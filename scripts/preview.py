"""Preview the two self-contained views. No database or package install needed."""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

PUBLIC = Path(__file__).resolve().parents[1] / "dashboard" / "public"
TYPES = {".css": "text/css", ".js": "text/javascript", ".html": "text/html",
         ".svg": "image/svg+xml", ".json": "application/json", ".woff2": "font/woff2",
         ".csv": "text/csv", ".webp": "image/webp"}
PAGES = {"/": "home.html", "/home.html": "home.html", "/inflation.html": "inflation.html"}
ONLINE = {"/overview", "/index.html", "/combined.html", "/shifts.html",
          "/reports.html", "/trends.html"}
ASSETS = {"appearance.js", "analysis-nav.js", "Vazirmatn.woff2", "report-icons.svg",
          "home-data.json", "cpi.json", "cpi-annual.csv", "cpi-monthly.csv",
          "inflation-table.js", "navigation.css", "style.css"}
ASSETS.update(f"{name}.{ext}" for name in ("theme", "loading", "home", "inflation", "guide")
              for ext in ("js", "css"))
ASSETS.update(f"tour-{n}{theme}.webp" for n in range(1, 4) for theme in ("", "-dark"))


class Preview(BaseHTTPRequestHandler):
    def do_GET(self):
        url = urlsplit(self.path)
        path = url.path
        if path in ONLINE or (path == "/" and url.query.startswith("items=")):
            page = path if path != "/" else "/trends.html"
            if page == "/overview":
                tab = parse_qs(url.query).get("tab", [""])[0]
                if tab in {"home", "mix", "geo", "trend", "table"}:
                    page += "?tab=" + tab
            data = f"""<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8">
              <title>پیش‌نمایش محلی</title><style>@view-transition {{ navigation: auto; }} body{{margin:12vh auto;padding:2em;
              max-width:32em;font:18px/2 Tahoma,sans-serif}}a{{color:#00675e}}</style>
              <h1>پیش‌نمایش محلی</h1><p>برای این بخش به بانک دادهٔ خانوار نیاز دارید.
              راه‌اندازی کامل در فایل SETUP.md توضیح داده شده است.</p>
              <p><a href="https://hbsir.khordad.site{page}">مشاهدهٔ این بخش در سایت اصلی</a></p>
              <a href="/">خانه</a> · <a href="/inflation.html">تورم</a>
              <p dir="ltr" lang="en">This view needs a survey database. See SETUP.md or
              <a href="https://hbsir.khordad.site{page}">open the hosted view</a>.</p></html>""".encode()
            mime = "text/html"
        else:
            name = PAGES.get(path)
            if not name and path.startswith("/") and path[1:] in ASSETS:
                name = path[1:]
            if not name or not (PUBLIC / name).is_file() or (PUBLIC / name).is_symlink():
                self.send_error(404)
                return
            data = (PUBLIC / name).read_bytes()
            mime = TYPES[Path(name).suffix]
        self.send_response(200)
        self.send_header("Content-Type", mime + ("; charset=utf-8" if mime.startswith("text/") else ""))
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        if self.command == "GET":
            self.wfile.write(data)

    do_HEAD = do_GET


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8741)
    with ThreadingHTTPServer(("127.0.0.1", parser.parse_args().port), Preview) as server:
        print(f"Preview at http://127.0.0.1:{server.server_port}/", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
