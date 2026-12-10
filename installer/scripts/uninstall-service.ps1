param(
    [Parameter(Mandatory = $true)][string]$NssmPath
)

$ErrorActionPreference = 'SilentlyContinue'
$serviceName = 'HRIS-Backend'

$svc = Get-Service -Name $serviceName -ErrorAction SilentlyContinue
if (-not $svc) {
    Write-Host "HRIS-Backend service not present; nothing to remove."
    exit 0
}

if (Test-Path $NssmPath) {
    & $NssmPath stop $serviceName 2>&1 | Out-Null
    Start-Sleep -Seconds 2
    & $NssmPath remove $serviceName confirm 2>&1 | Out-Null
} else {
    # Fallback when nssm.exe is already gone (e.g. files removed first).
    & sc.exe stop $serviceName 2>&1 | Out-Null
    Start-Sleep -Seconds 2
    & sc.exe delete $serviceName 2>&1 | Out-Null
}

# Wait for the service to disappear.
$deadline = (Get-Date).AddSeconds(20)
while ((Get-Date) -lt $deadline) {
    $svc = Get-Service -Name $serviceName -ErrorAction SilentlyContinue
    if (-not $svc) { break }
    Start-Sleep -Seconds 1
}

Write-Host "HRIS-Backend service removed (if present)."
