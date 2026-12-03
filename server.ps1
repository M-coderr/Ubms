# uBMS now runs on Node.js (server/index.js) with a database, logins and roles.
# This script is kept so the old command still works:
#   powershell -ExecutionPolicy Bypass -File server.ps1
param([int]$Port = 8080)
Set-Location $PSScriptRoot
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host "Node.js is not installed. Download the LTS version from https://nodejs.org and run this again." -ForegroundColor Red
    exit 1
}
$env:PORT = "$Port"
node --disable-warning=ExperimentalWarning server/index.js
