<#
  Starts My Logbook in production mode, keeps it running, and keeps it up to date from GitHub.
  Used by the scheduled task that install-startup.ps1 creates; you can also run it by hand.

    powershell -ExecutionPolicy Bypass -File scripts\windows\start-logbook.ps1 [-Port 3000] [-Rebuild] [-UpdateMinutes 15] [-Branch main] [-AllowSubnet 192.168.1.0/24]

  -Rebuild        build the app again before starting
  -UpdateMinutes  how often to check GitHub for a new version (0 = never). When there is one it
                  downloads it, rebuilds and restarts. If the new version fails to build it goes
                  back to the previous version and keeps that running.
  -Branch         the branch to follow (default: main)
  -AllowSubnet    only accept connections from this computer and this IPv4 subnet (default: no restriction)

  Logs: logs\logbook.log (start-ups, updates, builds) and logs\server.log (the running server).
  Your notes (notes\), settings (.settings\) and backups (backups\) are not in git, so updates never touch them.
#>
param(
  [int]$Port = 3000,
  [switch]$Rebuild,
  [int]$UpdateMinutes = 15,
  [string]$Branch = 'main',
  [ValidatePattern('^$|^\d{1,3}(\.\d{1,3}){3}/\d{1,2}$')][string]$AllowSubnet = ''
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
Set-Location $root

$logDir = Join-Path $root 'logs'
New-Item -ItemType Directory -Force $logDir | Out-Null
$log = Join-Path $logDir 'logbook.log'
$serverLog = Join-Path $logDir 'server.log'

# Keep the logs from growing forever: roll them over at 5 MB (only here, before anything holds them open)
foreach ($f in @($log, $serverLog)) {
  if ((Test-Path $f) -and (Get-Item $f).Length -gt 5MB) {
    Move-Item -Force $f ($f -replace '\.log$', '.previous.log')
  }
}

function Write-Log([string]$msg) {
  try { "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] $msg" | Out-File -FilePath $log -Append -Encoding utf8 } catch {}
}

# Runs a command line through cmd, appending its output to logbook.log; returns the exit code
function Invoke-Logged([string]$commandLine) {
  & cmd /c "$commandLine >> `"$log`" 2>&1"
  return $LASTEXITCODE
}

# Runs git and returns its trimmed output ($null if it fails)
function Get-Git([string]$arguments) {
  $out = & cmd /c "git $arguments 2>nul"
  if ($LASTEXITCODE -ne 0) { return $null }
  return ($out | Out-String).Trim()
}

$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) {
  Write-Log 'Node.js was not found on PATH. Install Node.js LTS from https://nodejs.org and try again.'
  exit 1
}

$hasGit = (Test-Path (Join-Path $root '.git')) -and [bool](Get-Command git -ErrorAction SilentlyContinue)
if ($UpdateMinutes -gt 0 -and -not $hasGit) {
  Write-Log 'Automatic updates are off: this folder is not a git clone (or Git is not installed).'
}
# Never let git wait for a password prompt nobody can see: fail and try again next time instead
$env:GIT_TERMINAL_PROMPT = '0'
$env:GCM_INTERACTIVE = 'never'

function Install-Packages {
  Write-Log 'Installing packages (npm ci)...'
  return (Invoke-Logged 'npm ci') -eq 0
}

function Build-App {
  Write-Log 'Building the app (next build)...'
  $ok = (Invoke-Logged "`"$node`" node_modules\next\dist\bin\next build") -eq 0
  Write-Log $(if ($ok) { 'Build finished.' } else { 'Build failed - see the lines above.' })
  return $ok
}

# ---- the server, run as a background child process so this script can check for updates meanwhile ----
$server = $null
$preload = ''
if ($AllowSubnet) {
  $env:LOGBOOK_ALLOW_SUBNET = $AllowSubnet
  $preload = "--require `"$(Join-Path $PSScriptRoot 'allow-subnet.cjs')`" "
}

function Start-Server {
  Write-Log "Starting My Logbook on http://localhost:$Port"
  $script:server = Start-Process -FilePath 'cmd.exe' -WindowStyle Hidden -PassThru -WorkingDirectory $root `
    -ArgumentList '/c', "`"`"$node`" ${preload}node_modules\next\dist\bin\next start -p $Port >> `"$serverLog`" 2>&1`""
  $null = $script:server.Handle   # keep the handle so ExitCode can be read later
}

function Stop-Server {
  if ($script:server -and -not $script:server.HasExited) {
    Write-Log 'Stopping the server...'
    & cmd /c "taskkill /T /F /PID $($script:server.Id) >nul 2>&1"
    try { $script:server.WaitForExit(15000) | Out-Null } catch {}
  }
  $script:server = $null
}

# A server left over from an earlier run (e.g. the task was stopped) would hold the port: stop it.
# Only "next start" servers are stopped, never a "next dev" development server.
function Stop-LeftoverServer {
  $pids = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique
  foreach ($id in $pids) {
    $p = Get-CimInstance Win32_Process -Filter "ProcessId=$id"
    if ($p -and $p.Name -eq 'node.exe' -and $p.CommandLine -match 'next' -and $p.CommandLine -match '\bstart\b') {
      Write-Log "Stopping a leftover server on port $Port (process $id)."
      & cmd /c "taskkill /T /F /PID $id >nul 2>&1"
    }
  }
}

# ---- updates from GitHub ----
$badCommit = $null      # a version that failed to build; not tried again until something newer arrives
$failedBuildAt = $null  # the commit whose build failed at start-up, so we don't rebuild it every 30 seconds

# Returns the commit to update to, or $null when already up to date (or GitHub can't be reached)
function Find-Update {
  if ((Invoke-Logged "git fetch --quiet origin $Branch") -ne 0) {
    Write-Log 'Could not reach GitHub to check for updates (offline, or not signed in). Will try again later.'
    return $null
  }
  $head = Get-Git 'rev-parse HEAD'
  $target = Get-Git "rev-parse origin/$Branch"
  if (-not $target -or $target -eq $head -or $target -eq $script:badCommit) { return $null }
  return $target
}

function Update-App([string]$target) {
  $old = Get-Git 'rev-parse HEAD'
  Write-Log "Updating from $($old.Substring(0, 7)) to $($target.Substring(0, 7))..."
  Invoke-Logged "git log --oneline $old..$target" | Out-Null
  Stop-Server

  Invoke-Logged "git reset --hard $target" | Out-Null
  & cmd /c "git diff --quiet $old $target -- package-lock.json"
  $packagesChanged = $LASTEXITCODE -ne 0

  $ok = $true
  if ($packagesChanged) { $ok = Install-Packages }
  if ($ok) { $ok = Build-App }
  if ($ok) { Write-Log 'Update installed.'; return }

  # The new version doesn't build: go back to the one that worked
  Write-Log "The new version failed - going back to $($old.Substring(0, 7)). It will not be tried again; push a fix to update."
  $script:badCommit = $target
  Invoke-Logged "git reset --hard $old" | Out-Null
  if ($packagesChanged) { Install-Packages | Out-Null }
  Build-App | Out-Null
}

# ---- main loop ----
Write-Log "My Logbook launcher started (port $Port, checking for updates every $UpdateMinutes min)."
Stop-LeftoverServer
$forceBuild = [bool]$Rebuild
$nextCheck = Get-Date   # check for an update straight away, before the first start

while ($true) {
  if ($hasGit -and $UpdateMinutes -gt 0 -and (Get-Date) -ge $nextCheck) {
    $nextCheck = (Get-Date).AddMinutes($UpdateMinutes)
    $target = Find-Update
    if ($target) { Update-App $target; $forceBuild = $false; $failedBuildAt = $null }
  }

  if (-not $server -or $server.HasExited) {
    if ($server) {
      Write-Log "Server exited with code $($server.ExitCode) - restarting."
      $server = $null
    }

    # First run, or node_modules / the build is missing
    if (-not (Test-Path (Join-Path $root 'node_modules\next'))) { Install-Packages | Out-Null }
    $head = if ($hasGit) { Get-Git 'rev-parse HEAD' } else { 'local' }
    if (($forceBuild -or -not (Test-Path (Join-Path $root '.next\BUILD_ID'))) -and $failedBuildAt -ne $head) {
      if (Build-App) { $forceBuild = $false } else { $failedBuildAt = $head }
    }

    # With no build (it failed), there is nothing to run: wait for a fixed version from GitHub
    if (Test-Path (Join-Path $root '.next\BUILD_ID')) { Start-Server }
  }

  Start-Sleep -Seconds 30
}
