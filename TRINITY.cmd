@echo off
rem TRINITY на этом компьютере: двойной щелчок — сайт откроется по адресу http://localhost:8000
chcp 65001 >nul
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-local.ps1" -SkipFrontend
if errorlevel 1 pause
