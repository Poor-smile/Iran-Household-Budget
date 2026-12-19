# Running the dashboard locally

[فارسی](SETUP.fa.md) · [Overview](README.en.md)

Use a terminal in the repository root. Examples use PowerShell. All years refer to the Solar Hijri calendar. The repository includes public assets and selected aggregate snapshots. Survey records, private databases and licensed PDF fonts stay outside Git.

## 1. Explore without survey files

With Python 3.12 installed, serve only the public directory.

```powershell
python scripts/preview.py
```

Open [Home](http://127.0.0.1:8741/home.html) or [Inflation](http://127.0.0.1:8741/inflation.html). These pages read the included `home-data.json` and `cpi.json`. The root opens Home. Database views link to the hosted dashboard. For a different port, append --port 8750 and change the browser URL accordingly. Stop the preview with Ctrl+C before reusing port 8741. For the complete interface without a local dataset, use the [hosted dashboard](https://hbsir.khordad.site/).

## 2. Install the project and run six offline checks

Install [uv](https://docs.astral.sh/uv/). The frozen lock file installs the editable HBSIR package and its survey-processing dependencies, including BSSIR, pandas, NumPy, PyArrow and openpyxl. Initial package installation needs access to a package index or a populated cache.

```powershell
uv sync --frozen --python 3.12
$py = ".\.venv\Scripts\python.exe"
& $py -B -m unittest dashboard.test_backend.FilterTests
& $py -B -m unittest discover -s tests -p test_import_1404.py
```

On macOS or Linux use `.venv/bin/python` in place of `& $py`. The two suites exercise filters, weighting, missing income and synthetic survey imports. Neither needs the survey archives.

## 3. Prepare the private inputs for a full rebuild

Use authorized data from the [Statistical Centre of Iran](https://amar.org.ir/statistical-information/statid/58341) and the [HBSIR](https://github.com/Iran-Open-Data/HBSIR) cleaning conventions. The builders operate offline and fail if required tables are missing. Cloning the code does not download the survey.

| Period | Required files relative to the repository root |
| --- | --- |
| 1390–1403 | The cleaned HBSIR base tables under `Data/HBSIR/4_cleaned/`, named `<year>_<table>.parquet`. Include household information, household members, income sources and all expenditure tables for each wave. |
| 1390–1395 | Also supply `Data/External_Data/hbsir_weights.parquet` for waves whose weights come from the external table. |
| 1404 | Supply `Data/HBSIR/4_cleaned/summary/1404.parquet`, or import the urban and rural workbooks as described below. |

To build the 1404 summary, extract `Sum_U1404_New_HK.xls` and `Sum_R1404_New_HK.xls` into `Data/HBSIR/summary/1404/` and run the following command once.

```powershell
& $py -B -m scripts.import_summary_1404
```

The summary contains household totals and broad categories. Item-level series stop at 1403. The separate detailed importer does not automatically extend item coverage. A 1404 summary alone cannot reproduce the full dashboard.

## 4. Build and start the analytics service

Stop any running local backend first. A full rebuild replaces the local databases. Back up existing outputs and stop at the first error. Use one worker on memory-constrained machines.

```powershell
& $py -B dashboard/build_data.py --years 1390-1404
& $py -B dashboard/build_items.py --workers 2
& $py -B dashboard/build_earnings.py
& $py -B -m unittest dashboard.test_backend dashboard.test_history dashboard.test_items dashboard.test_trends
& $py -B dashboard/backend.py --port 8741
```

The builders create `survey.sqlite`, `items.sqlite` and `earnings.sqlite` under `Data/dashboard/`. The builder for the survey defaults to just two years, so keep the explicit year range. The item and earnings builders assume their full historical ranges.

Open [the dashboard](http://127.0.0.1:8741/), [the catalog](http://127.0.0.1:8741/api/catalog) or [a sample energy query](http://127.0.0.1:8741/api/trends?items=energy&years=1403). On subsequent starts, run only the backend command. To refresh the included home snapshot after rebuilding, run `& $py -B scripts/build_home_data.py` and review the public aggregate output before committing it.

## 5. Optional PDF reports

Install Node.js with `node` on PATH (tested with Node 24) and supply licensed copies of `IRNazanin.ttf` and `IRNazaninBold.ttf` in a private directory. Replace the example path below. The renderer uses Node.js built-ins, Typst and pypdf. Some reports additionally need the private report inputs. Stop the backend, then run in one terminal.

```powershell
uv pip install --python $py -r dashboard/requirements-print.txt
$env:HBSIR_PDF_FONTS = "C:\private\report-fonts"
& $py -B dashboard/build_report_micro.py --years 1390-1404 --workers 2
& $py -B dashboard/backend.py --port 8741
```

Keep `Data/dashboard/report_micro/`, the report queue and generated files private. A fresh exact `uv sync` can remove the additional print packages. Reinstall them after syncing if necessary.

## 6. Optional browser checks

With the backend running, use Node.js, npm and Google Chrome in a second terminal.

```powershell
npm ci --prefix dashboard/qa
$env:DASHBOARD_URL = "http://127.0.0.1:8741/"
node dashboard/qa/filter-layout.cjs
```

Only serve the application on loopback for local development. Never serve the repository root, the private data directory or the font directory over HTTP.
