<#
.SYNOPSIS
  Installs LumenWall Native Windows WorkerW Desktop Engine into %LOCALAPPDATA%\LumenWall,
  registers HKCU\Software\Microsoft\Windows\CurrentVersion\Run startup persistence,
  and launches the local companion bridge on http://127.0.0.1:47890.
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

if ($Uninstall) {
  if (Test-Path $EngineDest) {
    $py = Get-Command python -ErrorAction SilentlyContinue
    if ($py) {
      & $py.Source $EngineDest --stop --port $Port | Out-Null
    }
  }
  if (Get-ItemProperty -Path $RunKey -Name $RunName -ErrorAction SilentlyContinue) {
    Remove-ItemProperty -Path $RunKey -Name $RunName
  }
  Write-Host "LumenWall startup entry removed." -ForegroundColor Yellow
  exit 0
}

$Python = Get-Command python -ErrorAction SilentlyContinue
if (-not $Python) {
  Write-Error "Python 3.10+ is required on PATH. Download from https://www.python.org/downloads/"
  exit 1
}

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

$SafeUrl = $WallpaperUrl -replace '"', '\"'
$StartupCmd = '"' + $Python.Source + '" "' + $EngineDest + '" --bridge --port ' + $Port + ' --url "' + $SafeUrl + '"'
Set-ItemProperty -Path $RunKey -Name $RunName -Value $StartupCmd

Start-Process -FilePath $Python.Source `
  -ArgumentList @($EngineDest, '--bridge', '--port', "$Port", '--url', $WallpaperUrl) `
  -WindowStyle Hidden

Write-Host "LumenWall installed to $InstallDir" -ForegroundColor Cyan
Write-Host "Local companion bridge started on http://127.0.0.1:$Port" -ForegroundColor Green
