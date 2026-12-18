# Sets Nyabagam up to open like an installed Windows app.
#
#   powershell -ExecutionPolicy Bypass -File desktop\install.ps1
#
# Installs the dependencies if they are missing, builds the app, and adds a
# "Nyabagam" shortcut to the desktop and the Start menu, plus "Stop Nyabagam"
# in the Start menu. Run it again any time; it only replaces its own shortcuts.
#
#   powershell -ExecutionPolicy Bypass -File desktop\install.ps1 -Remove
#
# takes the shortcuts away again. Your diary is never touched by either.

param([switch]$Remove)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

$desktop = [Environment]::GetFolderPath('Desktop')
$startMenu = Join-Path ([Environment]::GetFolderPath('Programs')) 'Nyabagam'
$shortcuts = @(
  (Join-Path $desktop 'Nyabagam.lnk'),
  (Join-Path $startMenu 'Nyabagam.lnk'),
  (Join-Path $startMenu 'Stop Nyabagam.lnk')
)

if ($Remove) {
  foreach ($path in $shortcuts) { Remove-Item -LiteralPath $path -ErrorAction SilentlyContinue }
  Remove-Item -LiteralPath $startMenu -ErrorAction SilentlyContinue
  Write-Host 'Shortcuts removed. Your diary and the project folder are untouched.'
  exit 0
}

# Node 22.5 is the first with node:sqlite, which the diary's index is read through.
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) { throw 'Node.js was not found. Install Node 22 or newer from nodejs.org and run this again.' }
$version = [version]((& node -v).TrimStart('v'))
if ($version -lt [version]'22.5.0') { throw "Node $version is too old. Nyabagam needs Node 22.5 or newer." }

Push-Location $root
try {
  if (-not (Test-Path 'node_modules')) {
    Write-Host 'Installing dependencies...'
    & npm install
    if ($LASTEXITCODE -ne 0) { throw 'npm install failed.' }
  }

  # Stopped first, so the build is not fighting a running server for .next.
  & (Join-Path $PSScriptRoot 'stop.ps1')

  Write-Host 'Building...'
  $env:NEXT_TELEMETRY_DISABLED = '1'
  & npm run build
  if ($LASTEXITCODE -ne 0) { throw 'The build failed.' }

  if (-not (Test-Path '.env.local')) {
    Write-Warning 'No .env.local yet. Copy .env.example to .env.local and add your Gemini key to summarise and transcribe. Writing works without it.'
  }
} finally {
  Pop-Location
}

# A headless console host runs the script with no window flashing up. It ships
# with Windows 10 and 11.
$conhost = Join-Path $env:SystemRoot 'System32\conhost.exe'
$powershell = Join-Path $PSHOME 'powershell.exe'
$icon = Join-Path $root 'src\app\favicon.ico'

function New-Shortcut([string]$path, [string]$script, [string]$description) {
  New-Item -ItemType Directory -Force -Path (Split-Path $path) | Out-Null
  $shell = New-Object -ComObject WScript.Shell
  $link = $shell.CreateShortcut($path)
  $link.TargetPath = $conhost
  $link.Arguments = "--headless `"$powershell`" -NoProfile -ExecutionPolicy Bypass -File `"$script`""
  $link.WorkingDirectory = $root
  $link.IconLocation = "$icon,0"
  $link.Description = $description
  $link.Save()
}

$start = Join-Path $PSScriptRoot 'start.ps1'
$stop = Join-Path $PSScriptRoot 'stop.ps1'
New-Shortcut $shortcuts[0] $start 'Open your diary'
New-Shortcut $shortcuts[1] $start 'Open your diary'
New-Shortcut $shortcuts[2] $stop "Stop Nyabagam's background server"

Write-Host ''
Write-Host 'Done. Open Nyabagam from the desktop or the Start menu.'
Write-Host 'Pin it to the taskbar from the Start menu if you like.'
