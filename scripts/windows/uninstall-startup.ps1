<#
  Stops My Logbook and removes the automatic start.
    powershell -ExecutionPolicy Bypass -File scripts\windows\uninstall-startup.ps1 [-Port 3000]
#>
param([int]$Port = 3000)

$taskName = 'My Logbook'
if (Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue) {
  Stop-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
  Write-Host 'Removed the "My Logbook" startup task.'
} else {
  Write-Host 'No "My Logbook" startup task was found.'
}

# Stopping the task can leave the Node server running: stop whatever node process serves the port
$pids = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique
foreach ($id in $pids) {
  $p = Get-CimInstance Win32_Process -Filter "ProcessId=$id"
  if ($p -and $p.Name -eq 'node.exe') {
    $parent = Get-CimInstance Win32_Process -Filter "ProcessId=$($p.ParentProcessId)"
    Stop-Process -Id $id -Force -ErrorAction SilentlyContinue
    if ($parent -and $parent.Name -eq 'node.exe') { Stop-Process -Id $parent.ProcessId -Force -ErrorAction SilentlyContinue }
    Write-Host "Stopped the server on port $Port."
  }
}
