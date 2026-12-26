@echo off
cd /d "%~dp0"
set "CF=%LOCALAPPDATA%\cloudflared\cloudflared.exe"
if not exist "%CF%" (
  echo cloudflared topilmadi: %CF%
  pause
  exit /b 1
)
echo HTTPS manzil 5-10 soniyada chiqadi: https://...trycloudflare.com
echo Shu manzilni .env faylidagi WEBAPP_URL ga yozing.
echo Keyin start_server.bat va start_bot.bat ni qayta ishga tushiring.
"%CF%" tunnel --url http://127.0.0.1:8000 --no-autoupdate
pause
