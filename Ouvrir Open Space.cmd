@echo off
chcp 65001 >nul
title Open Space
cd /d "%~dp0"
start "" http://localhost:4848
node serveur.mjs
if errorlevel 1 timeout /t 4 >nul
