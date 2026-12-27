@echo off
cd /d "%~dp0"
dotnet publish OpenSpace.csproj -c Release -o "..\Open Space" || exit /b 1
for /f "delims=" %%i in ('node -p "process.execPath"') do copy /y "%%i" "..\Open Space\moteur\node.exe" >nul & if exist "%%~dpiLICENSE" copy /y "%%~dpiLICENSE" "..\Open Space\licences\Node.js.txt" >nul
