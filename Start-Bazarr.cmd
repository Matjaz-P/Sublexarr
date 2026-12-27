@echo off
setlocal
if not defined OMP_THREAD_LIMIT set OMP_THREAD_LIMIT=1
cd /d "%~dp0"
if not exist "venv\Scripts\python.exe" goto setup
if not exist "frontend\build\index.html" goto setup
echo Sublexarr will be available at http://127.0.0.1:6767
"venv\Scripts\python.exe" bazarr.py --no-update
if errorlevel 1 pause
exit /b

:setup
echo Follow the Windows setup instructions in AI-SUBTITLES.md first.
pause
exit /b 1
