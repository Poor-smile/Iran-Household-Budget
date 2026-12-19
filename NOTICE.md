# منابع و مجوزها · Attribution and licenses

مجوز MIT کد پروژه، مجوز استفاده از همهٔ داده‌ها و دارایی‌های دیگر را تعیین نمی‌کند. حقوق هر منبع را جداگانه بررسی کنید. قلم‌های اختصاصی گزارش و داده‌های خانوار در این مخزن قرار ندارند.

## Code

- Dashboard by علی آخوندی and [حسین پوراسمعیل](https://poorsmile.ir/). Thanks to [اندیشکدهٔ حکمرانی شریف](https://gptt.ir/).
- The bundled `src/hbsir` package and its metadata are adapted from [Iran-Open-Data/HBSIR at 4f30e65](https://github.com/Iran-Open-Data/HBSIR/tree/4f30e65b7216697d298cab5c232c329e1d3f4893), copyright © 2023 M. Amin Alavian. This distribution adds local support for the 1404 summary. The upstream copyright and [MIT terms](LICENSE) are retained. The dashboard is maintained separately.

## Data and assets

- Household statistics are aggregates from the [Statistical Centre of Iran](https://amar.org.ir/statistical-information/statid/58341). See the [method notes](dashboard/README.md) and [CPI sources](team/cpi-economics.md). The national index series uses the [Iran Data Hub](https://irdatahub.com/cpi/groups/) workbook. Further monthly release references are in [the CPI builder](scripts/build_cpi.py). The MIT license for the code does not grant rights to the underlying surveys.
- Province geometry © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), via [iran-geojson](https://github.com/hosseinhabibi2004/iran-geojson). Local adaptations simplify shared edges and use SCI province codes. See [source notes](dashboard/public/map-source.txt) and the [geometry repository’s GPL text](dashboard/public/map-license.txt). Map screenshots use the same geometry.
- [Vazirmatn](https://github.com/rastikerdar/vazirmatn) © The Vazirmatn Project Authors, [SIL Open Font License 1.1](dashboard/public/OFL.txt).
- Google [Material Symbols](https://github.com/google/material-design-icons) are bundled as an SVG subset under [Apache License 2.0](dashboard/public/material-symbols-license.txt).
- PDF generation uses separately licensed IRNazanin faces supplied by the operator. They are excluded from this repository.
