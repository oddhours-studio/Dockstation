@echo off
setlocal
where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: Node.js ^(v20+^) is required to run Dockstation.
  echo Download it from https://nodejs.org/ and re-run start.bat.
  pause
  exit /b 1
)
node "%~dp0setup.mjs" %*
if errorlevel 1 (
  echo.
  echo Setup failed. See dockstation-install.log for details.
  pause
  exit /b 1
)
