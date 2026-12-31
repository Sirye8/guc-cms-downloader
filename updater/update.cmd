@echo off
rem Double-click to get the latest version from GitHub. The work happens in update.ps1.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0update.ps1" %*
if errorlevel 1 (echo. & echo The update did not finish.)
if "%~1"=="" pause
