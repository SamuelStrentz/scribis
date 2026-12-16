# Reconstruit Scribis : installeur Windows (Tauri) + APK Android, puis les range dans livrables\ (dernière version seulement).
# Utilisation : clic droit sur ce fichier → « Exécuter avec PowerShell », ou .\maj.ps1 dans un terminal.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

function Step($label, [scriptblock]$cmd) {
    Write-Host "`n=== $label ===" -ForegroundColor Cyan
    & $cmd
    if ($LASTEXITCODE -ne 0) { Write-Host "Échec : $label" -ForegroundColor Red; Read-Host 'Entrée pour fermer'; exit 1 }
}

$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
# Gradle 8.14 ne fonctionne qu'avec Java 17 à 24 : on cherche un JDK compatible (21 de préférence)
# parmi les emplacements habituels, sans tenir compte d'un JAVA_HOME trop récent.
function Get-JavaMajor($dir) {
    $rel = Join-Path $dir 'release'
    if (-not (Test-Path (Join-Path $dir 'bin\java.exe')) -or -not (Test-Path $rel)) { return 0 }
    $m = Select-String -ErrorAction SilentlyContinue -Path $rel -Pattern 'JAVA_VERSION="(1\.)?(\d+)' | Select-Object -First 1
    if ($m) { return [int]$m.Matches[0].Groups[2].Value } else { return 0 }
}
$roots = @(
    'C:\Program Files\Java', 'C:\Program Files\Eclipse Adoptium', 'C:\Program Files\Microsoft',
    'C:\Program Files\Zulu', 'C:\Program Files\Amazon Corretto', 'C:\Program Files\BellSoft',
    "$env:USERPROFILE\.jdks", "$env:LOCALAPPDATA\Programs"
)
$candidates = @()
if ($env:SCRIBIS_JDK) { $candidates += $env:SCRIBIS_JDK }
if ($env:JAVA_HOME) { $candidates += $env:JAVA_HOME }
$candidates += 'C:\Program Files\Android\Android Studio\jbr', "$env:LOCALAPPDATA\Programs\Android Studio\jbr"
foreach ($r in $roots) { if (Test-Path $r) { $candidates += (Get-ChildItem $r -Directory -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName; Join-Path $_.FullName 'jbr' }) } }
$jdk = $candidates | Where-Object { $_ } | Select-Object -Unique |
    ForEach-Object { [pscustomobject]@{ Path = $_; Major = (Get-JavaMajor $_) } } |
    Where-Object { $_.Major -ge 17 -and $_.Major -le 24 } |
    Sort-Object @{ Expression = { [math]::Abs($_.Major - 21) } } | Select-Object -First 1
if (-not $jdk) {
    Write-Host "Aucun Java 17 à 24 trouvé. Indique le dossier de ton JDK 21 puis relance, par exemple :" -ForegroundColor Red
    Write-Host '  $env:SCRIBIS_JDK = "C:\Program Files\Java\jdk-21"' -ForegroundColor Yellow
    Read-Host 'Entrée pour fermer'; exit 1
}
$env:JAVA_HOME = $jdk.Path
Write-Host "Java utilisé pour Android : $($jdk.Path) (Java $($jdk.Major))" -ForegroundColor DarkGray
if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk" }

# Version PC (Tauri) : il faut Rust et les outils C++ de Visual Studio (gratuits, à installer une fois)
$cargo = Get-Command cargo -ErrorAction SilentlyContinue
if (-not $cargo -and (Test-Path "$env:USERPROFILE\.cargo\bin\cargo.exe")) { $env:Path = "$env:USERPROFILE\.cargo\bin;$env:Path"; $cargo = $true }
if (-not $cargo) {
    Write-Host "Rust n'est pas installé : la version PC ne peut pas être construite." -ForegroundColor Red
    Write-Host "  1. Installe « Build Tools for Visual Studio » avec « Développement Desktop en C++ » : https://visualstudio.microsoft.com/fr/visual-cpp-build-tools/" -ForegroundColor Yellow
    Write-Host "  2. Installe Rust : https://rustup.rs (rustup-init.exe, choix par défaut)" -ForegroundColor Yellow
    Write-Host "  3. Ferme et rouvre PowerShell, puis relance maj.ps1" -ForegroundColor Yellow
    Read-Host 'Entrée pour fermer'; exit 1
}

Step 'Dépendances' { npm.cmd install }

# Clé de signature des mises à jour : créée une seule fois sur ce PC, jamais dans le dépôt.
# Scribis n'installe une mise à jour que si elle est signée avec cette clé.
$keyDir = Join-Path $env:USERPROFILE '.tauri'
$keyPath = Join-Path $keyDir 'scribis-maj.key'
$mdpPath = Join-Path $keyDir 'scribis-maj.mdp'
# PowerShell ne sait pas transmettre un mot de passe vide (la variable disparaît, d'où la demande de mot de passe) :
# la clé a donc un mot de passe, tiré au hasard et rangé à côté d'elle. Rien à taper.
if (-not (Test-Path $keyPath) -or -not (Test-Path $mdpPath)) {
    New-Item -ItemType Directory -Force $keyDir | Out-Null
    $mdp = -join ((48..57) + (65..90) + (97..122) | Get-Random -Count 32 | ForEach-Object { [char]$_ })
    [IO.File]::WriteAllText($mdpPath, $mdp)
    Step 'Clé de signature des mises à jour (première fois)' { npx.cmd tauri signer generate --ci -f -p $mdp -w $keyPath }
    Write-Host "Clé créée : $keyPath (et son mot de passe : $mdpPath)" -ForegroundColor Yellow
    Write-Host "Garde une copie de ces deux fichiers en lieu sûr : sans eux, les prochaines versions ne pourront plus se mettre à jour toutes seules." -ForegroundColor Yellow
}
# la clé publique va dans la configuration (elle n'a rien de secret)
$pub = (Get-Content "$keyPath.pub" -Raw).Trim()
$confPath = (Resolve-Path 'src-tauri\tauri.conf.json').Path
$conf = [IO.File]::ReadAllText($confPath)
$newConf = [regex]::Replace($conf, '"pubkey":\s*"[^"]*"', ('"pubkey": "' + $pub + '"'))
if ($newConf -ne $conf) { [IO.File]::WriteAllText($confPath, $newConf, (New-Object Text.UTF8Encoding($false))) }
$env:TAURI_SIGNING_PRIVATE_KEY = (Get-Content $keyPath -Raw).Trim()
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = (Get-Content $mdpPath -Raw).Trim()

Step 'Version PC (installeur signé pour les mises à jour)' { npm.cmd run dist -- --config src-tauri/updater.conf.json }
Step 'Interface téléphone' { npm.cmd run mobile:build }
Step 'APK Android' { Push-Location android; .\gradlew.bat --stop | Out-Null; .\gradlew.bat assembleDebug; $code = $LASTEXITCODE; Pop-Location; $global:LASTEXITCODE = $code }

# Livrables (lus par le tableau de bord Isara et par les mises à jour) : seulement la version qui vient d'être construite.
# Tout l'ancien contenu du dossier est supprimé (anciens exe, apk, quel que soit leur nom).
New-Item -ItemType Directory -Force livrables | Out-Null
Get-ChildItem livrables -Force | Remove-Item -Recurse -Force
$setup = "src-tauri\target\release\bundle\nsis\Scribis_$($version)_x64-setup.exe"
Copy-Item $setup "livrables\Scribis-$version.exe" -Force
Copy-Item 'android\app\build\outputs\apk\debug\app-debug.apk' "livrables\Scribis-$version.apk" -Force
Get-ChildItem livrables -File | Unblock-File   # pas d'avertissement de Windows à l'ouverture

# latest.json : ce que lit Scribis au démarrage pour proposer la mise à jour
$sig = (Get-Content "$setup.sig" -Raw).Trim()
$changelog = [IO.File]::ReadAllText((Resolve-Path 'CHANGELOG.md').Path)
$section = [regex]::Match($changelog, '(?ms)^## ' + [regex]::Escape($version) + ' .*?(?=^## |\z)')
$notes = if ($section.Success) { $section.Value.Trim() } else { '' }
$base = 'https://raw.githubusercontent.com/SamuelStrentz/scribis/main/livrables'
$latest = [ordered]@{
    version   = $version
    notes     = $notes
    pub_date  = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
    platforms = [ordered]@{ 'windows-x86_64' = [ordered]@{ signature = $sig; url = "$base/Scribis-$version.exe" } }
    android   = [ordered]@{ version = $version; url = "$base/Scribis-$version.apk" }
}
[IO.File]::WriteAllText((Join-Path $PSScriptRoot 'livrables\latest.json'), ($latest | ConvertTo-Json -Depth 5), (New-Object Text.UTF8Encoding($false)))

Write-Host "`nTerminé : livrables\Scribis-$version.exe, livrables\Scribis-$version.apk et livrables\latest.json" -ForegroundColor Green
Write-Host "Publie-les avec GitHub Desktop (commit + push) : Scribis proposera alors la mise à jour au démarrage." -ForegroundColor Green
explorer.exe livrables
