# مشارکت در بودجهٔ خانوار ایران

[English](#english) · [راهنمای اجرا](SETUP.fa.md) · [مسئله‌های باز](https://github.com/Poor-smile/Iran-Household-Budget/issues)

از اصلاح برچسب فارسی و افزودن آزمون تا پیشنهاد یک شاخص، هر تغییر را با یک مسئلهٔ مشخص شروع کنید. برای تغییر بزرگ در فرمول، قرارداد API یا تجربهٔ کاربر، ابتدا پیشنهاد را در یک Issue مطرح کنید تا دربارهٔ تعریف و دامنه توافق کنیم. برای اصلاح کوچک می‌توانید مستقیم درخواست تغییر بفرستید.

### گزارش اشکال

- نام صفحه و مراحل بازتولید، نتیجهٔ مورد انتظار و آنچه دیدید را بنویسید. برای رابط، مرورگر، عرض صفحه و تم را هم ذکر کنید.
- برای اشکال عددی، سال، استان، شهر یا روستا، دهک، شاخص، واحد، مخرج، سال قیمت و یک مثال کوچک ساختگی را اضافه کنید.
- فایل خانوار، شناسهٔ واقعی، بانک داده، قلم دارای مجوز خصوصی، کلید، کوکی یا پیوند دانلود خصوصی را در کد، تاریخچه، تصویر و مسئله قرار ندهید. اگر نشت اطلاعاتی دیدید، جزئیات حساس را عمومی نکنید.

### ارسال تغییر

۱. از مخزن فورک بگیرید. روی شاخه‌ای مستقل کار کنید و هر درخواست را به یک تغییر مشخص محدود کنید.

۲. [آزمون‌های بدون داده](SETUP.fa.md) را اجرا کنید. برای تغییر محاسبات، یک مثال قابل کنترل با دست و آزمون نبود داده اضافه کنید. مقدار گمشده را صفر نگیرید. برای تغییر ظاهری، نسخهٔ راست‌به‌چپ را در موبایل، دسکتاپ و هر دو تم بررسی کنید.

۳. درخواست تغییر را برای شاخهٔ `main` بفرستید. دلیل تغییر، روش بازتولید، نتیجهٔ آزمون و موارد آزموده‌نشده را بنویسید. اگر کد یا دارایی بیرونی اضافه کردید، منبع و مجوز آن را بیاورید. فقط اثری را ارسال کنید که اجازهٔ مشارکت در آن را دارید. کد ارسالی با مجوز MIT پروژه منتشر می‌شود.

## English

[Setup](SETUP.md) · [Open issues](https://github.com/Poor-smile/Iran-Household-Budget/issues)

Small fixes, documentation, Persian copy, accessibility work and synthetic test cases are welcome. Discuss changes to indicators, APIs or major user flows in an issue before implementation. Small fixes can go straight to a pull request.

1. Fork the repository, create a topic branch and keep the change focused. Describe the problem, reproduction steps, expected result and observed result.
2. Run the [offline tests](SETUP.md). For calculations, include a hand-checkable synthetic example with the year, population, decile basis, units, denominator and price year. Cover missing values and suppression. For UI changes, check RTL layout on mobile and desktop in both themes and attach sanitized screenshots.
3. Open a pull request against `main` with rationale, test commands, results and any untested paths. Credit third-party sources and include their licenses. Submit only material you can share. Code contributions use the project's MIT license.

**Keep sensitive material private.** Never include household rows or identifiers, databases, private fonts, credentials, cookies or download links containing private tokens in Git history, screenshots, issues or logs. If a concern involves exposed data, keep the details out of public issues.
