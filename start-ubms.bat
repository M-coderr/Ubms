@echo off
REM Starts the uBMS server. Keep this window open while people use uBMS.
REM It first downloads the latest uBMS (update-ubms.bat), then starts the server.
REM To get a new version: close this window and double-click start-ubms.bat again.
REM Everything is inside one ( ) block so Windows reads it all before running;
REM the update may replace this file while it runs.
cd /d "%~dp0"
(
  call "%~dp0update-ubms.bat"
  where node >nul 2>nul
  if errorlevel 1 (
    echo Node.js is not installed. Download the LTS version from https://nodejs.org and run this again.
    pause
    exit /b 1
  )
  node --disable-warning=ExperimentalWarning server\index.js
  pause
  exit /b 0
)
