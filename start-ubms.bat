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
  REM Stop a uBMS server that is still running from before on the same port, so the new one can start.
  REM Only a node "server\index.js" or PowerShell "server.ps1" process is stopped; other programs are left alone.
  powershell -NoProfile -ExecutionPolicy Bypass -Command "$port = if ($env:PORT) { [int]$env:PORT } else { 8080 }; foreach ($c in @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)) { $p = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $c.OwningProcess); if ($p -and ($p.CommandLine -like '*server\index.js*' -or $p.CommandLine -like '*server.ps1*')) { Write-Host ('[start] Stopping the uBMS server that was already running (process ' + $p.ProcessId + ')...'); $parent = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $p.ParentProcessId); if ($parent -and $parent.CommandLine -like '*server\index.js*') { Stop-Process -Id $parent.ProcessId -Force -ErrorAction SilentlyContinue }; Stop-Process -Id $p.ProcessId -Force; Start-Sleep -Milliseconds 800 } }"
  node --disable-warning=ExperimentalWarning server\index.js
  pause
  exit /b 0
)
