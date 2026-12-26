<#
.SYNOPSIS
  Installs LumenWall v3.0 Dual-Layer Windows 10/11 (24H2/25H2) Wallpaper Engine
  AND Standalone Desktop Studio App into %LOCALAPPDATA%\LumenWall,
  creates Desktop & Start Menu shortcuts, backs up the original OS wallpaper,
  replaces the actual Windows OS wallpaper via SPI_SETDESKWALLPAPER,
  and launches the WS_EX_LAYERED live GPU wallpaper behind desktop icons.
#>
param(
  [string]$WallpaperUrl = "https://lumenwall-studio.vercel.app/?wallpaper=1&shader=obsidian-prism",
  [int]$Port = 47890,
  [switch]$Uninstall
)

$ErrorActionPreference = 'Stop'
$InstallDir = Join-Path $env:LOCALAPPDATA 'LumenWall'
$EngineDest = Join-Path $InstallDir 'lumenwall_engine.py'
$AppDest = Join-Path $InstallDir 'lumenwall_app.py'
$RunKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$RunName = 'LumenWallEngine'
$DesktopLink = Join-Path ([Environment]::GetFolderPath('Desktop')) 'LumenWall Studio.lnk'
$StartMenuLink = Join-Path ([Environment]::GetFolderPath('Programs')) 'LumenWall Studio.lnk'

function Stop-ExistingLumenWall {
  param([int]$BridgePort)
  if (Test-Path $EngineDest) {
    $py = Get-Command python -ErrorAction SilentlyContinue
    if ($py) {
      & $py.Source $EngineDest --stop --port $BridgePort 2>$null | Out-Null
    }
  }
  Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
    Where-Object {
      ($_.Name -match '^msedge\.exe$' -and $_.CommandLine -match 'LumenWall\\edge-profile') -or
      ($_.Name -match '^pythonw?\.exe$' -and $_.CommandLine -match 'lumenwall_(engine|app)\.py')
    } |
    ForEach-Object {
      Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
    }
  Start-Sleep -Milliseconds 400
}

if ($Uninstall) {
  $py = Get-Command python -ErrorAction SilentlyContinue
  if ($py -and (Test-Path $EngineDest)) {
    & $py.Source $EngineDest --restore-wallpaper 2>$null | Out-Null
  }
  Stop-ExistingLumenWall -BridgePort $Port
  if (Get-ItemProperty -Path $RunKey -Name $RunName -ErrorAction SilentlyContinue) {
    Remove-ItemProperty -Path $RunKey -Name $RunName
  }
  Remove-Item -Path $DesktopLink, $StartMenuLink -Force -ErrorAction SilentlyContinue
  Write-Host "LumenWall uninstalled, shortcuts removed, and original wallpaper restored." -ForegroundColor Yellow
  exit 0
}

$Python = Get-Command python -ErrorAction SilentlyContinue
if (-not $Python) {
  Write-Error "Python 3.10+ is required on PATH. Download from https://www.python.org/downloads/"
  exit 1
}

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

$SourceApp = Join-Path $PSScriptRoot 'lumenwall_app.py'
if (Test-Path $SourceApp) {
  Copy-Item -Path $SourceApp -Destination $AppDest -Force
}

if ($WallpaperUrl -notmatch '^https?://') {
  Write-Error "WallpaperUrl must use http:// or https:// scheme."
  exit 1
}

$MissingPkgs = @()
$hasPyQt6 = & $Python.Source -c "import importlib.util; ok = importlib.util.find_spec('PyQt6') is not None and importlib.util.find_spec('PyQt6.QtWidgets') is not None; print(int(ok))" 2>$null
if ($hasPyQt6 -ne '1') { $MissingPkgs += 'PyQt6' }

$hasCv2 = & $Python.Source -c "import importlib.util; print(int(importlib.util.find_spec('cv2') is not None))" 2>$null
if ($hasCv2 -ne '1') { $MissingPkgs += 'opencv-python-headless' }

$hasPil = & $Python.Source -c "import importlib.util; print(int(importlib.util.find_spec('PIL') is not None))" 2>$null
if ($hasPil -ne '1') { $MissingPkgs += 'Pillow' }

if ($MissingPkgs.Count -gt 0) {
  Write-Host "Installing required native packages ($($MissingPkgs -join ', '))..." -ForegroundColor Yellow
  & $Python.Source -m pip install --quiet @MissingPkgs
  if ($LASTEXITCODE -ne 0) {
    Write-Error "Failed to install required Python dependencies ($($MissingPkgs -join ', ')). Pip exited with code $LASTEXITCODE."
    exit $LASTEXITCODE
  }
}

# Create Desktop & Start Menu shortcuts to the Standalone LumenWall Studio App
if (Test-Path $AppDest) {
  $wsh = New-Object -ComObject WScript.Shell
  foreach ($lnkPath in @($DesktopLink, $StartMenuLink)) {
    $sc = $wsh.CreateShortcut($lnkPath)
    $sc.TargetPath = $Runner
    $sc.Arguments = "`"$AppDest`" --port $Port"
    $sc.WorkingDirectory = $InstallDir
    $sc.Description = "LumenWall Studio v3.0 — Native Desktop Live Wallpaper"
    $sc.Save()
  }
}

$SafeUrl = $WallpaperUrl -replace '"', '\"'
$StartupCmd = '"' + $Runner + '" "' + $EngineDest + '" --bridge --port ' + $Port + ' --url "' + $SafeUrl + '"'
Set-ItemProperty -Path $RunKey -Name $RunName -Value $StartupCmd

$Launched = $false
try {
  $wmiResult = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
    CommandLine      = $StartupCmd
    CurrentDirectory = $InstallDir
  } -ErrorAction Stop
  if ($wmiResult -and $wmiResult.ReturnValue -eq 0 -and $wmiResult.ProcessId) {
    $Launched = $true
    Write-Host "Detached engine launched via WMI (PID $($wmiResult.ProcessId))" -ForegroundColor Gray
  }
} catch {
  Write-Warning "WMI detached launch unavailable ($($_.Exception.Message)); falling back to Start-Process."
}

if (-not $Launched) {
  Start-Process -FilePath $Runner `
    -ArgumentList @($EngineDest, '--bridge', '--port', "$Port", '--url', $WallpaperUrl) `
    -WorkingDirectory $InstallDir `
    -WindowStyle Hidden
}

Write-Host "LumenWall v3.0 installed to $InstallDir" -ForegroundColor Cyan
Write-Host "OS wallpaper replaced + WS_EX_LAYERED live motion active | Bridge: http://127.0.0.1:$Port" -ForegroundColor Green
Write-Host "Desktop shortcut created: $DesktopLink" -ForegroundColor Green
