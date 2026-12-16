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

# Check that the database login the backend will use actually works. On a
# repaired install .env and db-settings.json can disagree (the ledger error was
# "Access denied for user 'hris'@'localhost'" with a Paused service), and the
# service would then spend its start loop failing. When mysql.exe is available,
# test the .env credentials; if they fail but the AppUser/AppPassword recorded
# in db-settings.json work, rewrite DB_USER/DB_PASSWORD in .env from there
# before the service is registered.
function Read-KeyValueFile {
    param([string]$Path)
    $map = @{}
    if (-not (Test-Path $Path)) { return $map }
    foreach ($line in (Get-Content $Path -ErrorAction SilentlyContinue)) {
        if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$') {
            $key = $matches[1]
            if (-not $map.ContainsKey($key)) { $map[$key] = $matches[2].Trim() }
        }
    }
    return $map
}

function Find-InstalledMysqlExe {
    param([string]$SettingsPath)
    $candidates = New-Object System.Collections.Generic.List[string]
    if (Test-Path $SettingsPath) {
        try {
            $settings = Get-Content $SettingsPath -Raw | ConvertFrom-Json
            if ($settings.MysqlBin) { $candidates.Add((Join-Path ([string]$settings.MysqlBin) 'mysql.exe')) | Out-Null }
            if ($settings.MysqlExe) { $candidates.Add([string]$settings.MysqlExe) | Out-Null }
        } catch {}
    }
    foreach ($p in @(
        'C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe',
        'C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe',
        'C:\Program Files\MySQL\MySQL Server 5.7\bin\mysql.exe'
    )) { $candidates.Add($p) | Out-Null }
    foreach ($root in @('C:\Program Files\MySQL', 'C:\Program Files (x86)\MySQL', "$env:ProgramFiles\MySQL")) {
        if (-not $root -or -not (Test-Path -LiteralPath $root)) { continue }
        foreach ($dir in @(Get-ChildItem -Path $root -Directory -ErrorAction SilentlyContinue)) {
            $candidates.Add((Join-Path $dir.FullName 'bin\mysql.exe')) | Out-Null
        }
    }
    foreach ($regRoot in @('HKLM:\SOFTWARE\MySQL AB', 'HKLM:\SOFTWARE\WOW6432Node\MySQL AB')) {
        foreach ($key in @(Get-ChildItem -Path $regRoot -ErrorAction SilentlyContinue)) {
            $location = (Get-ItemProperty -Path $key.PSPath -ErrorAction SilentlyContinue).Location
            if ($location) { $candidates.Add((Join-Path $location 'bin\mysql.exe')) | Out-Null }
        }
    }
    # The MySQL service names its own mysqld.exe, so the client sits next to it.
    foreach ($svc in @(Get-CimInstance Win32_Service -Filter "Name LIKE 'MySQL%'" -ErrorAction SilentlyContinue)) {
        if ($svc.PathName -match '(?i)"?([A-Z]:\\[^"]*?)\\mysqld?(-nt)?\.exe') {
            $candidates.Add((Join-Path $matches[1] 'mysql.exe')) | Out-Null
        }
    }
    # Zip installs (XAMPP, Laragon, another drive) live outside Program Files.
    foreach ($drive in @(Get-PSDrive -PSProvider FileSystem -ErrorAction SilentlyContinue)) {
        if ($drive.Root -notmatch '^[A-Z]:\\$') { continue }
        $root = $drive.Root
        foreach ($pattern in @(
            (Join-Path $root 'mysql\bin\mysql.exe'),
            (Join-Path $root 'xampp\mysql\bin\mysql.exe'),
            (Join-Path $root 'laragon\bin\mysql\*\bin\mysql.exe'),
            (Join-Path $root 'Program Files\MySQL\*\bin\mysql.exe'),
            (Join-Path $root 'MySQL\*\bin\mysql.exe')
        )) {
            $hit = @(Resolve-Path -Path $pattern -ErrorAction SilentlyContinue) | Select-Object -First 1
            if ($hit) { $candidates.Add($hit.Path) | Out-Null }
        }
    }
    foreach ($candidate in $candidates) {
        if ($candidate -and (Test-Path -LiteralPath $candidate)) { return $candidate }
    }
    $onPath = Get-Command mysql.exe -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($onPath) { return $onPath.Source }
    return ''
}

function Test-DbLogin {
    param([string]$MysqlExe, [string]$User, [string]$Password, [string]$DbHost, [int]$Port, [string]$Database)
    if (-not $MysqlExe -or -not $User) { return $null }
    $prevPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $targetHost = if ($DbHost -in @('localhost', '127.0.0.1', '::1', '.')) { '127.0.0.1' } else { $DbHost }
        $output = & $MysqlExe -u $User "--password=$Password" --protocol=TCP --host=$targetHost "--port=$Port" --database=$Database -N -B -e 'SELECT 1;' 2>&1
        $code = $LASTEXITCODE
        $text = (($output | Out-String).Trim() -replace '\s+', ' ')
        return [pscustomobject]@{ Ok = ($code -eq 0); Message = $text }
    } finally {
        $ErrorActionPreference = $prevPreference
    }
}

$configDir = Split-Path -Parent $EnvFile
$settingsPath = Join-Path $configDir 'db-settings.json'
$envMap = Read-KeyValueFile -Path $EnvFile
$envHost = if ($envMap.ContainsKey('DB_HOST')) { $envMap['DB_HOST'] } else { 'localhost' }
$isLocalEnv = @('localhost', '127.0.0.1', '::1', '.') -contains $envHost
if ($isLocalEnv -and $envMap.ContainsKey('DB_USER')) {
    $mysqlExe = Find-InstalledMysqlExe -SettingsPath $settingsPath
    if ($mysqlExe) {
        $envPort = 3306
        if ($envMap.ContainsKey('DB_PORT') -and $envMap['DB_PORT'] -match '^\d+$') { $envPort = [int]$envMap['DB_PORT'] }
        $envDb = if ($envMap.ContainsKey('DB_NAME')) { $envMap['DB_NAME'] } else { 'hris' }
        $envUser = $envMap['DB_USER']
        $envPass = if ($envMap.ContainsKey('DB_PASSWORD')) { $envMap['DB_PASSWORD'] } else { '' }
        Write-Host "Testing the database login in .env (user '$envUser', database '$envDb', ${envHost}:${envPort}) with $mysqlExe..."
        $probe = Test-DbLogin -MysqlExe $mysqlExe -User $envUser -Password $envPass -DbHost $envHost -Port $envPort -Database $envDb
        if ($probe -and $probe.Ok) {
            Write-Host "Database login with the credentials in .env works."
        }
        if ($probe -and -not $probe.Ok) {
            Write-Host "Database login with the credentials in .env failed: $($probe.Message)"
            $repaired = $false
            if (Test-Path $settingsPath) {
                try {
                    $settings = Get-Content $settingsPath -Raw | ConvertFrom-Json
                    $appUser = [string]$settings.AppUser
                    $appPass = [string]$settings.AppPassword
                    if ($appUser -and $null -ne $settings.AppPassword) {
                        $alt = Test-DbLogin -MysqlExe $mysqlExe -User $appUser -Password $appPass -DbHost $envHost -Port $envPort -Database $envDb
                        if ($alt -and $alt.Ok) {
                            $lines = @(Get-Content $EnvFile)
                            for ($i = 0; $i -lt $lines.Count; $i++) {
                                if ($lines[$i] -match '^\s*DB_USER\s*=') { $lines[$i] = "DB_USER=$appUser" }
                                elseif ($lines[$i] -match '^\s*DB_PASSWORD\s*=') { $lines[$i] = "DB_PASSWORD=$appPass" }
                            }
                            Set-Content -Path $EnvFile -Value $lines -Encoding ASCII
                            $repaired = $true
                            Write-Host "Corrected DB_USER/DB_PASSWORD in $EnvFile from db-settings.json (the saved application account still logs in)."
                        }
                    }
                } catch {}
            }
            if (-not $repaired) {
                $message = "WARNING: The database login in $EnvFile failed ($($probe.Message)) and db-settings.json holds no application account that logs in. The backend will fail to start until the .env password matches the MySQL account. See $configDir\setup-database.log."
                Write-Host $message
                try { Add-Content -Path (Join-Path $LogsDir 'install-service.log') -Value $message -Encoding UTF8 } catch {}
            }
        }
    } else {
        $message = "WARNING: mysql.exe was not found, so the database login in $EnvFile was not tested. Add the MySQL bin folder to PATH or set MysqlBin in $configDir\db-settings.json if the backend fails with 'Access denied'."
        Write-Host $message
        try { Add-Content -Path (Join-Path $LogsDir 'install-service.log') -Value $message -Encoding UTF8 } catch {}
    }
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
