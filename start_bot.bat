@echo off
cd /d "%~dp0"
set "PY=%LOCALAPPDATA%\Python\bin\python.exe"
if not exist "%PY%" set "PY=python"
echo UstaYosh bot ishga tushmoqda (long polling). To'xtatish: Ctrl+C
"%PY%" bot.py
pause
