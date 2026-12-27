@echo off
cd /d "%~dp0"
if /i "%~1"=="rust" goto rust
dotnet publish OpenSpace.csproj -c Release -o "..\Open Space" || exit /b 1
for /f "delims=" %%i in ('node -p "process.execPath"') do copy /y "%%i" "..\Open Space\moteur\node.exe" >nul & if exist "%%~dpiLICENSE" copy /y "%%~dpiLICENSE" "..\Open Space\licences\Node.js.txt" >nul
exit /b

:rust
rem Copie d'essai avec le moteur en Rust, a cote de l'autre
where cargo >nul 2>nul || set "PATH=%USERPROFILE%\.cargo\bin;%PATH%"
cargo build --release -p moteur --manifest-path ..\moteur\Cargo.toml || exit /b 1
dotnet publish OpenSpace.csproj -c Release -p:Rust=true -p:IntermediateOutputPath=obj\rust\ -p:OutputPath=bin\rust\ -o "..\Open Space Rust" || exit /b 1
