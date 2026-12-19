"""Input contract shared by the report wizard and its offline Persian index."""

import json
from pathlib import Path


BOOK = Path(__file__).parent / "public" / "report-book.js"

# Five reports per family, ordered by the stable report numbers, not display order.
# First symbol in each row denotes the family. The rest denote its reports.
SYMBOLS = [
    "account_balance_wallet account_balance_wallet compare_arrows trending_up receipt_long groups",
    "balance balance percent shopping_basket money_off trending_down",
    "work payments domain featured_seasonal_and_gifts agriculture compare_arrows",
    "savings elderly account_balance sync_alt redeem home_work",
    "pie_chart pie_chart trophy donut_large category house",
    "volunteer_activism currency_exchange payments shopping_cart groups savings",
    "receipt_long category format_list_numbered shopping_basket remove_shopping_cart donut_large",
    "restaurant restaurant set_meal bakery_dining local_dining takeout_dining",
    "home house real_estate_agent apartment home_repair_service key",
    "bolt bolt local_fire_department water_drop power electric_meter",
    "health_and_safety health_and_safety medication warning school child_care",
    "shopping_cart directions_car phone_in_talk checkroom theater_comedy receipt_long",
    "scale person groups scale local_shipping shopping_bag",
    "sell sell compare_arrows scale payments functions",
    "show_chart calendar_month date_range event_repeat show_chart currency_exchange",
    "timeline trending_up functions landscape timeline speed",
    "map location_on compare_arrows map leaderboard public",
    "location_city location_city percent straighten swap_vert groups",
    "stairs stacked_bar_chart swap_vert view_week trending_up location_on",
    "bar_chart align_vertical_center straighten area_chart pie_chart exposure_zero",
    "shopping_basket compare_arrows repeat sync_alt leaderboard scatter_plot",
    "manage_search query_stats search travel_explore filter_alt groups",
    "account_tree payments account_balance pie_chart balance groups",
    "notifications_active notifications_active trending_down call_split warning leaderboard",
    "groups family_restroom person work badge schedule",
    "apartment square_foot power tv real_estate_agent account_balance",
    "calculate currency_exchange price_change shopping_basket payments money_off",
    "fact_check fact_check category date_range filter_alt functions",
    "rule public store restaurant swap_vert policy",
]

PATTERN = {107, 108, 109, 110, 139}
ALL_AREAS = {86, 87, 88, 89, 90, 115}
ALL_DECILES = {27, 54, 91, 92, 93, 94}
FIXED_ONLY = {14, 26, 59, 111, 112, 114}
# Rows of ratios and quantities alone have no adjustable price. Conversely a
# growth rate can depend on deflation even without a row denominated in tomans.
NO_PRICE = {
    7,
    9,
    21,
    22,
    24,
    29,
    32,
    33,
    35,
    37,
    38,
    39,
    45,
    53,
    63,
    64,
    65,
    98,
    99,
    100,
    101,
    102,
    103,
    104,
    105,
    113,
    116,
    126,
    127,
    128,
    131,
    134,
    136,
    137,
}

# Keep questions specific to the series that the live implementation measures.
QUESTIONS = {
    1: "درآمد و هزینهٔ خالص سالانهٔ خانوار در دورهٔ منتخب چقدر بود؟",
    3: "نرخ رشد درآمد چند واحد درصد با نرخ رشد هزینهٔ خالص فاصله داشت؟",
    24: "چند درصد خانوارها دست‌کم دو منبع درآمد مثبت دارند؟",
    33: "دو سبد ضروری و انتخابی هر یک چه سهمی از هزینهٔ خالص دارند؟",
    44: "هزینهٔ تعمیر و نگهداری ساختمان در محدودهٔ منتخب چقدر است؟",
    48: "آب و خدمات ساختمان چه سهمی از هزینهٔ خالص خانوار دارند؟",
    74: "شاخص کل قیمت مصرف‌کننده در ماه منتخب هر سال چقدر بوده است؟",
    75: "قدرت خرید درآمد ثبت‌شده پس از تعدیل با شاخص کل کشور چگونه تغییر کرده است؟",
    81: "هر استان از نظر هزینهٔ خالص خانوار چه رتبه‌ای در کشور دارد؟",
    82: "میانگین هزینهٔ خالص خانوار در استان‌های منتخب با بقیهٔ کشور چه تفاوتی دارد؟",
    83: "هزینهٔ خالص سالانهٔ خانوار در استان‌های منتخب چقدر است؟",
    90: "اگر سهم خانوارهای شهری و روستایی ثابت می‌ماند، میانگین هزینه چقدر تغییر می‌کرد؟",
    91: "میانگین هزینهٔ خالص در هر دهک چقدر است؟",
    96: "میانهٔ هزینهٔ خالص خانوار چقدر با میانگین آن فاصله دارد؟",
    98: "ضریب جینی و منحنی لورنز چه تصویری از توزیع هزینهٔ خالص خانوار می‌دهند؟",
    99: "دهک‌های منتخب چه سهمی از هزینهٔ خالص و تعداد خانوارها دارند؟",
    100: "چه سهمی از خانوارها درآمد صفر یا منفی ثبت کرده‌اند؟",
    102: "در چند فاصلهٔ یک‌ساله، مقدار دو سبد در جهت مخالف تغییر کرد؟",
    106: "تغییر مقدار، مبلغ و سهم سبد در کنار تغییر درآمد و هزینه چگونه بود؟",
    108: "در هر استان چند ترکیب کالا و دهک با الگو سازگار است؟",
    116: "سهم سبد برای اولین بار در چه سالی از آستانه گذشت؟",
    120: "در میان استان‌های زیر میانگین کشور، کدام استان بیشترین فاصله را از میانگین هزینهٔ خالص خانوار دارد؟",
    122: "هزینهٔ خالص به تفکیک سن، جنس و سواد سرپرست چه تفاوتی دارد؟",
    123: "بودجهٔ خانوار با توجه به وضعیت فعالیت سرپرست چه تفاوتی دارد؟",
    124: "درآمد سرانهٔ خانوارها بر حسب تعداد شاغلان چقدر است؟",
    125: "ساعات کار و مزد سرپرستان مزدبگیر در بخش خصوصی و دولتی چگونه تغییر کرده است؟",
    141: "تورم گروه منتخب در شهر و روستا چه تفاوتی دارد؟",
    145: "برای سنجش اثر یک سیاست بر جانشینی دو کالا به چه شواهدی نیاز داریم؟",
}
TITLES = {
    106: "جایگاه یک قلم یا سبد در بودجهٔ خانوار",
    141: "تورم گروه‌های کالایی در کشور، شهر و روستا",
}

SPECIAL = {
    53: ["آستانهٔ سهم درمان از هزینهٔ خالص، از صفر تا ۱۰۰ درصد"],
    71: ["ماه مرجع از فروردین تا اسفند", "نرخ ماهانه از اردیبهشت ۱۳۹۰ در دسترس است."],
    72: ["ماه مرجع از فروردین تا اسفند"],
    73: ["ماه مرجع از فروردین تا اسفند", "برای ۱۳۹۱ فقط نرخ اسفند موجود است."],
    74: ["ماه مرجع از فروردین تا اسفند"],
    82: ["گروه اول را از ۱ تا ۳۰ استان انتخاب کنید. گروه دوم سایر استان‌هاست."],
    84: ["برای مقایسهٔ رتبه‌ها دست‌کم دو استان انتخاب کنید."],
    95: ["شمارهٔ دهک در دو طبقه‌بندی استانی و کشوری یکسان است."],
    99: ["در صورت انتخاب همهٔ دهک‌ها، سه دهک پایین با کل خانوارها مقایسه می‌شوند."],
    103: ["مقدار سبد مرجع در دو سر دوره باید متفاوت باشد."],
    105: [
        "دست‌کم سه تغییر سالانهٔ مشترک لازم است. تغییرهای هر سبد نباید همگی برابر باشند."
    ],
    114: [
        "برای بررسی جبران، دست‌کم دو قلم انتخاب کنید. نسبت جبران به افزایش مبلغ دست‌کم یک قلم نیاز دارد."
    ],
    116: ["حد هشدار سهم سبد از هزینهٔ خالص، از صفر تا ۱۰۰ درصد"],
    132: ["درصد تغییر فرضی قیمت، از منفی ۱۰۰ تا مثبت ۱۰٬۰۰۰"],
    134: ["تعداد پرداخت در سال، از ۱ تا ۳۶۵ نوبت"],
    137: ["دست‌کم یک قلم کیلویی هم‌خانواده را بیرون از سبد بگذارید."],
    138: ["سه سال نخست و سه سال پایانی باید مقدار معتبر داشته باشند."],
    141: ["گروه شاخص قیمت مصرف‌کننده برای مقایسهٔ کشور، شهر و روستا"],
}


def _fa(n):
    return str(n).translate(str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹"))


def _fields(i, e):
    no_geo = i in e.CPI_IDS or i == 131
    places = "none" if no_geo else "one" if i == 95 else "multi"
    areas = "none" if no_geo else "all" if i in ALL_AREAS else "multi"
    deciles = "all" if i in ALL_DECILES else places
    if i in {61, 121, 124}:
        basis = "person"
    elif i in e.ORIGINAL - {1, 62}:
        basis = "both"
    elif no_geo or i in {5, 125, 126}:
        basis = "none"
    else:
        basis = "household"
    baskets = e.BASKETS | (e.ORIGINAL - {1, 75})
    count = 2 if i in e.SECOND else int(i in baskets)
    money = i not in NO_PRICE | e.CPI_IDS
    current = money and i in e.report_economy.IDS - FIXED_ONLY
    return dict(
        geo=places,
        areas=areas,
        deciles=deciles,
        basis=basis,
        items=count,
        kg=bool(count) and i not in e.EXPENSE_ITEMS,
        money=money,
        current=current,
    )


def _period(i, e, has_basket):
    if i in e.SINGLE:
        return e.SINGLE[i], e.SINGLE[i], 1
    detail = (
        e.report_micro.DETAIL
        | set(e.report_economy.FAMILIES)
        | {16, 17, 18, 19, 20, 25, 119}
        | PATTERN
    )
    first = 1391 if i in {72, 73, 141} else 1390
    last = 1403 if i in detail or (has_basket and i != 136) else 1404
    minimum = {78: 3, 79: 3, 80: 3, 105: 4, 138: 6}.get(i, 2)
    return first, last, minimum


def _names(i, f):
    start, end, size = map(_fa, (f["first"], f["last"], f["minYears"]))
    general = [
        "سال " + start + " ثابت است."
        if start == end
        else f"سال آغاز و پایان از {start} تا {end}، دست‌کم {size} سال پیوسته"
    ]
    if f["geo"] == "multi":
        general.append("کل کشور یا یک یا چند استان" if i != 82 else "استان‌های گروه اول")
    elif f["geo"] == "one":
        general.append("فقط یک استان")
    if f["areas"] == "multi":
        general.append("شهر، روستا یا هر دو")
    elif f["areas"] == "all":
        general.append("شهر و روستا با هم")
    if f["deciles"] != "none":
        general.append(
            {
                "one": "فقط یک دهک هزینه",
                "all": "هر ده دهک هزینه",
                "multi": "همه یا بخشی از دهک‌های هزینه",
            }[f["deciles"]]
        )
    if f["basis"] == "both":
        general.append("به‌ازای هر خانوار یا هر نفر")
    if f["money"]:
        general.append(
            ("قیمت جاری یا " if f["current"] else "") + "قیمت ثابت با انتخاب سال مرجع"
        )

    special = []
    if f["items"]:
        unit = "قلم کیلویی" if f["kg"] else "قلم هزینه"
        if f["items"] == 2:
            special.append(f"دو سبد بدون قلم مشترک، هر کدام ۱ تا ۶ {unit} متفاوت")
            if i == 33:
                special.append(
                    "سبد اول برای مخارج ضروری و سبد دوم برای مخارج انتخابی است."
                )
        else:
            special.append(f"یک سبد شامل ۱ تا ۶ {unit} متفاوت")
    if i in PATTERN:
        special.append(
            "افزایش، کاهش یا ثبات حداقل یکی از شش شاخص درآمد، هزینه، سهم، مقدار، مبلغ و ارزش واحد"
        )
    if i in {131, 134}:
        special.append(
            "مبلغ هر پرداخت برای هر خانوار، عدد صحیح از ۱ تا ۱۰۰ میلیارد تومان"
        )
    if i in {54, 59, 94}:
        part = {54: "هزینهٔ هر مقطع تحصیلی", 59: "هزینهٔ اقامت", 94: "مقدار سبد"}[i]
        special.append(f"برای مقایسهٔ {part}، آخرین سال قابل انتخاب ۱۴۰۳ است.")
    if i == 136:
        special.append(
            "سال ۱۴۰۴ برای بررسی پوشش در فهرست آمده است. نبود دادهٔ تفصیلی به معنی تأمین صفر نیست."
        )
    if i in {76, 78, 79, 80}:
        special.append("مقدار معتبر در همهٔ سال‌های دوره لازم است.")
    if i == 77:
        special.append("مقدار سبد در ابتدا و انتهای دوره باید مثبت باشد.")
    if i in {66, 67, 68, 69, 70, 106, 133}:
        special.append(
            "برای محاسبهٔ ارزش واحد، مبلغ و مقدار معتبر در هر دو سر دوره لازم است."
        )
    special.extend(SPECIAL.get(i, []))
    return general, special


def inputs():
    """Return fresh JSON-safe records. Read the local booklet as data, never JS."""
    if __package__:
        from . import report_engine as e
    else:
        import report_engine as e

    text = BOOK.read_text(encoding="utf-8-sig").strip()
    reports = json.loads(text.removeprefix("window.reportBook=").rstrip(";"))["reports"]
    if [r["id"] for r in reports] != list(range(1, 146)):
        raise ValueError("ترتیب یا تعداد گزارش‌های کتابخانه معتبر نیست.")
    rows = []
    for r in reports:
        i = r["id"]
        group, pos = divmod(i - 1, 5)
        symbols = SYMBOLS[group].split()
        fields = _fields(i, e)
        first, last, size = _period(i, e, fields["items"])
        fields.update(first=first, last=last, minYears=size)
        reason = e.MISSING.get(i, "")
        if reason:
            fields.update(
                money=False,
                current=False,
                items=0,
                kg=False,
                geo="none",
                deciles="none",
                areas="none",
                basis="none",
            )
            general, special = [], []
        else:
            general, special = _names(i, fields)
        rows.append(
            dict(
                id=i,
                family=r["family"],
                title=TITLES.get(i, r["title"]),
                question=QUESTIONS.get(i, r["question"]),
                icon=symbols[pos + 1],
                familyIcon=symbols[0],
                reason=reason,
                general=general,
                special=special,
                **fields,
            )
        )
    return rows
