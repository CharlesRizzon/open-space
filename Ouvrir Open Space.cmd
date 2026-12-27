@echo off
chcp 65001 >nul
title Open Space
cd /d "%~dp0moteur"
if not exist target\release\moteur.exe cargo build --release || (pause & exit /b 1)
start "" http://localhost:4848
target\release\moteur.exe
if errorlevel 1 timeout /t 4 >nul
