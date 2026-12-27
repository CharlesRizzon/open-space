@echo off
rem Ouvre la copie d essai a cote de la vraie app, avec ses propres reglages
if not exist "%~dp0Open Space Rust\Open Space.exe" echo Fabrique-la d abord : app\construire.cmd rust & pause & exit /b 1
set "BUREAU_DONNEES=%~dp0Open Space Rust - reglages"
if not exist "%BUREAU_DONNEES%" mkdir "%BUREAU_DONNEES%"
rem Sans l accueil, qui telecharge la dictee (2,4 Go) des l ouverture
if not exist "%BUREAU_DONNEES%\taches.json" >"%BUREAU_DONNEES%\taches.json" echo {"accueilVu":true}
start "" "%~dp0Open Space Rust\Open Space.exe"
