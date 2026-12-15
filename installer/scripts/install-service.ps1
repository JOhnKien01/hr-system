param(
    [Parameter(Mandatory = $true)][string]$AppDir,
    [Parameter(Mandatory = $true)][string]$NssmPath,
    [Parameter(Mandatory = $true)][string]$EnvFile,
    [Parameter(Mandatory = $true)][string]$LogsDir,
    [int]$Port = 0
)

$ErrorActionPreference = 'Stop'

if (-not (Test-Path $LogsDir)) { New-Item -ItemType Directory -Path $LogsDir -Force | Out-Null }
Start-Transcript -Path (Join-Path $LogsDir 'install-service.log') -Append | Out-Null

# The config step normally writes the env file before this one runs. When it
# did not (it used to abort on its own errors), this script threw "Env file not
# found" and the machine ended with no service and no hint. Generate the file
# here instead: a missing .env must not be the reason an install stops.
if (-not (Test-Path $EnvFile)) {
    $configDir = Split-Path $EnvFile -Parent
    $dataRoot = Split-Path $configDir -Parent
    $initConfig = Join-Path $PSScriptRoot 'init-config.ps1'
    $templatePath = Join-Path $AppDir 'config\.env.template'
    if ((Test-Path $initConfig) -and (Test-Path $templatePath)) {
        Write-Host "Env file missing; generating $EnvFile with init-config.ps1..."
        & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $initConfig `
            -AppDir $AppDir -ConfigDir $configDir -LogsDir $LogsDir `
            -BackupsDir (Join-Path $dataRoot 'Backups') -TemplatePath $templatePath 2>&1 | Write-Host
    }
}
if (-not (Test-Path $EnvFile)) {
    throw "Env file not found: $EnvFile and it could not be generated. Run the setup again, or copy the .env.template from $AppDir\config and fill in SESSION_SECRET and the DB_* settings."
}
if (-not (Test-Path $NssmPath)) { throw "NSSM not found: $NssmPath" }

# The backend refuses to start without SESSION_SECRET and the DB_* keys (see
# backend/server.js), and the service would then sit in a restart loop. Report
# it here, where the operator reads the setup log, before the service is made.
$envLines = @(Get-Content $EnvFile -ErrorAction SilentlyContinue)
$missingKeys = @()
foreach ($key in @('SESSION_SECRET', 'DB_HOST', 'DB_NAME', 'DB_USER')) {
    $line = $envLines | Where-Object { $_ -match "^\s*$key\s*=\s*(.+)$" } | Select-Object -First 1
    $value = if ($line -and $line -match "^\s*$key\s*=\s*(.+)$") { $matches[1].Trim() } else { '' }
    if (-not $value -or $value -match '^__[A-Z0-9_]+__$') { $missingKeys += $key }
}
if ($missingKeys.Count -gt 0) {
    $message = "WARNING: $EnvFile has no value for: $($missingKeys -join ', '). The backend will refuse to start until these are set."
    Write-Host $message
    Add-Content -Path (Join-Path $LogsDir 'install-service.log') -Value $message -Encoding UTF8 -ErrorAction SilentlyContinue
}

# The health probe must target the port the backend actually listens on, which
# is PORT in the env file (5000 when unset). A fixed 5000 made this script throw
# "health check failed" for an install that was healthy on a custom port.
if ($Port -le 0) {
    $Port = 5000
    $portLine = Get-Content $EnvFile -ErrorAction SilentlyContinue | Where-Object { $_ -match '^\s*PORT\s*=\s*(\d+)\s*$' } | Select-Object -First 1
    if ($portLine -match '^\s*PORT\s*=\s*(\d+)\s*$') { $Port = [int]$matches[1] }
}

$serviceName = 'HRIS-Backend'
$backendExe = Join-Path $AppDir 'DOTr HRIS.exe'
if (-not (Test-Path $backendExe)) { throw "Backend executable not found: $backendExe" }
$backendScript = Join-Path $AppDir 'resources\backend\server.js'
if (-not (Test-Path $backendScript)) { throw "Backend server.js not found: $backendScript" }

Write-Host "Installing $serviceName from $backendExe with arg $backendScript"

# Make sure MySQL is actually up before we (optionally) depend on it. A
# stopped dependency service prevents the dependent service from starting.
$mysqlSvc = Get-Service -Name 'MySQL*' -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq 'Running' } | Select-Object -First 1
if (-not $mysqlSvc) {
    # Give a recently-started MySQL service a moment to report Running.
    $waitDeadline = (Get-Date).AddSeconds(30)
    while ((Get-Date) -lt $waitDeadline) {
        $mysqlSvc = Get-Service -Name 'MySQL*' -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq 'Running' } | Select-Object -First 1
        if ($mysqlSvc) { break }
        Start-Sleep -Seconds 2
    }
}
if ($mysqlSvc) {
    Write-Host "MySQL service found and running: $($mysqlSvc.Name)"
} else {
    Write-Host "No running MySQL service found; proceeding without service dependency."
}

# Remove any previous service first.
$existing = Get-Service -Name $serviceName -ErrorAction SilentlyContinue
if ($existing) {
    Write-Host "Removing existing $serviceName service..."
    & $NssmPath stop $serviceName 2>&1 | Out-Null
    Start-Sleep -Seconds 2
    & $NssmPath remove $serviceName confirm 2>&1 | Out-Null
    $deadline = (Get-Date).AddSeconds(20)
    while ((Get-Date) -lt $deadline -and (Get-Service -Name $serviceName -ErrorAction SilentlyContinue)) {
        Start-Sleep -Seconds 1
    }
    if (Get-Service -Name $serviceName -ErrorAction SilentlyContinue) {
        throw "Existing $serviceName service could not be removed. Restart Windows and run setup again."
    }
}

# Stop the desktop window (same executable as the service) so it cannot hold
# the app files while setup replaces them.
Get-Process -Name 'DOTr HRIS' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue

# Install the service.
$installOut = & $NssmPath install $serviceName $backendExe "resources\backend\server.js" 2>&1
Write-Host "nssm install: $installOut"
if ($LASTEXITCODE -ne 0) { throw "nssm install failed (exit $LASTEXITCODE): $installOut" }

& $NssmPath set $serviceName AppDirectory $AppDir 2>&1 | Out-Null
& $NssmPath set $serviceName AppEnvironmentExtra "ELECTRON_RUN_AS_NODE=1" "ENV_FILE=$EnvFile" 2>&1 | Out-Null
& $NssmPath set $serviceName AppStdout (Join-Path $LogsDir 'backend-out.log') 2>&1 | Out-Null
& $NssmPath set $serviceName AppStderr (Join-Path $LogsDir 'backend-err.log') 2>&1 | Out-Null
& $NssmPath set $serviceName AppRotateFiles 1 2>&1 | Out-Null
& $NssmPath set $serviceName AppRotateBytes 10485760 2>&1 | Out-Null
& $NssmPath set $serviceName Start SERVICE_AUTO_START 2>&1 | Out-Null
& $NssmPath set $serviceName AppRestartDelay 5000 2>&1 | Out-Null
& $NssmPath set $serviceName AppThrottle 10000 2>&1 | Out-Null
& $NssmPath set $serviceName AppExit Default Restart 2>&1 | Out-Null

if ($mysqlSvc) {
    & $NssmPath set $serviceName DependOnService $mysqlSvc.Name 2>&1 | Out-Null
}

# Start the service.
$startOut = & $NssmPath start $serviceName 2>&1
Write-Host "nssm start: $startOut"
if ($LASTEXITCODE -ne 0) {
    $tail = ''
    $errLog = Join-Path $LogsDir 'backend-err.log'
    if (Test-Path $errLog) { $tail = (Get-Content $errLog -Tail 20) -join "`n" }
    throw "nssm start failed (exit $LASTEXITCODE): $startOut`n$tail"
}

# Wait for the service to report RUNNING. The backend applies pending schema
# migrations before it listens, and a slow or fresh VM can take minutes over
# ~100 migration files, so the wait is generous: a shorter one reported
# StartPending on a machine that would have come up a minute later.
$svcReady = $false
$svcDeadline = (Get-Date).AddSeconds(150)
while ((Get-Date) -lt $svcDeadline) {
    $s = Get-Service -Name $serviceName -ErrorAction SilentlyContinue
    if ($s -and $s.Status -eq 'Running') { $svcReady = $true; break }
    Start-Sleep -Seconds 2
}
if (-not $svcReady) {
    $tail = ''
    $errLog = Join-Path $LogsDir 'backend-err.log'
    if (Test-Path $errLog) { $tail = (Get-Content $errLog -Tail 30) -join "`n" }
    $svcStatus = (Get-Service -Name $serviceName -ErrorAction SilentlyContinue)
    throw "HRIS-Backend service did not reach Running state (status: $($svcStatus.Status)). $tail"
}

# Wait for health.
$deadline = (Get-Date).AddSeconds(180)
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
    if (Test-Path $errLog) { $tail = (Get-Content $errLog -Tail 30) -join "`n" }
    throw "Backend health check failed within 180s. $tail"
}

Stop-Transcript | Out-Null
Write-Host "HRIS-Backend service installed and healthy."
