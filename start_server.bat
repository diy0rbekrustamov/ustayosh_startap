@echo off
cd /d "%~dp0"
set "PY=%LOCALAPPDATA%\Python\bin\python.exe"
if not exist "%PY%" set "PY=python"
echo UstaYosh server ishga tushmoqda: http://127.0.0.1:8000
"%PY%" run_server.py
pause
