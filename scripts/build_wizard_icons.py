"""Run after npm pack @material-symbols/svg-400@0.51.0 --pack-destination temp/symbols."""

import sys
import tarfile
from pathlib import Path
from xml.etree import ElementTree

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))
from dashboard.report_inputs import inputs  # noqa: E402

public = root / "dashboard/public"
names = {r[key] for r in inputs() for key in ["icon", "familyIcon"]}
names.update(
    "search category download arrow_forward arrow_back arrow_back_ios_new close check schedule check_circle info folder_open list_alt tune fact_check edit refresh domain trophy featured_seasonal_and_gifts grid_view auto_stories receipt_long rule assignment groups bookmark filter_alt".split()
)
names.update("menu close left_panel_open left_panel_close show_chart analytics compare_arrows dashboard donut_large map timeline table_chart trending_up description".split())
svg = [
    '<svg xmlns="http://www.w3.org/2000/svg"><!-- Google Material Symbols Outlined; extracted and combined as symbols. Apache-2.0, see material-symbols-license.txt -->'
]
with tarfile.open(root / "temp/symbols/material-symbols-svg-400-0.51.0.tgz") as archive:
    (public / "material-symbols-license.txt").write_bytes(
        archive.extractfile("package/LICENSE").read()
    )
    for name in sorted(
        names, key=lambda x: archive.getmember("package/outlined/" + x + ".svg").offset
    ):
        icon = ElementTree.fromstring(
            archive.extractfile("package/outlined/" + name + ".svg").read()
        )
        svg.append(f'<symbol id="{name}" viewBox="{icon.attrib["viewBox"]}">')
        for path in icon:
            svg.append('<path d="' + path.attrib["d"] + '"/>')
        svg.append("</symbol>")
(public / "report-icons.svg").write_text("\n".join(svg + ["</svg>"]), encoding="utf-8")
