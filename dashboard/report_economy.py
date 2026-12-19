"""Weighted household reports. This module reads only aggregate, read-only SQLite databases."""

from contextlib import closing
from math import fsum, isfinite
import re

if __package__:
    from . import trends
else:
    import trends


IDS = {
    2,
    3,
    4,
    5,
    *range(11, 24),
    25,
    26,
    27,
    *range(31, 39),
    *range(40, 45),
    *range(46, 50),
    51,
    52,
    54,
    *range(56, 61),
    63,
    *range(111, 115),
    *range(131, 135),
}
MISSING = {
    50: "مبلغ قبض برای سنجش مصرف کافی نیست. قرائت کنتور برق به کیلووات‌ساعت و گاز به مترمکعب، دورهٔ صورت‌حساب و تعداد خانوارهای هر انشعاب لازم است."
}
CUSTOM = {33, 34, 63, 113, 114, 132, 133}
# Only the specified families are scanned. Detail tables are indexed by code first.
FAMILIES = {
    32: None,
    37: (1,),
    38: (1,),
    40: (11,),
    41: (4,),
    42: (4,),
    43: (4,),
    44: (4,),
    46: (4,),
    47: (4,),
    48: (4,),
    49: (4,),
    52: (6,),
    54: (10,),
    56: (7,),
    57: (8,),
    59: (11,),
}
E = [
    "خوراک و نوشیدنی",
    "دخانیات",
    "پوشاک و کفش",
    "مسکن، آب و انرژی",
    "اثاث و لوازم خانه",
    "بهداشت و درمان",
    "حمل‌ونقل",
    "ارتباطات",
    "تفریح و فرهنگ",
    "آموزش",
    "غذا و اقامت",
    "متفرقه",
    "انتقالات",
]
S = [
    "مزد و حقوق",
    "مشاغل آزاد کشاورزی",
    "مشاغل آزاد غیرکشاورزی",
    "یارانهٔ نقدی",
    "سایر درآمدهای غیرشغلی نقدی",
    "درآمد غیرشغلی غیرنقدی",
]
H = [f"h{i:02}" for i in range(1, 14)]
PCT = "درصد"
PP = "واحد درصد"
KG = "کیلوگرم در سال برای هر خانوار"
CURRENT = "تومان جاری در سال برای هر خانوار"


def _ratio(a, b):
    if a is not None and b is not None and b > 0:
        return 100 * (a / b)


def _sum(vals):
    nums = list(vals)
    return fsum(nums) if nums and None not in nums else None


def _diff(end, base):
    return None if base is None or end is None else end - base


def _growth(end, base):
    if end is not None and end >= 0 and base is not None and base > 0:
        return 100 * (end / base - 1)


def _where(q):
    tests, args = [], []
    for field in ("year", "area", "province", "decile"):
        values = q[field + "s"]
        tests.append(f"{field} in ({trends.marks(values)})")
        args.extend(values)
    return " and ".join(tests), args


def _cells(q, by_decile=False):
    where, args = _where(q)
    axis = "year,decile" if by_decile else "year"
    cols = ["sum(n) n", "sum(ni) ni", "sum(w) w", "sum(wi) wi", "sum(w*members) people"]
    cols.extend(f"sum({f}*w) {f}" for f in ["net", "gross", *H])
    cols.extend(f"sum({f}*wi) {f}" for f in ["income", *trends.GROUPS])
    for f in trends.FIELDS:
        summary = f"DARAMAD{trends.MAPPED[f]:02}" if f in trends.MAPPED else "null"
        cols.append(f"sum(case when year=1404 then {summary} else {f} end) {f}")
    with closing(trends.connect("survey")) as db:
        db.execute(
            "attach database ? as inc",
            ((trends.DIR / "earnings.sqlite").as_uri() + "?mode=ro",),
        )
        return {
            ((r[0], r[1]) if by_decile else r[0]): dict(r)
            for r in db.execute(
                f"""select {axis},{",".join(cols)}
            from cells join inc.earnings using(year,area,province,decile)
            where {where} group by {axis}""",
                args,
            )
        }


def _basket(q, labels, key):
    ids = q.get(key, [])
    if not ids or not all(
        isinstance(s, str) and re.fullmatch("c[0-9]{5,6}", s) for s in ids
    ):
        raise ValueError("برای سبد، کد اقلام تفصیلی را انتخاب کنید.")
    codes = [int(x[1:]) for x in ids]
    if len(set(codes)) != len(codes) or any(c not in labels for c in codes):
        raise ValueError("قلم ناشناخته یا تکراری در سبد است.")
    if q["id"] in (63, 133) and any(labels[c]["unit"] != "kg" for c in codes):
        raise ValueError("همهٔ اقلام سبد باید مقدار قابل مقایسه به کیلوگرم داشته باشند.")
    return codes


def _items(q):
    rid = q["id"]
    if rid not in CUSTOM and rid not in FAMILIES:
        return {}, [], [], {}, set()
    where, args = _where(q)
    with closing(trends.connect("items")) as db:
        labels = {
            r["code"]: r
            for r in db.execute("select code,label,unit from catalog order by code")
        }
        a = b = []
        if rid in CUSTOM:
            a = _basket(q, labels, "items")
            if rid == 33:
                b = _basket(q, labels, "items2")
                if set(a) & set(b):
                    raise ValueError("سبد ضروری و انتخابی نباید قلم مشترک داشته باشند.")
            selected = a + b
        else:
            groups = FAMILIES[rid]
            selected = [c for c in labels if not groups or c // 10000 in groups]
        labels = {c: labels[c] for c in selected}
        # A catalog entry can have gaps even between its first and last year.
        # A code's public label can change. In the annual ranking use the
        # survey label for that specific year, not the current catalogue label.
        availability = (
            {
                (y, c): label
                for y, c, label in db.execute("select year,code,label from item_years")
            }
            if rid == 32
            else {tuple(r) for r in db.execute("select year,code from item_years")}
        )
        code_test = f"code in ({trends.marks(selected)}) and " if rid != 32 else ""
        key_args = selected if code_test else []
        data = {}
        for y, c, cost, qty, n, nq in db.execute(
            f"""select year,code,sum(cost),sum(qty),sum(reporters),sum(measured)
                from items where {code_test}{where} group by code,year""",
            [*key_args, *args],
        ):
            data.setdefault(y, {})[c] = (cost, qty, n, nq)
    return labels, a, b, data, availability


class _Year:
    def __init__(self, year, row, factor, items, observed, warnings):
        self.year = year
        self.row = row
        self.factor = factor
        self.items = items
        self.observed = observed
        self.warnings = warnings

    def warn(self, s):
        self.warnings.setdefault(s, set()).add(self.year)

    def valid(self, income=False):
        n = self.row.get("ni" if income else "n", 0)
        if not n:
            self.warn("مشاهدهٔ کافی برای این جمعیت در دسترس نیست.")
        elif n < 5:
            self.warn("برآورد برای نمونهٔ کمتر از پنج خانوار پنهان است.")
        elif n < 30:
            self.warn("نمونه کمتر از سی خانوار دارد. نتیجه را با احتیاط بخوانید.")
        return n >= 5

    def money(self, key):
        inc = key not in {"net", "gross", *H}
        if not self.valid(inc):
            return None
        val = self.row.get(key)
        if val is None:
            self.warn("جزء درآمدی در فایل خلاصه تفکیک نشده است.")
            return None
        w = self.row["wi" if inc else "w"]
        return val / w * self.factor if w > 0 else None

    def inc(self, *keys):
        return _sum(self.money(k) for k in keys)

    def share(self, amount, base="net"):
        amount = self.money(amount) if isinstance(amount, str) else amount
        denom = self.money(base)
        if denom is not None and denom <= 0:
            self.warn("سهم با مخرج صفر یا منفی محاسبه نشد.")
        return _ratio(amount, denom)

    def basket(self, codes, qty=False, strict=False):
        if not self.valid():
            return None
        if self.year == 1404:
            self.warn("خلاصهٔ ۱۴۰۴ ریزاقلام لازم را ندارد.")
            return None
        if strict and any((self.year, c) not in self.observed for c in codes):
            self.warn("برای یک یا چند کد سبد در این سال مشاهدهٔ کشوری وجود ندارد.")
            return None
        rows = [self.items[c] for c in codes if c in self.items]
        if not rows:
            self.warn("در این برش گزارشی از قلم یا سبد ثبت نشده است.")
            return None
        # The same household may report several codes. Never add counts.
        n = max(r[3 if qty else 2] for r in rows)
        if n < 5:
            self.warn(
                "برای نمایش سبد، دست‌کم یک قلم باید پنج خانوار گزارش‌دهندهٔ معتبر داشته باشد."
            )
            return None
        if n < 30:
            self.warn(
                "هیچ قلمی در یکی از سبدهای گزارش به سی خانوار گزارش‌دهنده نرسیده است."
            )
        if qty and any(r[1] is None or r[2] != r[3] for r in rows):
            self.warn("پوشش مقدار کامل نیست و برآورد وزنی نمایش داده نشد.")
            return None
        return (
            fsum(r[1 if qty else 0] for r in rows)
            / self.row["w"]
            * (1 if qty else self.factor)
        )


def _ranking(s, *, groups):
    """Rank unrounded weighted amounts on one population, before any CPI conversion."""
    year = s.year
    result = dict(year=year, total=None, entries=[], ties=[])
    if not s.valid():
        return result
    net = s.row.get("net")
    if not net or not isfinite(net) or net <= 0 or s.row["w"] <= 0:
        s.warn("برای محاسبهٔ سهم، مجموع وزنی هزینهٔ خالص باید مثبت باشد.")
        return result

    if groups:
        if any(s.row.get(k) is None or not isfinite(s.row[k]) for k in H):
            s.warn("برای رتبه‌بندی، مبلغ هر سیزده گروه هزینه لازم است.")
            return result
        candidates = [
            (s.row[k], i, k, "متفرقه و طبقه‌بندی‌نشده" if k == "h12" else E[i])
            for i, k in enumerate(H)
        ]
    else:
        if year == 1404:
            s.warn("خلاصهٔ ۱۴۰۴ فاقد ریزاقلام هزینه است.")
            return result
        candidates = [
            (cost, code, f"c{code}", s.observed[year, code])
            for code, (cost, _, count, _) in s.items.items()
            if count >= 5
            and cost is not None
            and isfinite(cost)
            and (year, code) in s.observed
        ]
        if len(candidates) < 3:
            s.warn("سه قلم قابل نمایش در دسترس نیست.")
            return result
    candidates.sort(key=lambda t: (-t[0], t[1]))
    best = candidates[:3]
    included = [row for row in candidates if row[0] >= best[-1][0]]
    if not groups and any(s.items[c][2] < 30 for _, c, _, _ in included):
        s.warn("حداقل یکی از اقلام رتبه‌بندی کمتر از سی گزارش‌دهنده دارد.")
    for pos, (amount, _, code, label) in enumerate(best, 1):
        result["entries"].append(
            dict(rank=pos, code=code, label=label, share=_ratio(amount, net))
        )
        if pos > 1 and amount == best[pos - 2][0]:
            continue
        ties = [
            f"«{name}» ({key})" for value, _, key, name in included if value == amount
        ]
        if len(ties) > 1:
            result["ties"].append(" و ".join(ties) + " مبلغ یکسان دارند.")
    result["total"] = _ratio(fsum(r[0] for r in best), net)
    return result


def compute(q):
    rid = q["id"]
    if rid not in IDS:
        raise ValueError(MISSING.get(rid, "شناسهٔ گزارش اقتصادی معتبر نیست."))
    years = q["years"]
    start, end = years[0], years[-1]
    price = q["price"]
    labels, a, b, items, observed = _items(q)
    cells = _cells(q)
    warnings = {}
    force_fixed = rid in (14, 26, 59, 111, 112, 114) and not price
    if force_fixed:
        price = end
    factors = (
        {y: q["cpi"][price] / q["cpi"][y] / 10 for y in years}
        if force_fixed
        else q["factors"]
    )
    spans = [
        _Year(y, cells.get(y, {}), factors[y], items.get(y, {}), observed, warnings)
        for y in years
    ]
    first = spans[0]
    fa = trends.f
    money = f"تومان ثابت {fa(price)} در سال برای هر خانوار" if price else CURRENT
    rows = []
    facts = []
    rankings = []

    def add(label, unit, calc, *, only_end=False):
        endpoints = rid in (2, 3, 111, 112, 113, 114, 133)
        values = [
            None
            if (only_end and (s.year != end or start == end))
            or (endpoints and s.year not in (start, end))
            else calc(s)
            for s in spans
        ]
        rows.append([label, unit, values])
        return values

    def cash(label, k):
        return add(label, money, k if callable(k) else lambda s: s.money(k))

    def share(label, k, den="net"):
        return add(label, PCT, lambda s: s.share(k(s) if callable(k) else k, den))

    def detail(label, codes, amount_first=False, show_share=True):
        codes = list(codes)

        def value(s):
            return s.basket(codes)

        if show_share and not amount_first:
            share("سهم " + label, value)
        cash("هزینهٔ " + label, value)
        if show_share and amount_first:
            share("سهم " + label, value)

    def prefix(prefix, div=1000):
        return [k for k in labels if k // div == prefix]

    def change(label, key):
        add(
            label, money, lambda s: _diff(s.money(key), first.money(key)), only_end=True
        )

    def item_name(code):
        return labels[code]["label"] + " (" + fa(f"{code:06}") + ")"

    sources = list(trends.GROUPS)
    if rid == 2:
        note = "تغییر مبلغ سال پایانی نسبت به سال آغاز برای درآمد و هزینه جداگانه محاسبه شده است."
        change("تغییر هزینهٔ خالص", "net")
        change("تغییر درآمد", "income")
        cash("هزینهٔ خالص", "net")
        cash("درآمد", "income")
    elif rid == 3:
        note = "فاصله برابر رشد درآمد منهای رشد هزینهٔ خالص نسبت به سال آغاز است. پایه باید مثبت و رقم پایان نامنفی باشد."

        def growth(s, k):
            return _growth(s.money(k), first.money(k))

        add(
            "فاصلهٔ نرخ رشد درآمد و هزینه",
            PP,
            lambda s: _diff(growth(s, "income"), growth(s, "net")),
            only_end=True,
        )
        for label, k in (("درآمد", "income"), ("هزینهٔ خالص", "net")):
            add("رشد " + label, PCT, lambda s: growth(s, k), only_end=True)
    elif rid == 4:
        note = "فروش دست‌دوم از هزینهٔ ناخالص کسر می‌شود. اختلاف دو مبلغ در جمعیت یکسان سنجیده شده است."
        cash(
            "مبلغ کسرشده بابت فروش دست‌دوم",
            lambda s: _diff(s.money("gross"), s.money("net")),
        )
        cash("هزینهٔ ناخالص", "gross")
        cash("هزینهٔ خالص", "net")
    elif rid == 5:
        note = "مخرج سرانه مجموع وزنی اعضا و مخرج میانگین خانوار مجموع وزن خانوارهاست."
        add(
            "هزینهٔ خالص سرانه",
            money.replace("خانوار", "نفر"),
            lambda s: s.row["net"] * s.factor / s.row["people"]
            if s.valid() and s.row["people"] > 0
            else None,
        )
        cash("هزینهٔ خالص خانوار", "net")
        add(
            "اندازهٔ متوسط خانوار",
            "نفر در هر خانوار",
            lambda s: s.row["people"] / s.row["w"] if s.valid() else None,
        )
    elif rid == 11:
        note = "مزد خالص نقدی و غیرنقدی هر سه بخش شغلی در صورت سهم آمده است."
        share("سهم مزد و حقوق از درآمد", "s01", "income")
        cash("مزد و حقوق", "s01")
    elif rid == 12:
        note = "سهم هر بخش از درآمد کل شامل مزد نقدی خالص و دریافتی غیرنقدی است. بخش دولتی نخستین معیار است."
        for label, sector in (
            ("دولتی", "Public"),
            ("خصوصی", "Private"),
            ("تعاونی", "Cooperative"),
        ):

            def wage(s):
                return s.inc("Cash_" + sector, "NonCash_" + sector)

            share("سهم مزد " + label, wage, "income")
            cash("مزد " + label, wage)
    elif rid == 13:
        note = "درآمد شغلی شامل مزد خالص و عایدی مشاغل آزاد است. با مخرج نامثبت سهم تعریف نمی‌شود."

        def kind(s):
            return s.inc(*(k for k in trends.FIELDS[:10] if k.startswith("NonCash_")))

        def labor(s):
            return s.inc("s01", "s02", "s03")

        add("سهم غیرنقدی از درآمد شغلی", PCT, lambda s: _ratio(kind(s), labor(s)))
        cash("دریافتی غیرنقدی شغلی", kind)
        cash("کل درآمد شغلی", labor)
    elif rid in (14, 15):
        note = "درآمد مشاغل آزاد شامل بخش نقدی و غیرنقدی است. میانگین شامل خانوارهای فاقد فعالیت در آن بخش هم هست."
        if rid == 15:
            cash(
                "درآمد غیرکشاورزی منهای کشاورزی",
                lambda s: _diff(s.money("s03"), s.money("s02")),
            )
            cash("مشاغل آزاد غیرکشاورزی", "s03")
        cash("مشاغل آزاد کشاورزی", "s02")
    elif rid in (16, 17, 18, 19, 20):
        note = "اجزای تفصیلی تا ۱۴۰۳ قابل تفکیک‌اند. در ۱۴۰۴ فقط جمع گروه‌های غیرشغلی گزارش شده است."
        keys = {
            16: ["Cash_Retirement"],
            17: ["Cash_Interest", "Cash_Rent"],
            18: ["Cash_Transfer"],
            19: ["Cash_Aid", "NonCash_Donation"],
            20: ["NonCash_HomeProduction", "Cash_Home_Production"],
        }[rid]
        for k in keys:
            label = trends.LABELS[k]
            if rid in (17, 18):
                share("سهم " + label, k, "income")
            cash(label, k)
    elif rid in (21, 22, 23):
        note = "شش منبع درآمد بدون هم‌پوشانی هستند. یارانه فقط یک بار در گروهی مستقل محاسبه شده است."

        def shares(s):
            return [s.share(k, "income") for k in sources]

        if rid == 22:

            def lead(s):
                vals = shares(s)
                if None in vals:
                    return None
                best = max(vals)
                facts.append(
                    f"{fa(s.year)}، "
                    + " و ".join(n for n, v in zip(S, vals) if v == best)
                )
                return best

            add("سهم بزرگ‌ترین منبع درآمد", PCT, lead)
        if rid == 23:
            note += " برای شاخص تمرکز، مربع سهم اعشاری هر منبع از جمع منابع مثبت را جمع می‌کنیم. منابع نامثبت از شاخص کنار می‌روند."

            def concentration(s):
                vals = [s.money(k) for k in sources]
                if None in vals:
                    return None
                pos = [x for x in vals if x > 0]
                if pos:
                    total = fsum(pos)
                    return fsum((x / total) ** 2 for x in pos)

            add("تمرکز منابع مثبت درآمد", "شاخص از یک‌ششم تا یک", concentration)
            for name, key in zip(S, sources):
                cash(name, key)
        else:
            for name, key in zip(S, sources):
                share("سهم " + name, key, "income")
    elif rid == 25:
        note = "فقط دو نوع اجارهٔ برآوردی از درآمد کسر می‌شوند. سایر دریافتی‌های غیرنقدی باقی می‌مانند."

        def imputed(s):
            return s.inc(
                "NonCash_ImputedRent_Mortgage", "NonCash_ImputedRent_Ownership"
            )

        cash(
            "درآمد بدون اجارهٔ احتسابی رهن و مالک‌نشین",
            lambda s: _diff(s.money("income"), imputed(s)),
        )
        cash("درآمد پیش از کسر", "income")
        cash("اجارهٔ احتسابی رهن و مالک‌نشین", imputed)
    elif rid in (26, 27):
        note = "کلیهٔ خانوارهای دارای درآمد ثبت‌شده، حتی بدون دریافت یارانه، در میانگین حضور دارند."
        if rid == 26:
            cash("ارزش واقعی یارانه", "s04")
            add(
                "یارانهٔ جاری",
                CURRENT,
                lambda s: s.row["s04"] / s.row["wi"] / 10
                if s.valid(True) and s.row["wi"] > 0
                else None,
            )
        else:
            share("سهم یارانه از درآمد", "s04", "income")
            cash("یارانه", "s04")
            cash("درآمد با احتساب یارانه", "income")
    elif rid in (32, 35):
        note = (
            "رتبه‌بندی هر سال بر اساس مبلغ خالص وزنی و پیش از گرد کردن است. "
            "مخرج هر سهم، کل هزینهٔ خالص همان جمعیت است. در صورت تساوی، کد کوچک‌تر زودتر می‌آید و جمع فقط سه جایگاه اول را در بر می‌گیرد. "
        )
        if rid == 32:
            note += "فقط اقلامی با دست‌کم پنج خانوار گزارش‌دهنده وارد رتبه‌بندی می‌شوند."
        else:
            note += "از سیزده گروه هزینه، مسکن، آب و انرژی در یک گروه اصلی قرار دارند."
        rankings = [_ranking(s, groups=rid == 35) for s in spans]
        total_label = (
            "سهم سه قلم نخست" if rid == 32 else "سهم سه گروه بزرگ از هزینهٔ خالص"
        )
        rows.append([total_label, PCT, [r["total"] for r in rankings]])
        for r in rankings:
            if r["entries"]:
                names = [
                    e["label"]
                    + (" (" + fa(e["code"][1:].zfill(6)) + ")" if rid == 32 else "")
                    for e in r["entries"]
                ]
                facts.append(f"{fa(r['year'])}، " + "، ".join(names))
        if rid == 32:
            for i in range(3):
                rows.append(
                    [
                        "سهم رتبهٔ " + fa(i + 1),
                        PCT,
                        [
                            r["entries"][i]["share"] if r["entries"] else None
                            for r in rankings
                        ],
                    ]
                )
    elif rid in (31, 36, 51, 54, 58, 60):
        note = "سهم هر گروه از کل هزینهٔ خالص محاسبه می‌شود. گروه مسکن و خدمات در جمع سیزده گروه فقط یک بار می‌آید."
        indices = {
            31: range(13),
            36: [0],
            51: [5],
            54: [9],
            58: [2, 4],
            60: [1, 12, 11],
        }[rid]
        for i in indices:
            if rid != 60:
                share("سهم " + E[i], H[i])
            cash(E[i], H[i])
        if rid == 54:
            note = "هزینهٔ آموزش از گروه اصلی و سهم اجزای قابل تفکیک از کل هزینهٔ خالص است. تفکیک مقاطع فقط با ریزاقلام ممکن است."
            for p, name in ((101, "ابتدایی"), (102, "متوسطه"), (104, "آموزش عالی")):
                if prefix(p):
                    share("سهم " + name, lambda s: s.basket(prefix(p)))
    elif rid in (33, 34, 132):

        def selected(s):
            return s.basket(a, strict=True)

        if rid == 33:
            note = "تعریف ضروری و انتخابی مربوط به دو سبد مستقل شماست. اقلام دیگر در مخرج سهم باقی می‌مانند."
            share("سهم سبد ضروری", selected)
            share("سهم سبد انتخابی", lambda s: s.basket(b, strict=True))
        elif rid == 34:
            note = "مانده، هزینهٔ خالص کل منهای مخارج سبد ضروری شماست و با ماندهٔ درآمد تفاوت دارد."
            cash(
                "مخارج بیرون از سبد ضروری", lambda s: _diff(s.money("net"), selected(s))
            )
            cash("کل هزینهٔ خالص", "net")
            cash("سبد ضروری", selected)
        else:
            shock = q["shock"]
            if not isfinite(shock) or shock < -100:
                raise ValueError("درصد تغییر قیمت نمی‌تواند کمتر از منفی صد باشد.")
            note = f"با فرض تغییر {fa(shock)} درصدی ارزش واحد و مقدار ثابت، کل ارزش سبد از همهٔ روش‌های تأمین مشمول است. اثر نقدی خرید به تفکیک روش تأمین نیاز دارد."
            cash(
                "تغییر مستقیم ارزش سبد",
                lambda s: val * shock / 100
                if (val := selected(s)) is not None
                else None,
            )
            cash("ارزش سبد پیش از تغییر", selected)
    elif rid == 37:
        note = "وزن تأمین از همهٔ روش‌ها شامل مقادیر برآوردی است. گوشت فقط گوسفند، بز، گاو و گوساله و مرغ فقط ماشینی و غیرماشینی است. دام زنده و احشا در سبد نیستند."
        for name, codes in [
            ("گوشت قرمز منتخب", [11211, 11212]),
            ("مرغ", [11231, 11232]),
            ("ماهی", [11311, 11312, 11313, 11314, 11315, 11316, 11321]),
            ("تخم‌مرغ", [11441, 11442]),
            ("حبوبات", range(11761, 11770)),
        ]:
            add(name, KG, lambda s: s.basket(codes, qty=True, strict=True))
    elif rid in (38, 63):
        if rid == 38:
            note = "مخرج هر نوع برنج، مجموع هشت کد برنج و مخرج هر نوع نان، مجموع نان‌های سنتی، ماشینی و سایر نان‌هاست. کلوچه و اجرت پخت حذف شدند."
            families = [
                list(range(11111, 11119)),
                [11141, 11142, 11143, 11144, 11151, 11152, 11153],
            ]
        else:
            note = "سهم هر قلم از کل کیلوگرم تأمین سبد منتخب محاسبه می‌شود. وزن تأمین می‌تواند شامل برآورد از مبلغ و قیمت باشد."
            families = [a]
        for codes in families:

            def weight_share(s):
                x = s.basket([c], qty=True, strict=True)
                total = s.basket(codes, qty=True, strict=True)
                return _ratio(x, total)

            for c in codes:
                add("سهم مقداری " + item_name(c), PCT, weight_share)
    elif rid == 40:
        note = "غذای بیرون از خانه از کدهای غذا و پذیرایی، بدون اقامت، محاسبه می‌شود. مخرج هزینهٔ خوراک خانگی است."

        def food(s):
            return s.basket(prefix(111))

        add(
            "نسبت غذای بیرون به خوراک خانگی",
            PCT,
            lambda s: _ratio(food(s), s.money("h01")),
        )
        cash("غذای بیرون از خانه", food)
        cash("خوراک و نوشیدنی خانگی", "h01")
    elif rid in (41, 42, 43, 44):
        rent, imputed, repair = prefix(41), prefix(42), prefix(43)
        note = "در طبقه‌بندی مسکن، ۰۴۱ اجارهٔ پرداختی، ۰۴۲ ارزش اجاری احتسابی و ۰۴۳ نگهداری و تعمیر است. میانگین همهٔ خانوارهای انتخابی را در بر می‌گیرد."
        if rid == 41:
            detail("مسکن بدون آب، خدمات و انرژی", rent + imputed + repair)
        elif rid == 42:
            detail("اجارهٔ پرداختی", rent, True)
        elif rid == 43:
            add(
                "سهم اجارهٔ احتسابی از کل ارزش اجاری",
                PCT,
                lambda s: _ratio(s.basket(imputed), s.basket(imputed + rent)),
            )
            cash("اجارهٔ احتسابی", lambda s: s.basket(imputed))
            cash("اجارهٔ پرداختی", lambda s: s.basket(rent))
        else:
            detail("تعمیر و نگهداری", repair, True)
    elif rid in (46, 47, 48, 49):
        note = "انرژی شامل برق، گاز و سوخت منزل است. آب و خدمات ساختمان در گروه ۰۴۴ و جریمه و وصل مجدد برق و گاز در دو ردیف جدا ثبت شده‌اند."
        if rid == 46:
            detail("انرژی خانگی", trends.ENERGY)
        elif rid == 47:
            for name, codes in (
                ("برق", [45111]),
                ("گاز لوله‌کشی و مایع", [45211, 45212]),
                ("سوخت مایع و جامد", prefix(453, 100) + prefix(454, 100)),
            ):
                add(
                    "سهم " + name + " از انرژی خانگی",
                    PCT,
                    lambda s: _ratio(s.basket(codes), s.basket(trends.ENERGY)),
                )
                cash(name, lambda s: s.basket(codes))
        elif rid == 48:
            detail("آب و خدمات ساختمان", prefix(44))
        else:
            detail("جریمه و وصل مجدد برق و گاز", [45113, 45213], True, False)
    elif rid == 52:
        note = "گروه دارو شامل فرآورده‌های دارویی کد ۰۶۱۱ است. خدمات سرپایی و بستری از ردیف‌های ثبت‌شدهٔ ۰۶۲ و ۰۶۳ گرفته شده‌اند."
        for name, codes in (
            ("دارو و فرآورده‌های دارویی", prefix(611, 100)),
            ("خدمات سرپایی", prefix(62)),
            ("خدمات بستری", prefix(63)),
        ):
            detail(name, codes, True, False)
    elif rid == 56:
        note = "خرید وسیله پس از کسر فروش است. سوخت بدون روان‌کار و کرایه فقط خدمات حمل مسافر را پوشش می‌دهد. جمع چهار جزء کل حمل‌ونقل نیست."
        for name, codes in [
            ("خرید وسیلهٔ نقلیه", [c for c in prefix(71) if c != 71314]),
            ("سوخت وسیلهٔ نقلیه", [72211, 72212, 72213]),
            ("قطعات و نگهداری", prefix(721, 100) + prefix(723, 100) + [71314, 72214]),
            (
                "کرایهٔ مسافر",
                [
                    c
                    for c in prefix(73)
                    if c not in (73112, 73219, 73223, 73312, 73511, 73611)
                ],
            ),
        ]:
            detail(name, codes)
    elif rid == 57:
        note = "خدمات مخابرات با کد ۰۸۳ و خرید تجهیزات شامل دستگاه تلفن، مودم و تلفن همراه است. پست، تعمیر و نصب نرم‌افزار در این دو ردیف نیستند."
        detail("خدمات مخابرات", prefix(83), True, False)
        detail("خرید تجهیزات ارتباطی", [82111, 82112, 82113], True, False)
    elif rid == 59:
        note = "گروه تفریح و فرهنگ جدا از ردیف‌های اقامت گزارش می‌شود. خدمات غذایی در رقم اقامت منظور نشده‌اند."
        cash("تفریح و فرهنگ", "h09")
        detail("اقامت", prefix(112), True, False)
    elif rid in (111, 112):
        if rid == 111:
            note = "سهم تومانی هر گروه برابر مبلغ سال پایانی منهای سال آغاز، به قیمت یکسان است. مجموع تغییر سیزده گروه با تغییر کل هزینه سنجیده می‌شود."
            for label, k in zip(E, H):
                change("تغییر " + label, k)
            change("تغییر کل هزینهٔ خالص", "net")
        else:
            note = "تغییر مبلغ هر منبع بر درآمد مثبت سال آغاز تقسیم می‌شود. زیان در محاسبه باقی می‌ماند."
            for name, k in zip(S, sources):
                add(
                    "مشارکت " + name + " در رشد درآمد",
                    PP,
                    lambda s: _ratio(
                        _diff(s.money(k), first.money(k)), first.money("income")
                    ),
                    only_end=True,
                )
            add(
                "رشد کل درآمد",
                PCT,
                lambda s: _growth(s.money("income"), first.money("income")),
                only_end=True,
            )
    elif rid == 113:
        note = "سهم هر قلم از کل هزینهٔ خالص محاسبه شده است. اختلاف سهم پایان و آغاز به واحد درصد است."
        for c in a:

            def part(s):
                return s.share(s.basket([c], strict=True))

            add(
                "تغییر سهم " + item_name(c),
                PP,
                lambda s: _diff(part(s), part(first)),
                only_end=True,
            )
            add("سهم " + item_name(c), PCT, part)
    elif rid == 114:
        note = "مجموع قدر مطلق افت‌های سبد بر مجموع افزایش‌ها تقسیم شده است. اگر افزایشی رخ نداده باشد نسبت تعریف نمی‌شود."

        def moves(s):
            changes = [
                _diff(s.basket([c], strict=True), first.basket([c], strict=True))
                for c in a
            ]
            if None in changes:
                return None, None
            return fsum(x for x in changes if x > 0), -fsum(
                x for x in changes if x < 0
            ) or 0

        add("نسبت جبران", PCT, lambda s: _ratio(*reversed(moves(s))), only_end=True)
        for i, k in enumerate(("مجموع افزایش‌ها", "اندازهٔ مجموع کاهش‌ها")):
            add(k, money, lambda s: moves(s)[i], only_end=True)
    elif rid == 131:
        note = f"پرداخت فرضی سال {fa(start)} با نسبت میانگین شاخص قیمت کل کشور در سال مقصد به سال آغاز تعدیل می‌شود. ارقام به قیمت جاری هر سال‌اند."
        add(
            "یارانهٔ هم‌ارز سال آغاز",
            "تومان جاری در هر نوبت برای هر خانوار",
            lambda s: q["payment"] * q["cpi"][s.year] / q["cpi"][start],
        )
    elif rid == 133:
        note = f"مقدار هر قلم در سال {fa(start)} در ارزش ضمنی هر کیلو در سال مقصد ضرب می‌شود. پوشش کامل مبلغ و مقدار برای هر قلم لازم است."

        def rebuy(s):
            values = []
            for c in a:
                qty0 = first.basket([c], qty=True, strict=True)
                qty = s.basket([c], qty=True, strict=True)
                amount = s.basket([c], strict=True)
                if None in (qty0, qty, amount) or qty <= 0 or amount <= 0:
                    return None
                values.append(qty0 * amount / qty)
            return fsum(values)

        add("هزینهٔ حفظ مقدار سبد پایه", money, rebuy, only_end=True)
        cash("ارزش سبد تأمین‌شده", lambda s: s.basket(a, strict=True))
    elif rid == 134:
        note = f"هر خانوار در دامنهٔ منتخب مشمول فرض شده است. مبلغ هر نوبت {fa(q['payment'])} تومان و تعداد پرداخت در سال {fa(q['rounds'])} است. هزینهٔ اجرا لحاظ نشده است."
        add(
            "بودجهٔ پرداخت",
            "تومان در سال برای کل گروه",
            lambda s: s.row["w"] * q["payment"] * q["rounds"] if s.valid() else None,
        )
        add(
            "تعداد برآوردی خانوار مشمول",
            "خانوار",
            lambda s: s.row["w"] if s.valid() else None,
        )

    if rid in (27, 54):
        by_decile = _cells(q, by_decile=True)
        name, component, total = (
            ("سهم یارانه از درآمد", "s04", "income")
            if rid == 27
            else ("سهم آموزش از هزینهٔ خالص", "h10", "net")
        )
        for d in q["deciles"]:
            group_warnings = {}
            dname = "دهک " + fa(d)
            add(
                name + " در " + dname,
                PCT,
                lambda s: _Year(
                    s.year,
                    by_decile.get((s.year, d), {}),
                    s.factor,
                    {},
                    set(),
                    group_warnings,
                ).share(component, total),
            )
            for warning, ys in group_warnings.items():
                warnings.setdefault(dname + "، " + warning, set()).update(ys)
        note += " دهک هزینهٔ خالص در هر سال برای کل کشور و جداگانه برای شهر و روستا تعیین شده است. سهم کل از جمع‌های وزنی به دست می‌آید."
    if rid in {2, 3, *range(11, 24), 25, 26, 27, 112}:
        note += " درآمد با وزن خانوارهای دارای رکورد درآمد و با حفظ مبالغ منفی محاسبه می‌شود."
    if rid in (31, 35, 36, 51, 54, 58, 60, 111) and 1404 in years:
        note += " عنوان گروه‌های هزینهٔ ۱۴۰۴ از طبقه‌بندی سال‌های تفصیلی گرفته شده است."
    if rid in (37, 38, 63, 133):
        note += " مقدار تأمین با میزان خورده‌شده متفاوت است."
    if force_fixed:
        note += f" مبنای قیمت ثابت، سال {fa(end)} است."
    if rid in {2, 3, 111, 112, 113, 114, 133}:
        note += " محاسبهٔ تغییر به دو سال متفاوت نیاز دارد."
    descriptions = [
        "، ".join(fa(y) for y in sorted(ys)) + "، " + w for w, ys in warnings.items()
    ]
    return {
        "rows": rows,
        "note": note,
        "warnings": descriptions,
        "insight": " • ".join(facts),
        **({"rankings": rankings} if rankings else {}),
    }
