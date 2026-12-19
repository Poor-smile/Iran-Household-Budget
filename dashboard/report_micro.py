"""Local-only weighted reports. No record identifiers or record counts leave this module."""

from contextlib import closing
from functools import lru_cache
import os
import re
import sqlite3
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1] / "Data/dashboard"
DIR = Path(os.environ.get("HBSIR_PRIVATE_MICRO", ROOT / "report_micro"))
PUBLIC = os.getenv("HBSIR_PUBLIC") == "1"
MISSING = {
    135: "خط فقر معتبر با سال قیمت، منطقه، مقیاس خانوار و معیار رفاه همسان در داده‌های محلی موجود نیست."
}
DETAIL = {8, 28, 39, 55, 64, 65, 121, 122, 123, 124, 125, 129}
HOME = {45, 126, 127, 128, 130}
CASH = "تومان"
PCT = "درصد"
POINTS = "واحد درصد"
KG = "کیلوگرم"
PER = "تومان برای هر نفر"
HR = "ساعت در هفته"
ROOMS = "اتاق"

# Specify labels independently of availability. A year outside coverage gets
# nulls in the same columns, even when no year in a request is supported.
SPECS = {
    6: (
        "درآمد و هزینهٔ خالص را فقط در خانوارهایی مقایسه می‌کنیم که هر دو رقم را دارند. مانده با پس‌انداز نقدی تفاوت دارد.",
        [("درآمد منهای هزینهٔ خالص", CASH), ("درآمد", CASH), ("هزینهٔ خالص", CASH)],
    ),
    7: (
        "مجموع وزنی درآمد را به ازای هر صد تومان هزینهٔ خالص در خانوارهای دارای هر دو رکورد می‌سنجیم. مجموع هزینه باید مثبت باشد.",
        [("درآمد به ازای صد تومان هزینه", CASH)],
    ),
    8: (
        "سبد ضروری همان کدهای انتخابی است. درآمد و مخارج سبد در جمعیت مشترک سنجیده می‌شوند و خانوارهای بدون خرید هم در مخرج هستند.",
        [("مانده پس از هزینهٔ سبد", CASH), ("درآمد", CASH), ("هزینهٔ سبد", CASH)],
    ),
    9: (
        "در خانوارهای دارای هر دو رکورد، کسری یعنی هزینهٔ خالص سالانه بیشتر از درآمد ثبت‌شده باشد.",
        [("خانوارهای دارای کسری", PCT)],
    ),
    10: (
        "میانگین فاصلهٔ هزینهٔ خالص از درآمد را فقط در خانوارهای دارای کسری مثبت می‌سنجیم.",
        [("میانگین کسری", CASH)],
    ),
    24: (
        "از شش گروه اصلی درآمد، هر گروه با مجموع مثبت یک منبع محسوب می‌شود. یارانه را فقط یک بار می‌شماریم.",
        [("خانوارهای دارای دست‌کم دو منبع مثبت", PCT)],
    ),
    28: (
        "مجموع وزنی یارانه را بر مجموع مثبت هزینهٔ سبد در خانوارهای دارای اطلاعات درآمد تقسیم می‌کنیم. نسبت می‌تواند بیش از صد درصد باشد.",
        [
            ("پوشش هزینهٔ سبد با یارانه", PCT),
            ("میانگین یارانه", CASH),
            ("میانگین هزینهٔ سبد", CASH),
        ],
    ),
    29: (
        "دریافت یعنی ثبت یارانهٔ مثبت در سال. مخرج، وزن همهٔ خانوارهای دارای اطلاعات درآمد است.",
        [("خانوارهای دارای یارانهٔ مثبت", PCT)],
    ),
    30: (
        "برای محاسبهٔ میانگین یارانهٔ سالانه فقط خانوارهای دارای یارانهٔ مثبت را در نظر می‌گیریم.",
        [("یارانهٔ هر خانوار دریافت‌کننده", CASH)],
    ),
    39: (
        "ثبت مبلغ مثبت از هر روش تأمین در هر یک از نه گروه ۰۱۱۱ تا ۰۱۱۹ یک بار شمرده می‌شود. نوشیدنی‌ها خارج از این تعریف‌اند.",
        [("میانگین تنوع خوراکی", "گروه از ۹ گروه")],
    ),
    45: (
        "اجارهٔ پرداختی، اجارهٔ احتسابی و نگهداری را بر کل هزینهٔ خالص هر گروه تقسیم می‌کنیم. رهن در گروه مستأجران است و مسکن رایگان کنار گذاشته می‌شود.",
        [
            ("سهم مستأجران منهای مالکان", POINTS),
            ("سهم مسکن مستأجران", PCT),
            ("سهم مسکن مالکان", PCT),
        ],
    ),
    53: (
        "فقط خانوارهای با هزینهٔ خالص مثبت بررسی می‌شوند. تعداد برآوردی برابر مجموع وزن خانوارهایی است که سهم درمان آن‌ها از آستانه بیشتر است.",
        [("تعداد برآوردی خانوارهای بالای آستانه", "خانوار"), ("سهم این خانوارها", PCT)],
    ),
    55: (
        "خانوار باید دست‌کم یک فرزند سرپرست در سن ۶ تا ۱۷ سال داشته باشد. کل هزینهٔ آموزش خانوار، شامل موارد صفر، در میانگین می‌آید.",
        [("هزینهٔ آموزش خانوار دارای فرزند در سن تحصیل", CASH)],
    ),
    64: (
        "سهم هر روش از مجموع وزنی مقدار معتبر سبد محاسبه می‌شود. تولید خانگی جداست و هدیه و دریافت در برابر کار در سایر روش‌ها می‌آیند.",
        [("خرید", PCT), ("تولید خانگی", PCT), ("سایر روش‌ها", PCT)],
    ),
    65: (
        "مخرج، مجموع وزن خانوارهایی است که مقدار معتبر و مثبت سبد را گزارش کرده‌اند. همهٔ روش‌های تأمین در صورت کسر می‌آیند.",
        [("مقدار سالانه در خانوارهای دارای تأمین مثبت", KG)],
    ),
    95: (
        "برای یک استان و شمارهٔ دهک یکسان، میانگین هزینهٔ خالص را با دهک‌های کشوری و استانی فایل خلاصه مقایسه می‌کنیم. شهر و روستا مرز جدا دارند.",
        [
            ("میانگین با دهک کشوری", "تومان در سال برای هر خانوار"),
            ("میانگین با دهک استانی", "تومان در سال برای هر خانوار"),
            ("استانی منهای کشوری", "تومان در سال برای هر خانوار"),
        ],
    ),
    96: (
        "میانهٔ هزینهٔ خالص خانوار نخستین مبلغی است که وزن تجمعی خانوارها به نصف کل وزن می‌رسد. مقادیر منفی حفظ شده‌اند.",
        [("میانهٔ هزینهٔ خالص", CASH), ("میانگین هزینهٔ خالص", CASH)],
    ),
    97: (
        "چارک‌ها و صدک‌ها را با وزن تجمعی خانوارها در توزیع هزینهٔ خالص می‌سنجیم. فاصلهٔ چارک‌ها برابر چارک سوم منهای اول است.",
        [
            ("فاصلهٔ بین چارک‌ها", CASH),
            ("چارک اول", CASH),
            ("چارک سوم", CASH),
            ("صدک دهم", CASH),
            ("صدک نودم", CASH),
        ],
    ),
    98: (
        "ضریب جینی هزینهٔ خالص را از منحنی لورنز وزنی می‌سنجیم. هزینه‌های منفی از این محاسبه کنار می‌روند، صفرها می‌مانند و جمع باید مثبت باشد.",
        [
            ("ضریب جینی هزینهٔ خالص", "ضریب"),
            ("سهم تجمعی ۲۰ درصد کم‌هزینه‌تر", PCT),
            ("سهم تجمعی ۴۰ درصد کم‌هزینه‌تر", PCT),
            ("سهم تجمعی ۶۰ درصد کم‌هزینه‌تر", PCT),
            ("سهم تجمعی ۸۰ درصد کم‌هزینه‌تر", PCT),
        ],
    ),
    99: (
        "سهم دهک‌های انتخابی از مجموع هزینهٔ خالص و وزن خانوارها را نسبت به همهٔ دهک‌های همان محدوده و نوع سکونت می‌سنجیم.",
        [("سهم از مجموع هزینهٔ خالص", PCT), ("سهم از خانوارها", PCT)],
    ),
    100: (
        "مخرج، وزن خانوارهای دارای اطلاعات درآمد است. درآمد ثبت‌نشده در ردهٔ صفر قرار نمی‌گیرد.",
        [("درآمد صفر یا منفی", PCT), ("درآمد صفر", PCT), ("درآمد منفی", PCT)],
    ),
    121: (
        "هزینهٔ سرانه برابر مجموع وزنی هزینهٔ خالص تقسیم بر مجموع وزنی اعضای هر گروه است. گروه‌های سن و اندازه ممکن است هم‌پوشانی داشته باشند.",
        [
            (name, PER)
            for name in (
                "دارای عضو زیر ۱۸ سال",
                "بدون عضو زیر ۱۸ سال",
                "دارای عضو ۶۵ ساله یا بیشتر",
                "یک یا دو نفره",
                "سه یا چهار نفره",
                "پنج نفره و بزرگ‌تر",
            )
        ],
    ),
    122: (
        "میانگین هزینهٔ خالص خانوار بر حسب جنس، سن و سواد سرپرست به‌صورت جداگانه محاسبه می‌شود. پاسخ نامعلوم در ردهٔ متناظر نمی‌آید.",
        [
            (name, CASH)
            for name in (
                "سرپرست زن",
                "سرپرست مرد",
                "سرپرست زیر ۳۵ سال",
                "سرپرست ۳۵ تا ۶۴ ساله",
                "سرپرست ۶۵ ساله یا بیشتر",
                "سرپرست باسواد",
                "سرپرست بی‌سواد",
            )
        ],
    ),
    123: (
        "وضعیت فعالیت سرپرست مبنای گروه‌بندی است. درآمد کل و هزینهٔ خالص خانوارهای دارای رکورد مشترک را برای هر وضعیت جداگانه می‌سنجیم.",
        [
            (label + " با سرپرست " + name, CASH)
            for name in ("شاغل", "بیکار", "دارای درآمد بدون کار", "خانه‌دار")
            for label in ("درآمد خانوار", "هزینهٔ خانوار")
        ],
    ),
    124: (
        "هر عضو شاغل یک بار شمرده می‌شود. درآمد کل وزنی را بر مجموع وزنی اعضای خانوارهای دارای رکورد درآمد در هر رده تقسیم می‌کنیم.",
        [(name, PER) for name in ("بدون شاغل", "یک شاغل", "چند شاغل")],
    ),
    125: (
        "سرپرستان مزدبگیر با یک شغل فعال و ثبت هم‌زمان ساعات و مزد بررسی می‌شوند. ساعات هفتگی حاصل ضرب ساعت روزانه در روزهای کار هفتگی است.",
        [
            (label + " در " + name, unit)
            for name in ("کل بخش‌ها", "بخش خصوصی", "بخش دولتی")
            for label, unit in (("ساعات کار", HR), ("مزد خالص ماهانه", CASH))
        ],
    ),
    126: (
        "در خانه‌های با زیربنا و اتاق معتبر، مجموع وزنی زیربنا را بر مجموع وزنی افراد تقسیم می‌کنیم و اتاق‌ها را به ازای خانوار می‌سنجیم.",
        [("زیربنای سرانه", "متر مربع برای هر نفر"), ("میانگین تعداد اتاق", ROOMS)],
    ),
    127: (
        "برای هر خدمت، سهم وزنی خانوارهای دارای اتصال یا دسترسی ثبت‌شده را در میان پاسخ‌های معتبر می‌سنجیم.",
        [(name, PCT) for name in ("آب لوله‌کشی", "برق", "گاز طبیعی", "اینترنت")],
    ),
    128: (
        "درصد خانوارهای دارای هر وسیله را از میان خانوارهای دارای پاسخ معتبر می‌سنجیم. این ارقام تعداد خرید در سال را نشان نمی‌دهند.",
        [
            (name, PCT)
            for name in (
                "خودرو",
                "موتورسیکلت",
                "رایانه",
                "ماشین لباسشویی",
                "تلفن همراه",
            )
        ],
    ),
    129: (
        "برای خانهٔ اصلی فقط خانوارهای دارای ثبت هم‌زمان ودیعه و اجارهٔ پرداختی مثبت بررسی می‌شوند. ودیعه با اجاره جمع نمی‌شود و رهن کامل خارج از دامنه است.",
        [
            (name, CASH)
            for name in (
                "میانهٔ ودیعه",
                "میانهٔ اجارهٔ ماهانه",
                "چارک اول ودیعه",
                "چارک سوم ودیعه",
                "چارک اول اجاره",
                "چارک سوم اجاره",
            )
        ],
    ),
    130: (
        "سهم هر دسته از کل خریدهای ثبت‌شده در جدول سرمایه‌گذاری محاسبه می‌شود. مبلغ فروش در کل جمعیت منتخب جداگانه می‌آید.",
        [
            ("ساختمان و مخارج مرتبط", PCT),
            ("کشاورزی و طرح‌های عمرانی", PCT),
            ("مجموع وزنی فروش", CASH),
        ],
    ),
}
IDS = set(SPECS)


def fa(value):
    return str(value).translate(str.maketrans("0123456789.", "۰۱۲۳۴۵۶۷۸۹٫"))


@lru_cache(1 if PUBLIC else 15)
def _frame(year, version):
    # Keep one compact cohort per wave. Item records are read separately only
    # when filtering on commodity codes. A file replacement invalidates the key.
    d = pd.read_parquet(DIR / f"{year}.parquet", use_threads=False)
    d["multiple"] = d[[f"s0{i}" for i in range(1, 7)]].gt(0).sum(axis=1) >= 2
    d["area"] = d.area.astype("category")
    unused = ["gross", "wi", "year"] + [
        f"h{i:02}" for i in range(1, 14) if i not in (6, 10)
    ]
    return d.drop(columns=unused + ["s01", "s02", "s03", "s05", "s06"])


def quantiles(frame, field, points, *, protected=False):
    if protected and len(frame) < 30:
        return None
    ordered = frame.sort_values(field)
    weights = ordered.w.cumsum().to_numpy()
    indices = np.searchsorted(weights, weights[-1] * np.array(points))
    values = ordered[field].to_numpy(dtype=float)[indices]
    if protected:
        # Count actual sampled households on either side of the selected ranks.
        # A large weight may push an otherwise central quantile into a tail.
        if indices.min() < 5 or len(frame) - 1 - indices.max() < 5:
            return None
        # Round before applying the price-year factor. Multiple price years must
        # not provide different rounding intervals for the same observation.
        values = np.rint(values / 1_000_000) * 1_000_000  # rials
    return values


def lorenz(frame):
    ordered = frame.sort_values("net")
    pop = np.r_[0, ordered.w.cumsum()]
    amount = np.r_[0, (ordered.w * ordered.net).cumsum()]
    if amount[-1] <= 0:
        return None
    pop /= pop[-1]
    amount /= amount[-1]
    gini = 1 - (np.diff(pop) * (amount[1:] + amount[:-1])).sum()
    return [max(0.0, gini), *(100 * np.interp([0.2, 0.4, 0.6, 0.8], pop, amount))]


def _codes(items, kg):
    if (
        not items
        or len(set(items)) != len(items)
        or any(not re.fullmatch(r"c[0-9]{5,6}", x) for x in items)
    ):
        raise ValueError("کدهای سبد باید تفصیلی و بدون تکرار باشند.")
    codes = tuple(int(x[1:]) for x in items)
    with closing(
        sqlite3.connect((ROOT / "items.sqlite").as_uri() + "?mode=ro", uri=True)
    ) as db:
        catalog = dict(db.execute("select code,unit from catalog"))
    if any(c not in catalog or (kg and catalog[c] != "kg") for c in codes):
        raise ValueError("کد انتخابی با واحد این گزارش سازگار نیست.")
    return codes


@lru_cache(1 if PUBLIC else 4)
def _basket(year, codes, version):
    return pd.read_parquet(
        DIR / f"{year}_items.parquet",
        filters=[("code", "in", list(codes))],
        use_threads=False,
    )


def _calc(q, year, codes, warn):
    rid = q["id"]
    k = q["factors"][year]
    if (
        (rid == 95 and year != 1404)
        or (rid in HOME and year != 1403)
        or (rid in DETAIL and year == 1404)
    ):
        return None
    path = DIR / f"{year}.parquet"
    if not path.is_file():
        warn("دادهٔ محلی این سال آماده نیست.")
        return None
    source = _frame(year, path.stat().st_mtime_ns)
    scope = source
    if len(q["areas"]) != 2 or len(q["provinces"]) != 31:
        scope = source[
            source.area.isin(q["areas"]) & source.province.isin(q["provinces"])
        ]
    deciles = q["deciles"]
    if rid == 99 and len(deciles) == 10:
        deciles = [1, 2, 3]
    group = scope if len(deciles) == 10 else scope[scope.decile.isin(deciles)]

    def enough(n):
        if n < 5:
            warn("برای بخشی از نتایج پنج خانوار دارای دادهٔ معتبر در دسترس نیست.")
            return False
        if n < 30:
            warn(
                "بعضی برآوردها بر پایهٔ کمتر از ۳۰ خانوارند. در خواندن آن‌ها احتیاط کنید."
            )
        return True

    def event(n, total):
        # A rare event can also be reconstructed from a rare complement.
        return all(enough(v) for v in (total, n, total - n) if v or not total)

    def ratio(a, b):
        if b > 0:
            return 100 * a / b
        warn("مخرج نسبت مثبت نیست.")
        return None

    def rate(g, flag):
        if event(int(flag.sum()), len(g)):
            return ratio(g.w[flag].sum(), g.w.sum())

    def mean(g, field, per=False):
        if enough(len(g)):
            denominator = (g.w * g.members).sum() if per else g.w.sum()
            if denominator > 0:
                return (g.w * g[field]).sum() / denominator

    def money(g, field, per=False):
        value = mean(g, field, per)
        return value * k if value is not None else None

    def diff(a, b):
        return a - b if a is not None and b is not None else None

    def percentile_amounts(g, field, points):
        values = quantiles(g, field, points, protected=PUBLIC)
        if values is None:
            warn(
                "تعداد خانوارها در کل گروه یا در دو سوی صدک‌ها برای انتشار عمومی کافی نیست."
            )
            return None
        return values * k

    if rid == 95:
        local = scope[scope.local.isin(deciles)]
        if PUBLIC:
            if not enough(len(group)) or not enough(len(local)):
                return None
            changed = len(group.index.symmetric_difference(local.index))
            if 0 < changed < 5:
                warn("تفاوت اعضای دو گروه دهکی برای انتشار مقایسه کافی نیست.")
                return None
            if 5 <= changed < 30:
                warn(
                    "کمتر از ۳۰ خانوار فقط در یکی از دو گروه قرار دارند. اختلاف دو میانگین را با احتیاط بخوانید."
                )
        a, b = money(group, "net"), money(local, "net")
        return [a, b, diff(b, a)]
    if not enough(len(group)):
        return None
    matched = (
        group.dropna(subset=["income"])
        if rid in {6, 7, 8, 9, 10, 24, 28, 29, 30, 100, 123, 124}
        else None
    )
    if rid in {6, 7, 8, 9, 10, 24, 28, 29, 30, 100}:
        if not enough(len(matched)):
            return None
        group = matched
    g = group
    if rid == 6:
        a, b = money(g, "income"), money(g, "net")
        return [diff(a, b), a, b]
    if rid == 7:
        return [ratio((g.income * g.w).sum(), (g.net * g.w).sum())]
    if rid == 9:
        return [rate(g, g.net > g.income)]
    if rid == 10:
        d = g[g.net > g.income]
        return [diff(money(d, "net"), money(d, "income"))]
    if rid == 24:
        return [rate(g, g.multiple)]
    if rid == 29:
        return [rate(g, g.s04 > 0)]
    if rid == 30:
        return [money(g[g.s04 > 0], "s04")]
    if rid == 39:
        return [mean(g, "food_groups")]
    if rid == 45:

        def share(sub):
            if enough(len(sub)):
                return ratio((sub.housing * sub.w).sum(), (sub.net * sub.w).sum())

        tenants = share(g[g.Tenure.isin(["Rent", "Mortgage"])])
        owners = share(g[g.Tenure.isin(["Owned_Estate", "Owned_Estate_Land"])])
        return [diff(tenants, owners), tenants, owners]
    if rid == 53:
        d = g[g.net > 0]
        flag = d.h06 * 100 > d.net * q["threshold"]
        proportion = rate(d, flag)
        return [d.w[flag].sum() if proportion is not None else None, proportion]
    if rid == 55:
        d = g[g.school > 0]
        if not enough(d.h10.ne(0).sum()):
            return None
        return [money(d, "h10")]
    if codes:
        p = DIR / f"{year}_items.parquet"
        if not p.is_file():
            warn("اطلاعات تفصیلی سبد در دسترس نیست.")
            return None
        all_items = _basket(year, codes, p.stat().st_mtime_ns)
        if all_items.code.nunique() != len(codes):
            warn("حداقل یک کد سبد در این سال مشاهده نشده است.")
            return None
        rows = all_items[all_items.pos.isin(g.index)]
        if rid in {64, 65}:
            if rows.qty.isna().any():
                warn(
                    "وزن بعضی اقلام ثبت نشده است. فقط مقدارهای مثبت و معتبر در محاسبه آمده‌اند."
                )
            rows = rows[rows.qty > 0]
        if rows.empty:
            warn("برای هیچ قلم سبد، پنج خانوار گزارش‌دهنده در این دامنه نداریم.")
            return None
        counts = rows.groupby("code").pos.nunique()
        if PUBLIC:
            if not enough(counts.min()):
                return None
        elif not enough(counts.max()):
            warn("برای هیچ قلم سبد، پنج خانوار گزارش‌دهنده در این دامنه نداریم.")
            return None
        w = g.w.reindex(rows.pos).to_numpy()
        if rid == 64:
            if rows.method.eq(0).any():
                warn("روش تأمین بخشی از سبد نامشخص است.")
                return None
            qty = rows.qty * w
            result = []
            for mode in [1, 2, 3]:
                flag = rows.method.eq(mode)
                if flag.any() and not enough(rows.loc[flag, "pos"].nunique()):
                    return None
                result.append(ratio(qty[flag].sum(), qty.sum()))
            return result
        if rid == 65:
            return [(rows.qty * w).sum() / g.w.loc[rows.pos.unique()].sum()]
        cost = (rows.cost * w).sum() / g.w.sum() * k
        if rid == 8:
            income = money(g, "income")
            return [diff(income, cost), income, cost]
        if not enough((g.s04 > 0).sum()):
            return None
        subsidy = money(g, "s04")
        return [ratio(subsidy, cost), subsidy, cost]
    if rid == 96:
        median = percentile_amounts(g, "net", [0.5])
        if median is not None:
            return [median[0], money(g, "net")]
        return None
    if rid == 97:
        values = percentile_amounts(g, "net", [0.25, 0.75, 0.1, 0.9])
        if values is None:
            return None
        a, b, c, d = values
        return [b - a, a, b, c, d]
    if rid == 98:
        d = g[g.net >= 0]
        if enough(len(d)) and enough((d.net > 0).sum()):
            curve = lorenz(d)
            # Do not publish quintile means recoverable by subtraction for
            # groups in which any single fifth has too few observations.
            weights = d.sort_values("net").w.to_numpy()
            blocks = np.bincount(
                np.minimum(
                    4,
                    ((weights.cumsum() - weights / 2) * 5 / weights.sum()).astype(int),
                ),
                minlength=5,
            )
            if not enough(blocks.min()):
                return [curve[0], None, None, None, None]
            return curve
        return None
    if rid == 99:
        if not event(len(g), len(scope)):
            return None
        return [
            ratio((g.net * g.w).sum(), (scope.net * scope.w).sum()),
            ratio(g.w.sum(), scope.w.sum()),
        ]
    if rid == 100:
        result = [
            rate(g, test) for test in (g.income <= 0, g.income == 0, g.income < 0)
        ]
        # A missing category can be recovered by subtracting the other two.
        return result if None not in result else [result[0], None, None]
    if rid == 121:
        return [
            money(g[mask], "net", True)
            for mask in (
                g.child > 0,
                g.child == 0,
                g.senior > 0,
                g.members <= 2,
                g.members.between(3, 4),
                g.members >= 5,
            )
        ]
    if rid == 122:
        return [
            money(g[mask], "net")
            for mask in (
                g.Sex == "Female",
                g.Sex == "Male",
                g.Age < 35,
                g.Age.between(35, 64),
                g.Age >= 65,
                g.Is_Literate.eq(True),
                g.Is_Literate.eq(False),
            )
        ]
    if rid == 123:
        return [
            money(matched[matched.Activity_Status == mode], field)
            for mode in ["Employed", "Unemployed", "Income_without_Work", "Housekeeper"]
            for field in ("income", "net")
        ]
    if rid == 124:
        return [
            money(matched[mask], "income", True)
            for mask in (
                matched.workers == 0,
                matched.workers == 1,
                matched.workers > 1,
            )
        ]
    if rid == 125:
        d = g.dropna(subset=["hours", "wage"])
        return [
            v
            for part in (d, d[d.sector == "Private"], d[d.sector == "Public"])
            for v in (mean(part, "hours"), money(part, "wage"))
        ]
    if rid == 126:
        d = g[(g.House_Area > 0) & (g.Number_of_Rooms > 0)]
        return [mean(d, "House_Area", True), mean(d, "Number_of_Rooms")]
    if rid in (127, 128):
        keys = (
            ["Pipe_Water", "Electricity", "Natural_Gas", "Internet"]
            if rid == 127
            else ["Car", "Motorcycle", "PC", "Washing_Machine", "Cellphone"]
        )
        result = []
        for field in keys:
            d = g[g[field].notna()]
            result.append(rate(d, d[field]))
        return result
    if rid == 129:
        d = g[(g.deposit > 0) & (g.rent > 0)]
        if enough(len(d)):
            deposit = percentile_amounts(d, "deposit", [0.25, 0.5, 0.75])
            rent = percentile_amounts(d, "rent", [0.25, 0.5, 0.75])
            if deposit is None or rent is None:
                return None
            a, b, c = deposit
            x, y, z = rent
            return [b, y, a, c, x, z]
        return None
    if rid == 130:
        sales = (g.sale * g.w).sum() * k if enough((g.sale > 0).sum()) else None
        if not all(enough((g[col] > 0).sum()) for col in ("buy33", "buy34")):
            return [None, None, sales]
        a, b = ((g[col] * g.w).sum() for col in ("buy33", "buy34"))
        return [ratio(a, a + b), ratio(b, a + b), sales]
    raise ValueError("روش گزارش تعریف نشده است.")


def compute(q):
    rid = q["id"]
    if rid not in IDS:
        raise ValueError(MISSING.get(rid, "شمارهٔ گزارش معتبر نیست."))
    if rid == 95 and (len(q["provinces"]) != 1 or len(q["deciles"]) != 1):
        raise ValueError(
            "برای مقایسهٔ دهک استانی و کشوری فقط یک استان و یک دهک انتخاب کنید."
        )
    codes = _codes(q["items"], rid in (64, 65)) if rid in {8, 28, 64, 65} else None
    note, fields = SPECS[rid]
    if rid == 99 and len(q["deciles"]) == 10:
        note += " با انتخاب همهٔ دهک‌ها، گروه مورد بررسی سه دهک پایین است."
    if rid == 53:
        note += " آستانهٔ انتخابی " + fa(f"{q['threshold']:g}") + " درصد است."
    if rid in (64, 65):
        note += " در نبود وزن ثبت‌شده، بخشی از مقدار از مبلغ و قیمت برآورد شده است."
    if rid in DETAIL:
        note += " دامنهٔ این گزارش سال‌های تفصیلی ۱۳۹۰ تا ۱۴۰۳ است."
    if rid in HOME:
        note += " جدول لازم فقط برای سال ۱۴۰۳ در دسترس است."
    if rid == 95:
        note += " این مقایسه فقط برای سال ۱۴۰۴ در دسترس است."
    if PUBLIC:
        note += (
            " برآوردهای زیر ۵ خانوار پنهان می‌شوند و برای ۵ تا ۲۹ خانوار هشدار می‌دهیم."
        )
        if rid == 95:
            note += " اگر فقط ۱ تا ۴ خانوار عضو یکی از دو گروه و بیرون از دیگری باشند، هر دو میانگین پنهان می‌شوند."
        if rid in (96, 97, 129):
            note += (
                " برای انتشار صدک‌ها، دست‌کم ۳۰ خانوار و حداقل ۵ مشاهده در هر سوی رتبهٔ هر صدک لازم است."
                " مبلغ هر صدک پیش از تعدیل به نزدیک‌ترین ۱۰۰ هزار تومان جاری گرد می‌شود."
            )
        if codes:
            note += (
                " برای هر قلم دارای گزارش در سبد، حداقل ۵ خانوار گزارش‌دهنده لازم است."
            )
    note += " محاسبه با وزن خانوار انجام شده است."
    if any("تومان" in unit for _, unit in fields) and rid != 7:
        note += " مبالغ به قیمت ثابت سال " + fa(q["price"]) + " با شاخص کل کشورند."
    rows = [[label, unit, []] for label, unit in fields]
    warnings = {}
    for year in q["years"]:

        def warn(text):
            warnings.setdefault(text, set()).add(year)

        values = _calc(q, year, codes, warn)
        if values is None:
            values = [None] * len(rows)
        for row, v in zip(rows, values, strict=True):
            row[2].append(float(v) if v is not None and np.isfinite(v) else None)
    if rid in DETAIL and 1404 in q["years"]:
        warnings["اطلاعات تفصیلی لازم در خلاصهٔ این سال موجود نیست."] = {1404}
    return dict(
        note=note,
        rows=rows,
        warnings=[
            text + " (" + "، ".join(fa(y) for y in sorted(years)) + ")"
            for text, years in warnings.items()
        ],
    )
