@echo off
setlocal EnableDelayedExpansion
cd /d "%~dp0"
title Push Gia Pha Updates to GitHub (origin/main)

echo ============================================================
echo   1-Click Git Commit ^& Push to origin/main
echo ============================================================
echo.

where git >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Git is not installed or not in PATH.
  pause
  exit /b 1
)

echo [1/4] Verifying TypeScript ^& production build...
call npm run build
if errorlevel 1 (
  echo.
  echo [ERROR] Build failed. Push aborted to protect the live site.
  pause
  exit /b 1
)

echo.
echo [2/4] Staging code and data files (excluding raw data/)...
git add -A
git reset -q -- "raw data/"

git diff --cached --quiet
if errorlevel 1 (
  set "COMMIT_MSG=%~1"
  if "!COMMIT_MSG!"=="" (
    for /f "tokens=1-3 delims=/ " %%a in ('date /t') do set "TODAY=%%a-%%b-%%c"
    for /f "tokens=1-2 delims=: " %%a in ('time /t') do set "NOW=%%a:%%b"
    set "COMMIT_MSG=Update Gia Pha (!TODAY! !NOW!)"
  )
  echo [3/4] Committing staged changes: !COMMIT_MSG!
  git commit -m "!COMMIT_MSG!"
  if errorlevel 1 (
    echo [ERROR] git commit failed.
    pause
    exit /b 1
  )
) else (
  echo [3/4] No new file changes to commit. Checking for unpushed commits...
)

echo.
echo [4/4] Pushing to origin/main...
git push origin main
if errorlevel 1 (
  echo.
  echo [ERROR] git push failed. Check your network or Git credentials.
  pause
  exit /b 1
)

echo.
echo ============================================================
echo   SUCCESS: Changes pushed to origin/main!
echo   GitHub Pages will update automatically in ~1 minute.
echo ============================================================
pause
