"""Compile printable report copy; no household records or network access."""
import base64
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
COPY = ROOT / 'team/report-copy'
WEB = ROOT / 'dashboard/public'


def read(path):
    return path.read_text(encoding="utf-8-sig")


def build():
    reports = json.loads(read(COPY / "library.fa.json"))["reports"]
    visuals = json.loads(read(COPY / "visuals.fa.json"))
    analysis = json.loads(read(COPY / "analysis.fa.json"))
    texts = dict((k, (x, y)) for k, x, y in (
        line.split("|") for line in read(COPY / "reading.fa.txt").splitlines() if line.strip()
    ))
    assert [r["id"] for r in reports] == list(range(1, 146))
    assert {r["family"] for r in reports} == texts.keys()
    for r in reports:
        key = str(r["id"])
        r["analysis"] = analysis[key]
        r["reading"], r["test"] = texts[r["family"]]
        r["visual"] = visuals[key]
        assert len(r["visual"]) == 3 and all(r["visual"]) and r["analysis"]
    book = dict(reports=reports, modes=visuals["modes"])
    script = "window.reportBook=" + json.dumps(book, ensure_ascii=False) + ";\n"
    (WEB / "report-book.js").write_text(script, encoding="utf-8")


def standalone(snapshot):
    html = read(WEB / "reports-preview.html")
    font = base64.b64encode((WEB / "Vazirmatn.woff2").read_bytes()).decode()
    css = read(WEB / "reports.css").replace('Vazirmatn.woff2', 'data:font/woff2;base64,'+font)
    html = html.replace('<link rel="stylesheet" href="reports.css">', '<style>'+css+'</style>')
    html = html.replace('<link rel="stylesheet" href="report-extra.css">','')
    html = html.replace('<script defer src="report-extra.js"></script>','')
    scripts = []
    for name in ['report-book', 'report-source', 'report-pages', 'reports']:
        html = html.replace(f'<script defer src="{name}.js"></script>', '')
        code = read(WEB / (name+'.js')) if name != "report-source" else (
            'window.reportSnapshot=' + json.dumps(snapshot, ensure_ascii=False) + ';')
        scripts.append('<script>'+code.replace('</script', '<\\/script')+'</script>')
    target = ROOT / "output/management/print-reports-fa.html"
    target.parent.mkdir(exist_ok=True, parents=True)
    target.write_text(html.replace('</body>', '\n'.join(scripts)+'</body>'), encoding='utf-8')


if __name__ == "__main__":
    import sys
    build()
    if len(sys.argv) > 1:
        standalone(json.loads(read(Path(sys.argv[1]))))
