# Copie l'app dans les programmes de l'utilisateur, pose un raccourci sur le Bureau et installe la dictee.
$ErrorActionPreference = 'Stop'
$source = Join-Path (Split-Path $PSScriptRoot) 'Open Space'
$cible = Join-Path $env:LOCALAPPDATA 'Programs\Open Space'
if (Get-Process -Name 'Open Space' -ErrorAction SilentlyContinue) { Write-Host 'ECHEC : ferme Open Space puis relance.'; exit 1 }
New-Item -ItemType Directory -Force $cible | Out-Null
Copy-Item (Join-Path $source '*') $cible -Recurse -Force
# Windows garde l'ancienne image d'une icone tant que son fichier porte le meme nom : celui-ci change avec le dessin.
$dessin = Join-Path $PSScriptRoot 'icone.ico'
$icone = Join-Path $cible ('icone-' + (Get-FileHash $dessin).Hash.Substring(0, 8) + '.ico')
Get-ChildItem $cible -Filter 'icone-*.ico' | Where-Object FullName -ne $icone | Remove-Item
Copy-Item $dessin $icone -Force
$shell = New-Object -ComObject WScript.Shell
$lien = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Open Space.lnk'
$r = $shell.CreateShortcut($lien)
$r.TargetPath = Join-Path $cible 'Open Space.exe'
$r.WorkingDirectory = $cible
$r.Description = 'Tes agents Claude et Codex au bureau'
$r.IconLocation = "$icone,0"
$r.Save()
$epingle = Join-Path $env:APPDATA 'Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar\Open Space.lnk'
if (Test-Path $epingle) { $e = $shell.CreateShortcut($epingle); $e.IconLocation = "$icone,0"; $e.Save() }
Write-Host "INSTALLE $cible"
Write-Host "RACCOURCI $lien"
# La dictee en dernier : si elle echoue ou si on l'arrete, l'app est deja installee.
& (Join-Path $cible 'moteur\node.exe') (Join-Path $cible 'moteur\dictee.mjs') installer
exit 0
