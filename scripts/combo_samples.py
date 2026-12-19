"""Build the two-wave sample for the offline combination explorer. Aggregate API only."""
import json
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from dashboard import backend as b, trends as t

CAT = t.catalog(b.EXPENSE_LABELS, b.SOURCE_LABELS)
CPI = {x["year"]: x["index"] for x in json.loads((b.PUBLIC/"cpi.json").read_text("utf8"))["annual"]}
ITEMS = {x["id"]: x["label"] for x in CAT["items"] if x["unit"] == "kg"
         and x["first"] <= 1394 and x["last"] >= 1403 and "عنوان در سال" not in x["note"]}
GEO = {"all":"کل کشور", **{str(p["id"]):p["label"] for p in CAT["provinces"]}}
DEST = ROOT / "temp/combo_samples.json"


def direction(start, end):
    return "".join("+" if a < b else "-" if b < a else "=" for a,b in zip(start,end))


def build():
    rows, counts = [], Counter()
    for area in ("Urban", "Rural"):
        for dec in ("1,2,3,4,5,6,7", "all"):
            for pid in GEO:
                base = f"years=1394,1403&provinces={pid}&areas={area}&deciles={dec}&split=item&basis=household"

                def read(keys, metric):
                    series = {}
                    for i in range(0,len(keys),95):
                        part = ",".join(keys[i:i+95])
                        res = t.query(base+f"&items={part}&metric={metric}", CAT)
                        series.update({s["id"]:s["points"] for s in res["series"]})
                    return series

                money = read(["income","net",*ITEMS],"cost")
                kilos = read(list(ITEMS),"quantity")
                for k in ITEMS:
                    pairs = []
                    small = False
                    for y,inc,exp,cost,qty in zip((1394,1403),money["income"],money["net"],money[k],kilos[k]):
                        ps = (inc,exp,cost,qty)
                        if any(p["value"] is None or p["reason"] for p in ps):
                            counts["missing"] += 1
                            break
                        if cost["reporters"] != qty["reporters"] or inc["n"] != exp["n"]:
                            counts["coverage"] += 1
                            break
                        small |= min(cost["reporters"],inc["n"]) < 30
                        factor = CPI[1404]/CPI[y]
                        I,E,A = [p["value"] * factor for p in ps[:3]]
                        Q = qty["value"]
                        if min(E,A,Q) <= 0:
                            counts["nonpositive"] += 1
                            break
                        pairs.append([I,E,A/E*100,Q,A,A/Q])
                    if len(pairs) == 2:
                        sig = direction(*pairs)
                        counts["small" if small else "normal"] += 1
                        rows.append([sig,k,pid,int(area=="Rural"),int(dec=="all"),int(small),
                                     *[[round(x,7) for x in vals] for vals in pairs]])
            print(area,dec,counts,flush=True)
    data = dict(rows=rows,items=ITEMS,geo=GEO,counts=counts)
    DEST.parent.mkdir(exist_ok=True,parents=True)
    DEST.write_text(json.dumps(data,ensure_ascii=False,allow_nan=False,separators=(",",":")),"utf8")
    print(len(ITEMS),len(rows),Counter(r[0] for r in rows if not r[5]))
    for r in [r for r in rows if r[0]=="+--+--" and r[2]=="16" and r[3:6]==[0,0,0]][:12]:
        print(ITEMS[r[1]],r)


if __name__=="__main__":
    build()
