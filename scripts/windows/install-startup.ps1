<#
  Makes My Logbook start automatically, using Windows Task Scheduler.

  At login (default - simplest, no password needed):
    powershell -ExecutionPolicy Bypass -File scripts\windows\install-startup.ps1

  At boot, before anyone logs in (asks for your Windows password once; run PowerShell as Administrator):
    powershell -ExecutionPolicy Bypass -File scripts\windows\install-startup.ps1 -AtBoot

  Options: -Port 3000   -StartNow:$false (only register, don't start it now)
           -UpdateMinutes 0   (no automatic updates: use this on a development PC, where an update
                               would discard uncommitted changes)
           -AllowSubnet 192.168.1.0/24   (only this computer and that network can connect)
  The app also updates itself from GitHub every 15 minutes when this folder is a git clone (see start-logbook.ps1).
  Remove it again with uninstall-startup.ps1.
#>
param(
  [switch]$AtBoot,
  [int]$Port = 3000,
  [bool]$StartNow = $true,
  [int]$UpdateMinutes = 15,
  [ValidatePattern('^$|^\d{1,3}(\.\d{1,3}){3}/\d{1,2}$')][string]$AllowSubnet = ''
)

$ErrorActionPreference = 'Stop'
$taskName = 'My Logbook'
$script = Join-Path $PSScriptRoot 'start-logbook.ps1'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$user = "$env:USERDOMAIN\$env:USERNAME"

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host 'Node.js is not installed (or not on PATH). Install Node.js LTS from https://nodejs.org first.' -ForegroundColor Red
  exit 1
}

$extra = "-UpdateMinutes $UpdateMinutes"
if ($AllowSubnet) { $extra += " -AllowSubnet $AllowSubnet" }

# conhost --headless runs PowerShell with no window at all. "-WindowStyle Hidden" alone is not enough
# on Windows 11, where Windows Terminal opens the window and ignores that flag.
$action = New-ScheduledTaskAction -Execute 'conhost.exe' `
  -Argument "--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$script`" -Port $Port $extra" `
  -WorkingDirectory $root

$settings = New-ScheduledTaskSettingsSet `
  -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -ExecutionTimeLimit ([TimeSpan]::Zero) `
  -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) `
  -MultipleInstances IgnoreNew -StartWhenAvailable

if (Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue) {
  Stop-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
}

if ($AtBoot) {
  # Runs as you, whether or not you are logged in. Windows needs your password to do that.
  $trigger = New-ScheduledTaskTrigger -AtStartup
  $cred = Get-Credential -UserName $user -Message 'Your Windows password, so My Logbook can start before you log in'
  Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings `
    -User $cred.UserName -Password $cred.GetNetworkCredential().Password -RunLevel Limited `
    -Description 'Starts the My Logbook note app at boot' | Out-Null
  Write-Host "Registered: My Logbook starts at boot (runs as $($cred.UserName))." -ForegroundColor Green
} else {
  $trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
  $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
  Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings `
    -Principal $principal -Description 'Starts the My Logbook note app when you log in' | Out-Null
  Write-Host "Registered: My Logbook starts when $user logs in." -ForegroundColor Green
}

if ($StartNow) {
  Start-ScheduledTask -TaskName $taskName
  Write-Host "Starting now. The first start builds the app and can take a few minutes."
  Write-Host "Then open http://localhost:$Port  (progress: $root\logs\logbook.log)"
}
