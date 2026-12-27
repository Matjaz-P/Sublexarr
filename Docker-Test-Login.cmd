@echo off
setlocal
cd /d "%~dp0"
echo Sublexarr test username is admin
echo Initial password (unless changed in Settings)
docker compose -f compose.yaml -f compose.build.yaml -f compose.local.yaml exec -T sublexarr cat /config/initial-password
if not errorlevel 1 start "" "http://127.0.0.1:6768/settings/providers/translation"
pause
