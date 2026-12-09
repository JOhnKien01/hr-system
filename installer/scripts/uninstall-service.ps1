param(
    [Parameter(Mandatory = $true)][string]$NssmPath
)
$ErrorActionPreference = 'SilentlyContinue'
$serviceName = 'HRIS-Backend'
$svc = Get-Service -Name $serviceName -ErrorAction SilentlyContinue
if ($svc) {
    & $NssmPath stop $serviceName 2>&1 | Out-Null
    Start-Sleep -Seconds 2
    & $NssmPath remove $serviceName confirm 2>&1 | Out-Null
}
Write-Host "HRIS-Backend service removed (if present)."