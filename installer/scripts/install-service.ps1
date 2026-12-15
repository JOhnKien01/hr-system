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

# nssm writes status lines to stderr ("Unexpected status SERVICE_START_PENDING in
# response to START control"). A native stderr line under $ErrorActionPreference
# 'Stop' is a terminating error in Windows PowerShell 5.1, so a plain
# `& $NssmPath ... 2>&1` aborted this script before it could wait for the
# service. Run nssm with the preference relaxed and let the exit code decide.
function Invoke-Nssm {
    param([string[]]$Arguments)
    $prevPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $output = & $NssmPath @Arguments 2>&1
        return [pscustomobject]@{ ExitCode = $LASTEXITCODE; Output = (($output | Out-String).Trim()) }
    } finally {
        $ErrorActionPreference = $prevPreference
    }
}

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
    Invoke-Nssm @('stop', $serviceName) | Out-Null
    Start-Sleep -Seconds 2
    Invoke-Nssm @('remove', $serviceName, 'confirm') | Out-Null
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
$install = Invoke-Nssm @('install', $serviceName, $backendExe, 'resources\backend\server.js')
Write-Host "nssm install: $($install.Output)"
if ($install.ExitCode -ne 0) { throw "nssm install failed (exit $($install.ExitCode)): $($install.Output)" }

Invoke-Nssm @('set', $serviceName, 'AppDirectory', $AppDir) | Out-Null
Invoke-Nssm @('set', $serviceName, 'AppEnvironmentExtra', 'ELECTRON_RUN_AS_NODE=1', "ENV_FILE=$EnvFile") | Out-Null
Invoke-Nssm @('set', $serviceName, 'AppStdout', (Join-Path $LogsDir 'backend-out.log')) | Out-Null
Invoke-Nssm @('set', $serviceName, 'AppStderr', (Join-Path $LogsDir 'backend-err.log')) | Out-Null
Invoke-Nssm @('set', $serviceName, 'AppRotateFiles', '1') | Out-Null
Invoke-Nssm @('set', $serviceName, 'AppRotateBytes', '10485760') | Out-Null
Invoke-Nssm @('set', $serviceName, 'Start', 'SERVICE_AUTO_START') | Out-Null
Invoke-Nssm @('set', $serviceName, 'AppRestartDelay', '5000') | Out-Null
Invoke-Nssm @('set', $serviceName, 'AppThrottle', '10000') | Out-Null
Invoke-Nssm @('set', $serviceName, 'AppExit', 'Default', 'Restart') | Out-Null

if ($mysqlSvc) {
    Invoke-Nssm @('set', $serviceName, 'DependOnService', $mysqlSvc.Name) | Out-Null
}

# Start the service. nssm's own start command prints "Unexpected status ... in
# response to START control" for a normal slow start, so its output is logged
# and the wait below decides: Running is success, Paused is the NSSM throttle.
$startResult = Invoke-Nssm @('start', $serviceName)
Write-Host "nssm start (exit $($startResult.ExitCode)): $($startResult.Output)"

# Wait for the service to report RUNNING. The backend applies pending schema
# migrations before it listens, and a slow or fresh VM can take minutes over
# ~100 migration files, so the wait is generous: a shorter one reported
# StartPending on a machine that would have come up a minute later.
# A Paused state is final: NSSM pauses a service whose app keeps exiting
# within AppThrottle, and only a manual restart clears it, so stop waiting.
$svcReady = $false
$svcPaused = $false
$svcDeadline = (Get-Date).AddSeconds(150)
while ((Get-Date) -lt $svcDeadline) {
    $s = Get-Service -Name $serviceName -ErrorAction SilentlyContinue
    if ($s -and $s.Status -eq 'Running') { $svcReady = $true; break }
    if ($s -and $s.Status -eq 'Paused') { $svcPaused = $true; break }
    Start-Sleep -Seconds 2
}
if (-not $svcReady) {
    $tail = ''
    $errLog = Join-Path $LogsDir 'backend-err.log'
    if (Test-Path $errLog) { $tail = (Get-Content $errLog -Tail 30) -join "`n" }
    $svcStatus = (Get-Service -Name $serviceName -ErrorAction SilentlyContinue)
    $dbHint = ''
    if (-not $mysqlSvc) {
        $dbHint = ' No MySQL service is running, so the backend cannot connect to the database and exits on start. See ' + (Join-Path $LogsDir '..\config\setup-database.log') + '.'
    }
    if ($svcPaused) {
        throw "HRIS-Backend service was paused by NSSM because the backend exits right after it starts (NSSM throttle).$dbHint Last backend error(s):`n$tail"
    }
    throw "HRIS-Backend service did not reach Running state (status: $($svcStatus.Status)).$dbHint $tail"
}

# Wait for health.
$deadline = (Get-Date).AddSeconds(180)
$healthy = $false
while ((Get-Date) -lt $deadline) {
    try {
        $r = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/api/health" -UseBasicParsing -TimeoutSec 3
        if ($r.StatusCode -eq 200) { $healthy = $true; break }
    } catch {}
    $watch = Get-Service -Name $serviceName -ErrorAction SilentlyContinue
    if ($watch -and $watch.Status -eq 'Paused') { break }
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
