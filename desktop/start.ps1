# Opens Nyabagam in its own window, like an installed app.
#
# Starts the diary's server in the background if it is not already running,
# then opens the diary in an app window (Edge or Chrome with no tabs or address
# bar). Run by the "Nyabagam" shortcut that desktop\install.ps1 makes; nothing
# here needs VS Code or a terminal left open.
#
# The server listens on 127.0.0.1 only, so the diary is reachable from this PC
# and from nothing else on the network.

param([int]$Port = 3017)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$url = "http://127.0.0.1:$Port/"

function Show-Problem([string]$message) {
  Add-Type -AssemblyName PresentationFramework
  [System.Windows.MessageBox]::Show($message, 'Nyabagam', 'OK', 'Warning') | Out-Null
}

function Test-Running {
  $client = New-Object System.Net.Sockets.TcpClient
  try { $client.Connect('127.0.0.1', $Port); return $true } catch { return $false } finally { $client.Dispose() }
}

function Open-Window {
  $browsers = @(
    "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
    "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
  )
  $browser = $browsers | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
  if ($browser) {
    Start-Process -FilePath $browser -ArgumentList "--app=$url"
  } else {
    # No Edge or Chrome: an ordinary browser tab still works.
    Start-Process $url
  }
}

if (-not (Test-Running)) {
  $node = (Get-Command node -ErrorAction SilentlyContinue).Source
  if (-not $node) {
    Show-Problem 'Node.js was not found. Install Node 22 or newer from nodejs.org, then open Nyabagam again.'
    exit 1
  }

  $next = Join-Path $root 'node_modules\next\dist\bin\next'
  if (-not (Test-Path $next)) {
    Show-Problem "Nyabagam is not set up yet. Run desktop\install.ps1 in $root first."
    exit 1
  }

  # Rebuilt when the code is newer than the last build, so a `git pull` is
  # picked up the next time the app opens without anyone remembering to build.
  $buildId = Join-Path $root '.next\BUILD_ID'
  $stale = -not (Test-Path $buildId)
  if (-not $stale) {
    $built = (Get-Item $buildId).LastWriteTime
    $sources = @(
      (Join-Path $root 'src'),
      (Join-Path $root 'package.json'),
      (Join-Path $root 'next.config.ts')
    )
    $newer = Get-ChildItem -Path $sources -Recurse -File |
      Where-Object { $_.LastWriteTime -gt $built } |
      Select-Object -First 1
    $stale = [bool]$newer
  }

  $env:NEXT_TELEMETRY_DISABLED = '1'

  if ($stale) {
    # In a window of its own: a build takes a minute or two, and a shortcut
    # that shows nothing for that long looks broken.
    $build = Start-Process -FilePath $node -ArgumentList "`"$next`" build" `
      -WorkingDirectory $root -PassThru -Wait
    if ($build.ExitCode -ne 0) {
      Show-Problem 'Building Nyabagam failed. Run "npm run build" in the project folder to see why.'
      exit 1
    }
  }

  $logs = Join-Path $root '.data'
  New-Item -ItemType Directory -Force -Path $logs | Out-Null

  # `next start` from the project folder, not the standalone server: the diary,
  # the index and .env.local are all found relative to this folder, and the
  # standalone server moves itself into .next\standalone before it reads any
  # of them. Next prints a warning about this pairing; the server it starts is
  # the same one.
  Start-Process -FilePath $node `
    -ArgumentList "`"$next`" start -p $Port -H 127.0.0.1" `
    -WorkingDirectory $root -WindowStyle Hidden `
    -RedirectStandardOutput (Join-Path $logs 'desktop.log') `
    -RedirectStandardError (Join-Path $logs 'desktop-error.log')

  $deadline = (Get-Date).AddSeconds(60)
  while (-not (Test-Running)) {
    if ((Get-Date) -gt $deadline) {
      Show-Problem "Nyabagam's server did not start. See .data\desktop-error.log in $root."
      exit 1
    }
    Start-Sleep -Milliseconds 300
  }
}

Open-Window
