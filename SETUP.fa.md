# راه‌اندازی بودجهٔ خانوار ایران

[صفحهٔ اصلی](README.md) · [English](SETUP.md)

دستورها را در پوشهٔ اصلی پروژه اجرا کنید. در این راهنما سال‌ها شمسی‌اند.

## پیش‌نمایش بدون بانک داده

با نصب پایتون ۳٫۱۲ فقط این دستور را اجرا کنید.

```sh
python scripts/preview.py
```

[خانه](http://127.0.0.1:8741/) و [تورم](http://127.0.0.1:8741/inflation.html) از آمار تجمیعی همراه پروژه استفاده می‌کنند. در صفحه‌های وابسته به بانک، پیوندی برای رفتن به نسخهٔ عمومی می‌بینید. اگر درگاه اشغال است از `--port 8750` و نشانی `http://127.0.0.1:8750/` استفاده کنید. برای توقف کلیدهای `Ctrl+C` را بزنید.

## نصب و آزمون بدون دادهٔ واقعی

پس از نصب [uv](https://docs.astral.sh/uv/) دستورهای زیر را در پاورشل اجرا کنید. برای نصب اولیه به اینترنت یا بسته‌های ذخیره‌شده نیاز دارید.

```powershell
uv sync --frozen --python 3.12
$py = ".\.venv\Scripts\python.exe"
& $py -B -m unittest dashboard.test_backend.FilterTests
& $py -B -m unittest discover -s tests -p test_import_1404.py
```

در لینوکس و مک، پس از دستور اول به جای `& $py` از `.venv/bin/python` استفاده کنید. این شش آزمون فیلترها، محاسبات وزنی، درآمد ناموجود و ورود دادهٔ ساختگی را می‌سنجند.

## ورودی‌های نسخهٔ کامل

جداول را با دسترسی مجاز از [مرکز آمار ایران](https://amar.org.ir/statistical-information/statid/58341) و طبق ساختار [HBSIR](https://github.com/Iran-Open-Data/HBSIR) آماده کنید. دریافت کد به‌تنهایی این فایل‌ها را ایجاد نمی‌کند.

| دوره | ورودی مورد نیاز |
| --- | --- |
| ۱۳۹۰ تا ۱۴۰۳ | جدول‌های پاک‌سازی‌شدهٔ خانوار، اعضا، منابع درآمد و هزینه‌ها به الگوی `Data/HBSIR/4_cleaned/<year>_<table>.parquet` |
| ۱۳۹۰ تا ۱۳۹۵ | علاوه بر جدول‌های بالا، وزن‌های `Data/External_Data/hbsir_weights.parquet` |
| ۱۴۰۴ | خلاصهٔ `Data/HBSIR/4_cleaned/summary/1404.parquet` |

اگر برای سال ۱۴۰۴ دو فایل `Sum_U1404_New_HK.xls` و `Sum_R1404_New_HK.xls` دارید، آن‌ها را در `Data/HBSIR/summary/1404/` بگذارید و `& $py -B -m scripts.import_summary_1404` را اجرا کنید. [راهنمای ورود ۱۴۰۴](LOCAL_FA.md) روش کنترل را شرح می‌دهد.

## ساخت بانک‌ها و اجرای داشبورد

ابتدا سرویس محلی را متوقف و از بانک‌های قبلی نسخهٔ پشتیبان تهیه کنید. ساخت مجدد، بانک‌های قبلی را جایگزین می‌کند. در صورت خطا، پیش از رفتن به مرحلهٔ بعد علت را بررسی کنید. اگر حافظه محدود است مقدار `--workers` را ۱ بگذارید.

```powershell
& $py -B dashboard/build_data.py --years 1390-1404
& $py -B dashboard/build_items.py --workers 2
& $py -B dashboard/build_earnings.py
& $py -B -m unittest dashboard.test_backend dashboard.test_history dashboard.test_items dashboard.test_trends
& $py -B dashboard/backend.py --port 8741
```

پس از ساخت سه بانک در `Data/dashboard/`، [داشبورد](http://127.0.0.1:8741/) و [فهرست متغیرها](http://127.0.0.1:8741/api/catalog) را باز کنید. دفعات بعد فقط دستور آخر را اجرا کنید. اجرای مستقیم روی رایانه به نشانی محلی محدود است. پوشهٔ ریشهٔ مخزن یا داده‌ها را در وب منتشر نکنید.

## گزارش PDF و آزمون مرورگر

برای PDF باید Node.js و دو قلم دارای مجوز `IRNazanin.ttf` و `IRNazaninBold.ttf` را در اختیار داشته باشید. مسیر قلم‌ها را به پوشه‌ای خصوصی بیرون از مخزن تغییر دهید. سرویس را متوقف کنید و در همان پنجره اجرا کنید.

```powershell
uv pip install --python $py -r dashboard/requirements-print.txt
$env:HBSIR_PDF_FONTS = "C:\private\report-fonts"
& $py -B dashboard/build_report_micro.py --years 1390-1404 --workers 2
& $py -B dashboard/backend.py --port 8741
```

ورودی‌های گزارش، صف و فایل‌های خروجی را خصوصی نگه دارید. پس از اجرای دوبارهٔ `uv sync` ممکن است لازم باشد وابستگی‌های چاپ را دوباره نصب کنید.

برای کنترل چیدمان، در پنجرهٔ دیگری با Node.js، npm و مرورگر کروم نصب‌شده اجرا کنید.

```powershell
npm ci --prefix dashboard/qa
$env:DASHBOARD_URL = "http://127.0.0.1:8741/"
node dashboard/qa/filter-layout.cjs
```
