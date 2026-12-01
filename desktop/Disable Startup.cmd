@echo off
setlocal
cd /d "%~dp0"
"runtime\node.exe" "desktop\startup.mjs" --disable
pause
