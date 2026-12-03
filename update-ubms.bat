@echo off
REM Downloads the latest uBMS from GitHub for the branch this folder is on (beta or main).
REM Run by start-ubms.bat before the server starts; can also be double-clicked on its own.
REM It never overwrites your own edits: if a tracked file was changed here, it skips the update.
REM One ( ) block, so this file can be replaced by the update while it runs.
setlocal EnableDelayedExpansion
cd /d "%~dp0"
(
  set "BRANCH="
  set "DIRTY="
  where git >nul 2>nul
  if errorlevel 1 (
    echo [update] Git is not installed - starting the version you have.
  ) else if not exist ".git" (
    echo [update] This folder is not a git copy - starting the version you have.
  ) else (
    for /f "delims=" %%b in ('git rev-parse --abbrev-ref HEAD') do set "BRANCH=%%b"
    for /f "delims=" %%s in ('git status --porcelain --untracked-files=no') do set "DIRTY=1"
    if /i not "!BRANCH!"=="beta" if /i not "!BRANCH!"=="main" (
      echo [update] This folder is on branch "!BRANCH!", not beta or main - not updating.
      set "BRANCH="
    )
    if defined BRANCH if defined DIRTY (
      echo [update] Some uBMS files were changed on this computer - not updating, so nothing of yours is lost.
      echo [update] Run "git status" in this folder to see which files.
      set "BRANCH="
    )
    if defined BRANCH (
      echo [update] Getting the latest uBMS ^(!BRANCH!^)...
      git pull --ff-only origin !BRANCH!
      if errorlevel 1 (
        echo [update] Could not update ^(no internet, or the copies have split^) - starting the version you have.
      ) else (
        for /f "delims=" %%v in ('git log -1 --format^="%%h %%s"') do echo [update] Now on: %%v
      )
    )
  )
  endlocal
  exit /b 0
)
