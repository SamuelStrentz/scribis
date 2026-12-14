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
Step 'Version PC (installeur)' { npm.cmd run dist }
Step 'Interface téléphone' { npm.cmd run mobile:build }
Step 'APK Android' { Push-Location android; .\gradlew.bat --stop | Out-Null; .\gradlew.bat assembleDebug; $code = $LASTEXITCODE; Pop-Location; $global:LASTEXITCODE = $code }

# Livrables (lus par le tableau de bord Isara) : uniquement la dernière version de chaque type
New-Item -ItemType Directory -Force livrables | Out-Null
Get-ChildItem livrables -File | Where-Object { $_.Name -like 'Scribis-*.exe' -or $_.Name -like 'Scribis-*.apk' } | Remove-Item -Force
Copy-Item "src-tauri\target\release\bundle\nsis\Scribis_$($version)_x64-setup.exe" "livrables\Scribis-$version.exe" -Force
Copy-Item 'android\app\build\outputs\apk\debug\app-debug.apk' "livrables\Scribis-$version.apk" -Force
Write-Host "`nTerminé : livrables\Scribis-$version.exe et livrables\Scribis-$version.apk" -ForegroundColor Green
explorer.exe livrables
