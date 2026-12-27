# تاریخچهٔ تغییرات · Changelog

## [1.1.0](https://github.com/Poor-smile/Iran-Household-Budget/releases/tag/v1.1.0) · 2026-12-27

### هفت صفحه و گزارش‌های بودجه روی داش‌کیت

- از خانه به همهٔ بخش‌ها دسترسی دارید. در پنل فیلترها ابتدا دو سطح پرکاربرد دیده می‌شود. برای توضیحات هر صفحه، دکمهٔ اطلاعات را بزنید.
- تور سه‌مرحله‌ای تصویرهای جداگانه برای روز و شب دارد. معرفی، تاریخچهٔ تغییرات و آیکون‌های Google Material Symbols در چارچوب مشترک قرار گرفتند.
- فهرست گزارش‌ها ۱۴۵ عنوان دارد. ۱۳۸ عنوان قابل تولیدند. برای هفت عنوان دیگر، دلیل کمبود داده نمایش داده می‌شود.
- مقیاس سهم‌های هم‌مخرج در گزارش‌های چاپی یکسان شد. عنوان گزارش‌های بلند در مشخصات فایل PDF هم ثبت می‌شود.
- دو نمونهٔ ساختگی برای [ساخت داشبورد تازه](framework/README.md) همراه پروژه‌اند.

### English

All seven budget views and the 145-entry catalogue now use Dashkit. 138 reports can be generated. Seven remain unavailable pending additional data. This version adds light and dark tour illustrations, shared navigation and filter controls, consistent share scales in print, PDF title metadata and two synthetic starter projects.

## [1.0.3](https://github.com/Poor-smile/Iran-Household-Budget/releases/tag/v1.0.3) · 2026-12-19

### فیلترهای قابل ویرایش در کنار نتیجه

- **پنل فیلترها** — با بستن پنل، خلاصهٔ انتخاب‌ها کنار نتیجه می‌ماند. روی هر برچسب بزنید تا همان کنترل باز شود. شرط‌های اختیاری را می‌توانید جداگانه بردارید. خانه همچنان فقط برای کارت روند درآمد و هزینه، انتخاب شهر و روستا دارد.
- **کاوش روندها** — موضوع، سنجه، دوره، استان و دهک در یک پنل قرار دارند. پس از تأیید سبد در موبایل، پنل باز می‌ماند تا سال یا محدوده را هم تغییر دهید. در انتخابگر، داشتن وزن و پوشش سال‌های دوره را مستقل از هم بررسی کنید.
- **تحلیل ترکیبی و تغییر سبد** — برای انتخاب بازهٔ دهک، دهک اول و آخر را مشخص کنید. در جست‌وجوی سراسری، تغییرات نیازمند دریافت دادهٔ تازه با «اعمال و نمایش» اجرا می‌شوند. هر بار اعمال در مقایسهٔ سراسری دو سبد، دادهٔ هر دو سبد را جداگانه می‌گیرد.
- **بودجه و تورم** — انتخاب یک استان در نمای مقایسه، آن را در بین استان‌ها برجسته می‌کند. بازنشانی دامنه، زیرنمای بودجه را حفظ می‌کند. سال تورم را در بالای جدول ماهانه انتخاب کنید. پیوند صفحه سال و نمای انتخاب‌شده را نگه می‌دارد.
- **گزارش‌ها** — جست‌وجو در دستهٔ انتخابی می‌ماند. برای دیدن نتیجه‌های بیرون از دسته، «جست‌وجو در همهٔ دسته‌ها» را بزنید. انتخاب مبنا و جهت شاخص‌ها دکمه‌ای شده است. امکان برگرداندن اقلام حذف‌شده و ویرایش از مرحلهٔ مرور اضافه شد.
- **پوشش داده** — تعریف شاخص‌ها، واحدهای اندازه‌گیری، قواعد نمونه و دامنهٔ سال‌ها تغییری نکرده‌اند. دادهٔ خلاصهٔ ۱۴۰۴ جای ریزاقلام این سال را نمی‌گیرد.

### Editable filter summaries

- Reopen a filter from the result strip, clear individual restrictions and undo scope resets. The home page keeps its local urban/rural switch.
- Trends now puts period and population controls in one panel. The item picker distinguishes weight availability from year coverage.
- Combined Analysis and Basket Changes support decile ranges and explicit application of costly nationwide searches.
- Monthly inflation has an inline year selector. Report searches preserve the selected category, and review links take you back to the relevant form step.
- Survey coverage, calculation rules and disclosure thresholds are unchanged.

## [1.0.2](https://github.com/Poor-smile/Iran-Household-Budget/releases/tag/v1.0.2) · 2026-12-19

### بازطراحی هفت صفحه بر اساس اولویت کاربر

- **خانه و ناوبری** — دامنهٔ هر کارت به خودش مربوط است. مسیرهای بودجه از خانه در دسترس‌اند. خانه همچنان بدون پنل فیلتر است.
- **کاوش روندها** — ابزارهای خروجی روی گوشی جمع شده‌اند. جست‌وجوی مستقیم شاخص و استان حفظ شده و دامنهٔ جدول در خود جدول روشن است.
- **تحلیل ترکیبی** — تغییر درآمد، هزینه، سهم، مقدار تأمین، مبلغ و ارزش واحد را در یک نگاه ببینید. با انتخاب هر سنجه، فقط نمودار همان سنجه باز می‌ماند. تغییر سهم با واحد درصد گزارش می‌شود. در نبود وزن مشترک، راه انتخاب اقلام کیلویی در دسترس است.
- **جست‌وجوی الگو** — جهت‌ها مستقیماً از شش کنترل انتخاب می‌شوند. کادر جست‌وجوی سراسری شمار اقلام را نشان می‌دهد.
- **تغییر سبد** — دامنهٔ سبد و احتمال وارونگی جهت با تغییر ترکیب برجسته‌تر شده است. حرکت خلاف‌جهت به‌تنهایی جانشینی را ثابت نمی‌کند. نقشهٔ شدت بیشترین تغییر مطلق بین دهک‌های منطبق را با علامت آن تغییر نشان می‌دهد.
- **بودجه به تفکیک و تورم** — خلاصهٔ وزنی و جدول استان‌ها از یک پنجره دریافت می‌شوند. نام و ترتیب ستون‌های فایل‌ها حفظ شده است. تعریف نرخ‌ها، سال ناقص و دلیل نبود مقایسه در نمای مربوط آمده‌اند.
- **گزارش‌ساز** — در گوشی می‌توانید پیش از ثبت، انتخاب‌ها را مرور کنید. در صف خالی یک راه شروع وجود دارد. در فهرست دانلودها مهلت دریافت هر فایل آماده از زمان انقضای ثبت‌شده در سرور خوانده می‌شود. مهلت همان ۲۴ ساعت پس از آماده‌شدن است.
- **انتخاب‌گر مشترک** — پوشش بخشی از بازه مشخص می‌شود و هنگام نمایش سبد کامل، پیش‌نمایش تکراری روی گوشی پنهان می‌ماند.

### Changes in English

- Redesigned all seven dashboard pages, the shared picker and report workflow. Home keeps each card’s scope separate. Trends prioritizes the chart and clarifies the annual table’s scope.
- Combined analysis now shows changes together. Select a metric to isolate its history. Share changes use percentage points. An unavailable quantity has an explanation and a route to items measured by weight.
- Basket comparisons distinguish opposite movements from evidence of substitution. The intensity map identifies the matched decile with the largest absolute change in the reference basket.
- The budget export dialog separates weighted summaries from provincial rows. CSV headers and order are unchanged. Inflation tables distinguish incomplete periods and rate definitions.
- Report forms include a mobile selection review. The queue shows one action when empty and the download deadline for ready files. The session-scoped job API includes the existing expiry timestamp in `expires`.

## [1.0.1](https://github.com/Poor-smile/Iran-Household-Budget/releases/tag/v1.0.1) · 2026-12-19

### خواندن داده و کار با موبایل

- در جدول سالانهٔ روندها، مبلغ و تعداد خانوارها در عرض کم کامل دیده می‌شوند و دکمهٔ بستن در هر دو تم مشخص است.
- در نبود داده، علت کنار سال می‌آید تا نبود تفکیک از نبود گزارش آن کالا در گروه انتخابی جدا باشد.
- در فیلترهای روندها، تحلیل ترکیبی و فرم گزارش، گزینهٔ دارای تمرکز بالای نوار اقدام می‌ماند.
- انتخاب‌گر گزارش تعداد اقلام مجاز هر دسته را بر اساس شرایط همان گزارش نشان می‌دهد.
- در مقایسهٔ دو سال و دو شاخص، مقادیر و تغییرات همراه نمودار ستونی دیده می‌شوند.
- در خانه، انتخاب شهر و روستا فقط به نمودار روند مربوط است. کارت تحلیل ترکیبی جمعیت مرجع خودش را نشان می‌دهد.
- تحلیل ترکیبی برای اقلام فاقد وزن، علت در دسترس نبودن مقدار و راه انتخاب اقلام کیلویی را نمایش می‌دهد.
- جست‌وجوی عنوان گزارش در موبایل مستقیماً از سربرگ در دسترس است. فهرست گزارش‌ها فضای کمتری می‌گیرد.
- در عرض‌های بسیار کم، تغییر نمای فرعی بودجه در همان ردیف عنوان جای می‌گیرد.
- در مقایسهٔ سال‌ها، مخرج، سال نمونه و محدودیت تفکیک هزینه‌ها روشن‌تر شده‌اند.
- جدول ماهانهٔ تورم، مبنای شاخص و واحد نرخ‌ها را با فیلتر بسته نشان می‌دهد.
- رنگ درآمد و هزینه بین خانه و تغییر سبد هماهنگ شده و شناسه‌ها به جزئیات قلم رفته‌اند.
- راهنمای رنگ در نقشهٔ روندها و نقشهٔ انطباق دو سبد در کنار مقایسه دیده می‌شود.
- در گزارش ۱۰۴، مقایسهٔ استان و دهک و نمودار خلاصه به تفسیر ابتدای گزارش نزدیک‌تر شده‌اند. فایل‌های قبلی دست‌نخورده می‌مانند.

### English

- Mobile annual tables keep full values, sample counts, reasons for missing observations and a visible close control. Filters and report forms keep focused fields clear of the action bar.
- The report picker counts eligible items. Mobile search is directly accessible. Narrow budget headers keep secondary views in reach.
- Two-year bar charts show values and changes. Home cards identify their population. Combined analysis explains when quantities are unavailable and links to items measured by weight.
- Budget comparisons clarify denominators and sample years. CPI tables identify the base and rate units. Basket comparisons retain income and expenditure colors. Maps place legends beside the data.
- Report 104 brings provincial and decile evidence into its opening pages. Existing downloads are retained.

## [1.0.0](https://github.com/Poor-smile/Iran-Household-Budget/tree/9e6abafeae) · 2026-12-19

نخستین انتشار عمومی کد داشبورد با پیش‌نمایش محلی، راهنمای دوزبانه، کاوش روندها، تحلیل ترکیبی، تغییر سبد، بودجه به تفکیک، تورم و گزارش‌های مدیریتی.

Initial public source release with a standalone preview, bilingual documentation, survey analysis, maps and queued PDF reports.

[Unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), informed the design review.
