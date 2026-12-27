<div align="center">

# Iran Household Budget

[**Live dashboard**](https://hbsir.khordad.site/)　·　[**فارسی**](README.md)　·　[Download ZIP](https://github.com/Poor-smile/Iran-Household-Budget/archive/refs/heads/main.zip)　·　[Contribute](CONTRIBUTING.md#english)　·　[What changed in 1.1.0](CHANGELOG.md)

[![Python 3.12](https://img.shields.io/badge/Python-3.12-276087)](SETUP.md) [![Code license MIT](https://img.shields.io/badge/Code-MIT-00675e)](LICENSE) [![Survey waves](https://img.shields.io/badge/Solar_Hijri-1390–1404-b45328)](dashboard/README.md)

**When households spend more on an item, are they bringing home more of it?**

[![Home view with national trends, spending composition and report shortcuts](docs/images/home.png)](https://hbsir.khordad.site/)

**31 provinces**　·　**15 survey waves**　·　**Urban and rural areas**　·　**Current and constant prices**

</div>

Explore Iran’s Household Expenditure and Income Survey through a Persian, right-to-left web interface. Compare years, provinces, expenditure deciles and individual goods, then share a link that preserves your selection. All year labels use the Solar Hijri calendar.

## Try a question

[In rural Iran, which grew faster between 1403 and 1404?](https://hbsir.khordad.site/trends.html?items=income,net&years=1403,1404&areas=Rural&split=item&basis=household&metric=cost&style=bar)

| Weighted annual mean per rural household | Growth at current prices |
| --- | ---: |
| Income | 47.52% |
| Net expenditure | 52.32% |

Net expenditure grew **4.80 percentage points** faster than income. To explore purchasing power, [repeat the comparison at constant 1404 prices](https://hbsir.khordad.site/trends.html?items=income,net&years=1403,1404&areas=Rural&split=item&basis=household&metric=cost&style=bar&price=1404). The adjustment uses the national CPI, which can differ from rural inflation.

| [National trends](https://hbsir.khordad.site/trends.html?items=income,net&years=1394,1395,1396,1397,1398,1399,1400,1401,1402,1403&split=item&price=1404&style=area) | [Provincial income map](https://hbsir.khordad.site/trends.html?items=income&style=map&frame=1403&years=1394,1395,1396,1397,1398,1399,1400,1401,1402,1403&price=1404) |
|:---:|:---:|
| [![Time series for income and net expenditure](docs/images/trends.png)](docs/images/trends.png) | [![Provincial map in dark mode](docs/images/map.png)](docs/images/map.png) |
| Mean annual household income and net expenditure, 1394–1403 at 1404 prices | Mean annual household income by province, 1403 at 1404 prices |

<sub>Map boundaries © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) · [Source notes](NOTICE.md)</sub>

All seven views and the 145-entry report catalogue run on Dashkit. [About](https://hbsir.khordad.site/?about=intro) · [Version history](https://hbsir.khordad.site/?about=changelog) · [Build a dashboard](framework/README.md) · [Preview the guided tour](docs/images/tour.png)

[![Six changes in household budgets and meat purchases](docs/images/combined.png)](https://hbsir.khordad.site/combined.html?items=c11211&years=1394,1395,1396,1397,1398,1399,1400,1401,1402,1403&price=1404)

## Explore the dashboard

| View | What you can do |
| --- | --- |
| [Trends](https://hbsir.khordad.site/trends.html) | Select individual goods or custom categories, animate a provincial map and export a chart or CSV. |
| [Combined analysis](https://hbsir.khordad.site/combined.html) | Read income, total expenditure, budget share, quantity, item spending and unit value together. Find changes with a common pattern across provinces and deciles. |
| [Basket changes](https://hbsir.khordad.site/shifts.html) | Find where two baskets moved in opposite directions and by how much. Opposing trends alone cannot establish substitution. |
| [Budget breakdown](https://hbsir.khordad.site/overview) | Compare income sources, expenditure categories, rankings, years and deciles in charts and tables. |
| [Inflation](https://hbsir.khordad.site/inflation.html) | Inspect monthly, year-on-year and annual inflation alongside the national CPI. |
| [Management reports](https://hbsir.khordad.site/reports.html) | Choose a template, select inputs, queue a report and download the PDF when ready. |

## Run a local preview

[Download and extract the ZIP](https://github.com/Poor-smile/Iran-Household-Budget/archive/refs/heads/main.zip) or clone the project.

```sh
git clone https://github.com/Poor-smile/Iran-Household-Budget.git
cd Iran-Household-Budget
```

From the project directory, run the following command using Python 3.12. The preview uses only the standard library. On some systems use `python3`.

```sh
python scripts/preview.py
```

Open [Home](http://127.0.0.1:8741/) or [Inflation](http://127.0.0.1:8741/inflation.html). Both use the bundled public aggregates. Press `Ctrl+C` to stop.

**Full analytics** require authorized survey inputs. Follow [Setup and testing](SETUP.md) for the frozen environment, database builds, PDF dependencies and browser checks. The repository excludes household records, databases and proprietary report fonts.

## How it works

1. Python builders use [HBSIR](https://github.com/Iran-Open-Data/HBSIR) tables to prepare three local SQLite databases grouped by year, urban or rural area, province and decile.
2. The Python service combines weighted totals for the requested population. Household means divide by the sum of valid household weights. Per capita figures divide by the corresponding weighted member count. National net expenditure deciles are calculated separately for urban and rural households.
3. The browser renders aggregates. Cells with fewer than five households are suppressed. Cells with 5–29 carry a warning. Source monetary values are annual rials. CPI adjustment leaves quantities and shares unchanged.

**Coverage** spans 1,074 distinct expenditure codes during 1390–1403. For 194 codes the survey records quantities acquired in kilograms. Availability varies by year. Food acquired can differ from food eaten. The 1404 wave contains summary figures only. Detailed item comparisons end in 1403.

[Methods in Persian](dashboard/README.md) · [1404 import notes](LOCAL_FA.md) · [CPI sources](team/cpi-economics.md)

## Credits and contributions

Dashboard by Ali Akhoundi and [Poor-smile](https://poorsmile.ir/). Thanks to the [Sharif Governance and Policy Think Tank](https://gptt.ir/) and [Mohammad Amin Alavian](https://github.com/m-amin-alavian) for HBSIR. Survey data come from the [Statistical Centre of Iran](https://amar.org.ir/statistical-information/statid/58341).

Read the [contribution guide](CONTRIBUTING.md#english) before opening an issue or pull request. Share synthetic examples or safe aggregates only.

The code is available under the [MIT license](LICENSE). See [third-party notices](NOTICE.md) for maps, fonts, icons and statistics.
