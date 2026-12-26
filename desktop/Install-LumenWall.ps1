<#
.SYNOPSIS
  Installs LumenWall Native Windows 10/11 (24H2/25H2) GPU Wallpaper Engine v2.0
  into %LOCALAPPDATA%\LumenWall, stops any legacy Edge wallpaper popup,
  registers HKCU\Software\Microsoft\Windows\CurrentVersion\Run startup persistence,
  and launches the frameless click-through GPU engine silently behind desktop icons.
#>
param(
  [string]$WallpaperUrl = "https://lumenwall-studio.vercel.app/?wallpaper=1&shader=obsidian-prism",
  [int]$Port = 47890,
  [switch]$Uninstall
)

$ErrorActionPreference = 'Stop'
$InstallDir = Join-Path $env:LOCALAPPDATA 'LumenWall'
$EngineDest = Join-Path $InstallDir 'lumenwall_engine.py'
$RunKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$RunName = 'LumenWallEngine'

function Stop-ExistingLumenWall {
  param([int]$BridgePort)
  if (Test-Path $EngineDest) {
    $py = Get-Command python -ErrorAction SilentlyContinue
    if ($py) {
      & $py.Source $EngineDest --stop --port $BridgePort 2>$null | Out-Null
    }
  }
  # Terminate any stale Edge --app LumenWall popup window from v1.0
  Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
    Where-Object {
      ($_.Name -match '^msedge\.exe$' -and $_.CommandLine -match 'LumenWall\\edge-profile') -or
      ($_.Name -match '^pythonw?\.exe$' -and $_.CommandLine -match 'lumenwall_engine\.py')
    } |
    ForEach-Object {
      Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
    }
  Start-Sleep -Milliseconds 400
}

if ($Uninstall) {
  Stop-ExistingLumenWall -BridgePort $Port
  if (Get-ItemProperty -Path $RunKey -Name $RunName -ErrorAction SilentlyContinue) {
    Remove-ItemProperty -Path $RunKey -Name $RunName
  }
  Write-Host "LumenWall stopped and startup entry removed." -ForegroundColor Yellow
  exit 0
}

$Python = Get-Command python -ErrorAction SilentlyContinue
if (-not $Python) {
  Write-Error "Python 3.10+ is required on PATH. Download from https://www.python.org/downloads/"
  exit 1
}

# Always resolve pythonw.exe beside the selected python.exe so dependencies match runtime
$SiblingPythonw = Join-Path (Split-Path $Python.Source -Parent) 'pythonw.exe'
$Runner = if (Test-Path $SiblingPythonw) { $SiblingPythonw } else { $Python.Source }

Stop-ExistingLumenWall -BridgePort $Port

New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null
$SourceEngine = Join-Path $PSScriptRoot 'lumenwall_engine.py'
if (-not (Test-Path $SourceEngine)) {
  Write-Error "Missing lumenwall_engine.py next to Install-LumenWall.ps1."
  exit 1
}
Copy-Item -Path $SourceEngine -Destination $EngineDest -Force

if ($WallpaperUrl -notmatch '^https?://') {
  Write-Error "WallpaperUrl must use http:// or https:// scheme."
  exit 1
}

$MissingPkgs = @()
$hasPyQt6 = & $Python.Source -c "import importlib.util; ok = importlib.util.find_spec('PyQt6') is not None and importlib.util.find_spec('PyQt6.QtOpenGLWidgets') is not None; print(int(ok))" 2>$null
if ($hasPyQt6 -ne '1') { $MissingPkgs += 'PyQt6' }

$hasCv2 = & $Python.Source -c "import importlib.util; print(int(importlib.util.find_spec('cv2') is not None))" 2>$null
if ($hasCv2 -ne '1') { $MissingPkgs += 'opencv-python-headless' }

if ($MissingPkgs.Count -gt 0) {
  Write-Host "Installing required native packages ($($MissingPkgs -join ', '))..." -ForegroundColor Yellow
  & $Python.Source -m pip install --quiet @MissingPkgs
  if ($LASTEXITCODE -ne 0) {
    Write-Error "Failed to install required Python dependencies ($($MissingPkgs -join ', ')). Pip exited with code $LASTEXITCODE."
    exit $LASTEXITCODE
  }
}

$SafeUrl = $WallpaperUrl -replace '"', '\"'
$StartupCmd = '"' + $Runner + '" "' + $EngineDest + '" --bridge --port ' + $Port + ' --url "' + $SafeUrl + '"'
Set-ItemProperty -Path $RunKey -Name $RunName -Value $StartupCmd

Start-Process -FilePath $Runner `
  -ArgumentList @($EngineDest, '--bridge', '--port', "$Port", '--url', $WallpaperUrl) `
  -WindowStyle Hidden

Write-Host "LumenWall v2.0 Native GPU Engine installed to $InstallDir" -ForegroundColor Cyan
Write-Host "Wallpaper fused behind desktop icons | Bridge: http://127.0.0.1:$Port" -ForegroundColor Green
