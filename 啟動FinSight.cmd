@echo off
setlocal
cd /d "%~dp0"
if exist "env\Scripts\python.exe" goto install
where py >nul 2>&1
if errorlevel 1 goto nopy
py -3 -m venv env
if errorlevel 1 goto fail
:install
"env\Scripts\python.exe" -m pip install --disable-pip-version-check -r requirements.txt
if errorlevel 1 goto fail
"env\Scripts\python.exe" -m streamlit run app.py --server.address 127.0.0.1
if errorlevel 1 goto fail
exit /b 0
:nopy
echo Install Python 3.12 for Windows with the Python launcher, then run again.
:fail
pause
exit /b 1
