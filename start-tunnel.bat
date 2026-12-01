@echo off
REM Gives uBMS a temporary https:// address so phones and customers can reach it
REM from outside the office. Needs cloudflared:  winget install Cloudflare.cloudflared
REM Start start-ubms.bat first. The address is printed below (https://....trycloudflare.com).
REM A quick tunnel address changes every time; see README for a fixed address.
where cloudflared >nul 2>nul
if errorlevel 1 (
  echo cloudflared is not installed. Run:  winget install Cloudflare.cloudflared
  pause
  exit /b 1
)
cloudflared tunnel --url http://localhost:8080
pause
