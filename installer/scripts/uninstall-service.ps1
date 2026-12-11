param(
    [Parameter(Mandatory = $true)][string]$NssmPath
)

$ErrorActionPreference = 'SilentlyContinue'
$serviceName = 'HRIS-Backend'

$svc = Get-Service -Name $serviceName -ErrorAction SilentlyContinue
if ($svc) {
    Write-Host "Removing $serviceName service..."
    if (Test-Path $NssmPath) {
        & $NssmPath stop $serviceName 2>&1 | Out-Null
    } else {
        # Fallback when nssm.exe is already gone (e.g. files removed first).
        & sc.exe stop $serviceName 2>&1 | Out-Null
    }
    Start-Sleep -Seconds 2
    if (Test-Path $NssmPath) {
        & $NssmPath remove $serviceName confirm 2>&1 | Out-Null
    } else {
        & sc.exe delete $serviceName 2>&1 | Out-Null
    }

    # Wait for the service to disappear.
    $deadline = (Get-Date).AddSeconds(20)
    while ((Get-Date) -lt $deadline) {
        if (-not (Get-Service -Name $serviceName -ErrorAction SilentlyContinue)) { break }
        Start-Sleep -Seconds 1
    }
}

# Stop the desktop window last. It is the same executable as the service, so
# this must happen after the service is gone (NSSM would otherwise restart it
# and keep the files locked). Its close handler shows a confirmation dialog
# that would block setup from replacing the executable during an upgrade.
Get-Process -Name 'DOTr HRIS' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue

if (Get-Service -Name $serviceName -ErrorAction SilentlyContinue) {
    Write-Host "ERROR: $serviceName is still registered. Stop it in Services and retry."
    exit 1
}

Write-Host "HRIS-Backend service removed (if present)."
