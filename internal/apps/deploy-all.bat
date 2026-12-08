@echo off
rem Double-click to push every app's Apps Script backend to Google and deploy a new version.
rem Extra words are passed on, e.g. "deploy-all.bat --dry-run" or "deploy-all.bat status". See deploy-all.ps1.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0deploy-all.ps1" %*
echo.
pause
