param(
    [Parameter(Mandatory = $true)][string]$AppDir,
    [Parameter(Mandatory = $true)][string]$NssmPath,
    [Parameter(Mandatory = $true)][string]$EnvFile,
    [Parameter(Mandatory = $true)][string]$LogsDir,
    [int]$Port = 5000
)

$ErrorActionPreference = 'Stop'

if (-not (Test-Path $LogsDir)) { New-Item -ItemType Directory -Path $LogsDir -Force | Out-Null }
Start-Transcript -Path (Join-Path $LogsDir 'install-service.log') -Append | Out-Null
if (-not (Test-Path $EnvFile)) { throw "Env file not found: $EnvFile" }
if (-not (Test-Path $NssmPath)) { throw "NSSM not found: $NssmPath" }

$serviceName = 'HRIS-Backend'
$backendExe = Join-Path $AppDir 'DOTr HRIS.exe'
if (-not (Test-Path $backendExe)) { throw "Backend executable not found: $backendExe" }

# Remove any previous service first.
$existing = Get-Service -Name $serviceName -ErrorAction SilentlyContinue
if ($existing) {
    & $NssmPath stop $serviceName 2>&1 | Out-Null
    & $NssmPath remove $serviceName confirm 2>&1 | Out-Null
    Start-Sleep -Seconds 2
}

& $NssmPath install $serviceName $backendExe "resources\backend\server.js" | Out-Null
if ($LASTEXITCODE -ne 0) { throw "nssm install failed (exit $LASTEXITCODE)." }
& $NssmPath set $serviceName AppDirectory $AppDir | Out-Null
& $NssmPath set $serviceName AppEnvironmentExtra "ELECTRON_RUN_AS_NODE=1" "ENV_FILE=$EnvFile" | Out-Null
& $NssmPath set $serviceName AppStdout (Join-Path $LogsDir 'backend-out.log') | Out-Null
& $NssmPath set $serviceName AppStderr (Join-Path $LogsDir 'backend-err.log') | Out-Null
& $NssmPath set $serviceName AppRotateFiles 1 | Out-Null
& $NssmPath set $serviceName AppRotateBytes 10485760 | Out-Null
& $NssmPath set $serviceName Start SERVICE_AUTO_START | Out-Null
& $NssmPath set $serviceName AppRestartDelay 5000 | Out-Null
& $NssmPath set $serviceName AppThrottle 10000 | Out-Null

# Dependency on first MySQL service if present.
$mysqlSvc = Get-Service -Name 'MySQL*' -ErrorAction SilentlyContinue | Select-Object -First 1
if ($mysqlSvc) {
    & $NssmPath set $serviceName DependOnService $mysqlSvc.Name | Out-Null
}

& $NssmPath start $serviceName | Out-Null
if ($LASTEXITCODE -ne 0) { throw "nssm start failed (exit $LASTEXITCODE)." }

# Wait for the service to report RUNNING.
$svcReady = $false
$svcDeadline = (Get-Date).AddSeconds(30)
while ((Get-Date) -lt $svcDeadline) {
    $s = Get-Service -Name $serviceName -ErrorAction SilentlyContinue
    if ($s -and $s.Status -eq 'Running') { $svcReady = $true; break }
    Start-Sleep -Seconds 2
}
if (-not $svcReady) {
    $tail = ''
    $errLog = Join-Path $LogsDir 'backend-err.log'
    if (Test-Path $errLog) { $tail = (Get-Content $errLog -Tail 20) -join "`n" }
    throw "HRIS-Backend service did not reach Running state. $tail"
}

# Wait for health.
$deadline = (Get-Date).AddSeconds(60)
$healthy = $false
while ((Get-Date) -lt $deadline) {
    try {
        $r = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/api/health" -UseBasicParsing -TimeoutSec 3
        if ($r.StatusCode -eq 200) { $healthy = $true; break }
    } catch {}
    Start-Sleep -Seconds 2
}
if (-not $healthy) {
    $tail = ''
    $errLog = Join-Path $LogsDir 'backend-err.log'
    if (Test-Path $errLog) { $tail = (Get-Content $errLog -Tail 20) -join "`n" }
    throw "Backend health check failed within 60s. $tail"
}
Stop-Transcript | Out-Null
Write-Host "HRIS-Backend service installed and healthy."
