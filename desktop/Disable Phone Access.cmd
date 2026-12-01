@echo off
setlocal
cd /d "%~dp0"
"runtime\node.exe" "desktop\setup-phone.mjs" --disable
pause
