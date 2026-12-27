"""Wizard contracts and offline report rendering. Only normalized selections enter the queue."""

import json
import os
import re
import socket
import subprocess
from contextlib import closing
from functools import lru_cache
from html import escape
from pathlib import Path
from threading import BoundedSemaphore
from urllib.parse import parse_qsl, urlencode

if __package__:
    from . import core_bridge  # noqa: F401
    from . import combined, report_engine as engine, report_inputs, trends
else:
    import core_bridge  # noqa: F401
    import combined
    import report_engine as engine
    import report_inputs
    import trends

from dashkit.catalogue import ReportCatalogue

ROOT = Path(__file__).parent
METRIC = {
    1: 0,
    61: 3,
    62: 3,
    66: 5,
    67: 4,
    68: 4,
    69: 4,
    70: 4,
    75: 0,
    76: 3,
    77: 3,
    78: 3,
    79: 3,
    80: 3,
    106: 4,
    138: 3,
}
SPECIAL = {
    "pattern": {107, 108, 109, 110, 139},
    "month": {71, 72, 73, 74},
    "group": {141},
    "payment": {131, 134},
    "rounds": {134},
    "threshold": {53, 116},
    "shock": {132},
}
CHECK = BoundedSemaphore(1)
DEFAULT = dict(
    pattern="***-**",
    month=12,
    group=0,
    payment=300000,
    rounds=12,
    threshold=10,
    shock=10,
)
FILTERS = ("provinces", "areas", "deciles")
LIMITS = dict(provinces=31, areas=2, deciles=10)


@lru_cache(maxsize=1)
def comparable_deciles():
    """Only eligibility is public. Both decile definitions need adequate samples."""
    micro = engine.report_micro
    path = micro.DIR / "1404.parquet"
    if not path.exists():
        return {}
    frame = micro._frame(1404, path.stat().st_mtime_ns)
    result = {}
    for area in ("all", *trends.AREAS):
        rows = frame if area == "all" else frame[frame.area == area]
        valid = []
        for key in ("decile", "local"):
            counts = rows.groupby(["province", key], observed=True).size()
            valid.append(set(counts[counts >= 5].index))
        table = {}
        pairs = valid[0] & valid[1]
        if micro.PUBLIC:
            moved = rows.loc[rows.decile != rows.local]
            changes = (
                moved.groupby(["province", "decile"], observed=True)
                .size()
                .add(
                    moved.groupby(["province", "local"], observed=True)
                    .size()
                    .rename_axis(["province", "decile"]),
                    fill_value=0,
                )
            )
            pairs -= set(changes[changes.between(1, 4)].index)
        for province, decile in sorted(pairs):
            table.setdefault(str(int(province)), []).append(int(decile))
        result[area] = table
    return result


def _records():
    reports = report_inputs.inputs()
    for r in reports:
        i = r["id"]
        r["params"] = [k for k, ids in SPECIAL.items() if i in ids]
        if i not in engine.SUPPORTED:
            continue
        end = engine.SINGLE.get(i, min(1403, r["last"]))
        start = end if i in engine.SINGLE else max(1393, r["first"])
        v = dict(
            id=i,
            years=list(range(start, end + 1)),
            price=1403,
            basis="person" if r["basis"] == "person" else "household",
            provinces=[15] if i in (82, 95) else [],
            areas=[],
            deciles=[1] if i == 95 else [],
            items=["c11211", "c11212"] if r["items"] else [],
            items2=["c11117", "c11118"] if r["items"] == 2 else [],
        )
        if i == 53 and engine.report_micro.PUBLIC:
            r["thresholds"] = [5, 10, 15, 20, 25, 30, 40, 50]
            r["special"] = [
                "آستانهٔ سهم درمان از هزینهٔ خالص را از درصدهای فهرست انتخاب کنید."
            ]
        if i == 95:
            r["eligible"] = comparable_deciles()
        if i == 137:
            v["items"] = ["c11211"]
        r["preset"] = dict(v, **{k: DEFAULT[k] for k in r["params"]})
    return reports


@lru_cache(maxsize=1)
def registry():
    if set(METRIC) != engine.ORIGINAL:
        raise ValueError("Incomplete combined-series registry")
    calculators = {i: _combined_series for i in engine.ORIGINAL}
    for group in (engine.CPI_IDS, *(module.IDS for module in engine.MODULES)):
        if calculators.keys() & set(group):
            raise ValueError("Conflicting report calculators")
        calculators.update(dict.fromkeys(group, _aggregate_series))
    return ReportCatalogue(
        _records(), calculators, decode=_decode, validate=_validate,
        preflight=_preflight, layout=_layout, render=_render_pdf,
    )


def manifest():
    return registry().manifest(engine.manifest())


@lru_cache(maxsize=1)
def catalogue():
    return registry().records()


def encode(v):
    return urlencode(
        {
            k: ",".join(map(str, x)) if isinstance(x, list) else x
            for k, x in sorted(v.items())
            if x != []
        }
    )


def parse(query, cat):
    return registry().parse(query, cat)


def _decode(query):
    pairs = parse_qsl(query, keep_blank_values=True, max_num_fields=20)
    p = dict(pairs)
    i = int(p["id"]) if p.get("id", "").isascii() and p["id"].isdigit() else 0
    if len(pairs) != len(p):
        raise ValueError("ورودی‌ها با فرم این گزارش سازگار نیستند.")
    return i, p


def _validate(p, cat, r):
    i = r["id"]
    keys = {"years", "id", "price", "basis", *FILTERS, *r["params"]}
    if (p.get("edition") in ("2", "4")
            or (i in (32, 35) and p.get("edition") == "3")
            or (i == 104 and p.get("edition") == "5")):
        keys.add("edition")
    for k in ("items", "items2")[: r["items"]]:
        keys.add(k)
        if not p.get(k):
            raise ValueError("در هر سبد دست‌کم یک قلم انتخاب کنید.")
    if p.keys() - keys or not set(r["params"]) <= p.keys():
        raise ValueError("ورودی‌ها با فرم این گزارش سازگار نیستند.")
    p.pop("edition", None)
    basis = p.pop("basis", "household")
    if basis not in ("household", "person") or (
        r["basis"] != "both" and basis != r["preset"]["basis"]
    ):
        raise ValueError("مبنای محاسبه را از فرم گزارش انتخاب کنید.")
    # Reuse the aggregate parser for common survey dimensions and numeric limits.
    q = engine.parse(urlencode(p), cat, allow_current=r["current"], original=True)
    q.update(id=i, basis=basis)
    years = q["years"]
    if (
        not p.get("years")
        or years[0] < r["first"]
        or years[-1] > r["last"]
        or len(years) < r["minYears"]
    ):
        raise ValueError("بازه را به سال‌های دارای داده محدود کنید.")
    if i in (71, 72, 73, 74):
        field = {71: "mom", 72: "yoy", 73: "rate", 74: "index"}[i]
        valid = {
            j["year"]
            for j in engine.CPI["monthly"]
            if j["month"] == q["month"] and j[field] is not None
        }
        if set(years) - valid:
            raise ValueError(
                "برای این ماه، سال آغاز را جلوتر ببرید یا اسفند را انتخاب کنید."
            )
    for key in FILTERS:
        rule = r["geo" if key == "provinces" else key]
        n = len(q[key])
        if (rule in ("none", "all") and n != LIMITS[key]) or (rule == "one" and n != 1):
            raise ValueError("محدوده را از گزینه‌های مجاز همین گزارش انتخاب کنید.")
    if i == 82 and len(q["provinces"]) == 31:
        raise ValueError("برای مقایسه با سایر استان‌ها بخشی از کشور را انتخاب کنید.")
    if r.get("thresholds") and q["threshold"] not in r["thresholds"]:
        raise ValueError("درصد را از فهرست آستانه‌های مجاز انتخاب کنید.")
    if i == 95:
        area = q["areas"][0] if len(q["areas"]) == 1 else "all"
        if q["deciles"][0] not in r["eligible"].get(area, {}).get(
            str(q["provinces"][0]), []
        ):
            raise ValueError(
                "در این محدوده دو تعریف دهک قابل مقایسه نیستند. دهک دیگری انتخاب کنید."
            )
    if i == 84 and len(q["provinces"]) < 2:
        raise ValueError("برای رتبه‌بندی حداقل دو استان را انتخاب کنید.")
    if i == 114 and len(q["items"]) < 2:
        raise ValueError("برای سنجش جبران، دو یا چند قلم انتخاب کنید.")
    if i == 137 and not any(
        row["unit"] == "kg"
        and row["id"] not in q["items"]
        and row["id"][:-1] in {x[:-1] for x in q["items"]}
        for row in cat["items"]
    ):
        raise ValueError("دست‌کم یک قلم هم‌خانواده را خارج از سبد بگذارید.")
    v = dict(id=i, years=years, basis=basis, price=q["price"])
    for key in FILTERS:
        v[key] = q[key] if len(q[key]) < LIMITS[key] else []
    for key in r["params"]:
        v[key] = q[key]
    for key in ("items", "items2")[: r["items"]]:
        v[key] = sorted(q[key])
    return v, q, r


def checked(query, cat, *, suggest=False):
    return registry().checked(query, cat, suggest=suggest)


def _preflight(selection, cat, *, suggest=False):
    v, q, r = selection
    if r["items"] and q["id"] != 136:
        if not CHECK.acquire(timeout=3):
            raise ValueError(
                "سامانه در حال بررسی یک سبد دیگر است. چند ثانیه دیگر دوباره ثبت کنید."
            )
        try:
            try:
                check_baskets(v, q, r)
            except ValueError as exc:
                if not suggest:
                    raise
                # Check the same basket first. Never substitute a different scope silently.
                for keys in [("deciles",), ("provinces",), FILTERS]:
                    if not any(v[k] for k in keys):
                        continue
                    alt = dict(v, **{k: [] for k in keys})
                    try:
                        candidate, filters, _ = parse(encode(alt), cat)
                        check_baskets(candidate, filters, r)
                    except ValueError:
                        continue
                    return dict(problem=str(exc), alternative=encode(candidate))
                return dict(problem=str(exc))
        finally:
            CHECK.release()
    # Keep old files available, but don't deduplicate across print editions.
    return {"ok": True} if suggest else encode(dict(v, edition=5 if v["id"] == 104 else 4))


def check_baskets(v, q, r):
    # Bounded index reads only. Never return counts or an item-by-household record.
    years = q["years"]
    dims = {"year": years}
    for key in FILTERS:
        if v[key]:
            dims[key[:-1]] = v[key]
    where = " AND ".join(
        f"{key} IN ({trends.marks(vals)})" for key, vals in dims.items()
    )
    args = [x for vals in dims.values() for x in vals]
    with closing(trends.connect("items")) as db:
        for key in ("items", "items2")[: r["items"]]:
            codes = [int(k[1:]) for k in v[key]]
            coverage = db.execute(
                f"""SELECT year,code,sum(reporters),sum(measured)
                FROM items WHERE code IN ({trends.marks(codes)}) AND {where}
                GROUP BY code,year""",
                codes + args,
            )
            valid = {year: set() for year in years}
            incomplete = set()
            # A code absent nationally cannot be interpreted as zero spend.
            present = db.execute(
                f"SELECT year, count(*) FROM item_years WHERE code IN ({trends.marks(codes)}) GROUP BY year",
                codes,
            )
            common = {year for year, n in present if n == len(codes)}
            for year, code, count, measured in coverage:
                if count >= 5:
                    valid[year].add(code)
                if r["kg"] and measured < count:
                    incomplete.add(year)
            required = (
                len(codes)
                if q["id"] in (113, 114, 133)
                or (engine.report_micro.PUBLIC and q["id"] in (8, 28, 64, 65))
                else 1
            )
            missing = [
                year
                for year in years
                if year not in common
                or year in incomplete
                or len(valid[year]) < required
            ]
            if missing:
                name = (
                    "سبد دوم"
                    if key == "items2"
                    else "سبد اول"
                    if r["items"] == 2
                    else "سبد"
                )
                raise ValueError(
                    "برای "
                    + name
                    + " در "
                    + (
                        "تمام سال‌های انتخابی"
                        if len(missing) == len(years)
                        else "، ".join(trends.f(y) for y in missing)
                    )
                    + " پوشش کافی نیست. بازه را کوتاه‌تر یا محدودهٔ جغرافیایی و دهک‌ها را گسترده‌تر کنید."
                )


def original(v, cat):
    i = v["id"]
    years = v["years"]
    metric = METRIC[i]
    factors = {y: engine.ANNUAL[v["price"]] / engine.ANNUAL[y] for y in years}

    def series(provinces, split, period):
        args = {k: v[k] for k in ("areas", "deciles", "basis")}
        args.update(
            items=v.get("items", ["income"]),
            years=period,
            provinces=provinces,
            split=split,
        )
        rows = combined.query(encode(args), cat)["series"]
        for row in rows:
            for pt in row["points"]:
                pt["values"] = [
                    x if x is None or j in (2, 3) else x * factors[pt["year"]]
                    for j, x in enumerate(pt["values"])
                ]
        return rows

    selected = series(v["provinces"], "none", years)[0]
    return dict(
        series=selected,
        country=series([], "none", years)[0] if v["provinces"] else selected,
        provs=series(v["provinces"], "province", [years[0], years[-1]]),
        metric=metric,
        basis=v["basis"],
        cpi=engine.ANNUAL,
        unit={0: "تومان", 3: "کیلوگرم", 4: "تومان", 5: "تومان برای هر کیلوگرم"}[metric],
    )


def options(v, cat):
    i = v["id"]
    labels = {x["id"]: x["label"] for x in cat["items"]}
    ps = [x["label"] for x in cat["provinces"] if x["id"] in v["provinces"]]
    region = (
        ("استان " if len(ps) == 1 else "استان‌های ") + "، ".join(ps) if ps else "کل کشور"
    )
    area = trends.AREAS[v["areas"][0]] if v["areas"] else "شهر و روستا"
    dec = (
        "دهک " + "، ".join(map(trends.f, v["deciles"]))
        if v["deciles"]
        else ("سه دهک پایین در مقایسه با کل" if i == 99 else "همهٔ دهک‌ها")
    )
    scope = " • ".join((region, area, dec))
    if i in engine.CPI_IDS or i == 131:
        scope = "کل کشور"
    if i == 141:
        scope += (
            " • گروه «" + list(engine.GROUPS["total"])[v["group"]] + "» • شهر و روستا"
        )
    if "month" in v:
        scope += (
            " • ماه مرجع "
            + "فروردین اردیبهشت خرداد تیر مرداد شهریور مهر آبان آذر دی بهمن اسفند".split()[
                v["month"] - 1
            ]
        )
    spec = catalogue()[i]
    result = dict(v, region=escape(region), scope=escape(scope),
                  title=spec["title"], showBasis=spec["basis"] != "none",
                  showPrice=spec["money"])
    for k in ("", "2"):
        result["basket" + k] = escape(
            "، ".join(labels[x] for x in v.get("items" + k, []))
        )
    return result


def layout(query, cat):
    return registry().layout(query, cat)


def _combined_series(selection, cat):
    with engine.LOCK:
        return original(selection[0], cat)


def _aggregate_series(selection, cat):
    # Keep the domain's aggregate allowlist in front of every non-combined report.
    with engine.LOCK:
        return engine.compute(selection[1])


def _layout(selection, data, cat):
    v, q, r = selection
    old = v["id"] in engine.ORIGINAL
    if not old and not any(x is not None for x in data["rows"][0][2]):
        raise ValueError(
            "شاخص اصلی در این محدوده قابل گزارش نیست. دهک‌ها یا محدودهٔ جغرافیایی را گسترش دهید."
        )
    payload = json.dumps(
        dict(opt=options(v, cat), data=data, original=old), allow_nan=False
    ).encode()
    task = subprocess.run(
        ["node", "--max-old-space-size=96", str(ROOT / "render_job.cjs")],
        input=payload,
        capture_output=True,
        timeout=30,
    )
    if task.returncode == 2:
        reason = task.stderr.decode("utf8", "replace")
        if re.match("[آ-ی]", reason):
            raise ValueError(reason[:450])
    if task.returncode or not task.stdout.startswith(b"<!doctype html>"):
        raise RuntimeError("Report rendering failed")
    return task.stdout


def _print(document):
    endpoint = os.environ.get("HBSIR_PDF_SOCKET")
    if not endpoint:
        # Keep the typesetter and its temporary font cache out of the web process.
        import sys
        return subprocess.run(
            [sys.executable, "-B", str(ROOT / "print_report.py")],
            input=document, capture_output=True, check=True, timeout=100,
        ).stdout
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as conn:
        conn.settimeout(100)
        conn.connect(endpoint)
        conn.sendall(document)
        conn.shutdown(socket.SHUT_WR)
        with conn.makefile("rb") as stream:
            return stream.read(8 * 1024**2 + 1)


def build(query, cat):
    return registry().build(query, cat)


def _render_pdf(document):
    pdf = _print(document)
    # Never publish incomplete files or substitute system fonts.
    if not (
        pdf.startswith(b"%PDF-")
        and pdf.rstrip().endswith(b"%%EOF")
        and len(pdf) <= 8 * 1024**2
        and len(re.findall(rb"/Type\s*/Page\b", pdf)) == document.count(b'<article class="sheet')
    ):
        raise RuntimeError("Invalid report PDF")
    programs = set()
    for desc in re.findall(rb"/Type\s*/FontDescriptor\b(.*?)endobj", pdf, re.S):
        face = re.search(rb"/FontName\s*/(?:[A-Z]{6}\+)?(IRNazanin(?:-Bold)?)\b", desc)
        program = re.search(rb"/FontFile2\s+(\d+)\s+0\s+R", desc)
        if face and program:
            programs.add((face[1], program[1]))
    if len({f for f, _ in programs}) != 2 or len({p for _, p in programs}) < 2:
        raise RuntimeError("Required report fonts missing")
    return pdf
