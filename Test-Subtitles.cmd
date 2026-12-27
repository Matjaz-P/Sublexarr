@echo off
setlocal
cd /d "%~dp0"
if not exist ".env.gemini" "venv\Scripts\python.exe" try_subtitles.py --prepare
findstr /r /c:"^GEMINI_API_KEY=." ".env.gemini" >nul
if errorlevel 1 (
    echo Add the Google AI Studio key after GEMINI_API_KEY=, save and close Notepad.
    start "" /wait notepad.exe "%~dp0.env.gemini"
)
"venv\Scripts\python.exe" try_subtitles.py
if exist "subtitle-samples\Review.html" start "" "subtitle-samples\Review.html"
pause
