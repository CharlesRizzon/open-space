@echo off
cd /d "%~dp0"
node moteur.mjs || exit /b 1
dotnet publish OpenSpace.csproj -c Release -o "..\Open Space" || exit /b 1
