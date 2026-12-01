@echo off
setlocal
cd /d "%~dp0"
"runtime\node.exe" "desktop\pc-server.mjs" --open
if errorlevel 1 pause
