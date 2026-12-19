@echo off
setlocal
pushd "%~dp0.."
if not exist ".venv\Scripts\python.exe" (
  echo Missing Python environment. Run uv sync --frozen --python 3.12 from the repository root.
  pause
  exit /b 1
)
for %%F in (survey earnings items) do if not exist "Data\dashboard\%%F.sqlite" (
  echo Missing %%F.sqlite. See dashboard/README.md for the offline build.
  pause
  exit /b 1
)
echo Local dashboard: http://127.0.0.1:8741/
".venv\Scripts\python.exe" dashboard\backend.py --port 8741
if errorlevel 1 pause
popd
