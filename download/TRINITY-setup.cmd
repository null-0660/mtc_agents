@echo off
chcp 65001 >nul
title TRINITY setup
rem Установщик TRINITY: скачивает и запускает install.ps1 из репозитория команды.
powershell -NoProfile -ExecutionPolicy Bypass -Command "[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; iex (irm 'https://raw.githubusercontent.com/null-0660/mtc_agents/frontend/public/download/install.ps1')"
if errorlevel 1 pause
