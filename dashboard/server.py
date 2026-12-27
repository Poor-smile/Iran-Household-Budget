"""Production adapter for the seven-page household-budget product."""
import argparse
import re
import sys
from urllib.parse import parse_qsl

if __package__:
    from . import backend
else:
    import backend


from dashkit.portal import PortalHost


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
    **{path: "text/html" for path in backend.portal.paths.values()},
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
    "/shifts.js": "text/javascript",
    "/shifts.css": "text/css",
    "/shifts-chart.css": "text/css",
    "/shifts-chart.js": "text/javascript",
    "/shifts-data.js": "text/javascript",
    "/cross-results.js": "text/javascript",
    "/cross-results.css": "text/css",
    "/cross-model.js": "text/javascript",
    "/combined.js": "text/javascript",
    "/combined.css": "text/css",
    "/combo-visual.css": "text/css",
    "/combo-visual.js": "text/javascript",
    "/combo-reading.js": "text/javascript",
    "/app.js": "text/javascript",
    "/inflation.js": "text/javascript",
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
PAGES = tuple(backend.portal.pages)
BUNDLES = backend.portal.bundles
REPORT_ROUTES = re.compile(r"/api/report-(?:wizard|check|jobs(?:/[a-f0-9]{32})?)")


def heavy(path, query):
    return path == "/api/cross" or any(
        (k == "items" and (v.count(",") >= 32 or v == "all"))
        or (k == "split" and v == "grid")
        for k, v in parse_qsl(query, keep_blank_values=True, max_num_fields=9)
    )


def create_app(report_port=18745):
    return PortalHost(
        backend.portal, public=lambda: backend.PUBLIC, assets=STATIC, snapshots=SNAPSHOTS,
        endpoints={path: lambda query, compress, target=path: backend.analysis_response(target, query, compress)
                   for path in ("/api/trends", "/api/combined", "/api/cross")},
        costly=heavy, report_paths=REPORT_ROUTES, report_port=report_port, limit=1,
    )


app = create_app()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=18741)
    parser.add_argument("--report-port", type=int, default=18745)
    args = parser.parse_args()
    app = create_app(args.report_port)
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
