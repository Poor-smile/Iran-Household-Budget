"""Typeset one private aggregate report. Only data, never user markup, enters Typst."""
import json
import io
import os
import re
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path

HERE = Path(__file__).resolve().parent


def text(node):
    # Keep signed numbers and code runs together inside right-to-left paragraphs.
    s = node.text or ""
    for c in node:
        part = text(c)
        if c.tag == "bdi":
            part = "\u2066" + part + "\u2069"
        elif c.tag in ("small", "strong", "br", "b", "p"):
            part = "\n" + part
        s += part + (c.tail or "")
    return s.replace("\u3000", "  ").strip()


def bar(node):
    if node is None:
        return None
    def val(key, field):
        found = re.search(field + r":([0-9.e+-]+)%", node.find(key).get("style"))
        return max(0, min(100, float(found[1])))
    return [val("i","left"), val("em","left"), val("em","width")]


def section(node):
    tag = node.get("class") or node.tag
    if node.tag == "svg":
        node.set("xmlns", "http://www.w3.org/2000/svg")
        node.set("font-family", "IRNazanin")
        node.set("font-size", "15")
        for t in node.iter("text"):
            # SVG labels are rendered by the same private font collection.
            if t.get("style"):
                for k, v in re.findall(r"([\w-]+):([^;]+)", t.attrib.pop("style")):
                    t.set(k, "#222" if k == "fill" and v != "#fff" else v)
        return ["map" if tag == "re-map" else "chart", ET.tostring(node, encoding="unicode")]
    if node.tag == "table" or node.find("table") is not None:
        rows = list(node.iter("tr"))
        return ["table", tag, [[[text(c), bar(c.find('.//span[@class="re-range"]'))]
                                 for c in row] for row in rows]]
    if tag == "score":
        return [tag, [[text(c[0]), text(c[1])] for c in node]]
    if tag == "re-pair":
        return [tag, text(node[0]), bar(node[1]), text(node[2])]
    if tag == "re-key":
        return [tag, [[c[0].get("style").split(":")[-1], text(c)] for c in node]]
    if tag == "figure":
        return [tag, [section(c) for c in node]]
    return [tag, text(node)]


def parse(document):
    raw = document.decode("utf8").split('<main id="pages">', 1)[1].split("</main>", 1)[0]
    root = ET.fromstring("<root>" + raw.replace("<br>", "<br/>").replace("&nbsp;", " ") + "</root>")
    cover = root[0][0]
    return {
        "series": text(cover[0]), "source": text(cover[2]),
        "front": [section(c) for c in cover[1]],
        "pages": [{"top": list(map(text, p[0])), "foot": list(map(text, p[2])),
                   "body": [section(c) for c in p[1]]} for p in root[1:]]
    }


def typeset(data):
    import typst
    font_dir = os.environ.get("HBSIR_PDF_FONTS")
    if not font_dir and sys.platform == "win32":
        font_dir = os.path.join(os.environ["LOCALAPPDATA"], "Microsoft", "Windows", "Fonts")
    faces = [Path(font_dir) / n for n in ("IRNazanin.ttf", "IRNazaninBold.ttf")]
    with tempfile.TemporaryDirectory() as work:
        for face in faces:
            (Path(work) / face.name).write_bytes(face.read_bytes())
        return typst.compile(
            str(HERE / "report.typ"), font_paths=[work], ignore_system_fonts=True,
            sys_inputs={"report": json.dumps(data, ensure_ascii=False)}, pdf_tags=False
        )


def render(document):
    data = parse(document)
    pages = data["pages"]
    # Bound the typesetter's working set even for a 150+ page appendix. Each
    # child releases its layout and shaping caches before the next part starts.
    size = 10
    if len(pages) <= size:
        return typeset(data)
    from pypdf import PdfWriter, PdfReader
    writer = PdfWriter()
    for i in range(0, len(pages), size):
        part = dict(data, pages=pages[i:i+size])
        content = subprocess.run(
            [sys.executable, "-B", __file__, "--part"],
            input=json.dumps(part, ensure_ascii=False).encode(),
            capture_output=True, check=True, timeout=30
        ).stdout
        reader = PdfReader(io.BytesIO(content))
        if len(reader.pages) != 1 + len(part["pages"]):
            raise RuntimeError("Unexpected pagination")
        for page in reader.pages[1 if i else 0:]:
            writer.add_page(page)
    writer.add_metadata({"/Title": data["front"][1][1]})
    output = io.BytesIO()
    writer.write(output)
    return output.getvalue()


if __name__ == "__main__":
    try:
        if sys.argv[1:] == ["--part"]:
            pdf = typeset(json.load(sys.stdin.buffer))
        else:
            pdf = render(sys.stdin.buffer.read(8 * 1024**2 + 1))
        sys.stdout.buffer.write(pdf)
    except Exception as exc:
        print("PDF generation failed", type(exc).__name__, file=sys.stderr)
        sys.exit(1)
