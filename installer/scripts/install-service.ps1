param(
    [Parameter(Mandatory = $true)][string]$AppDir,
    [Parameter(Mandatory = $true)][string]$NssmPath,
    [Parameter(Mandatory = $true)][string]$EnvFile,
    [Parameter(Mandatory = $true)][string]$LogsDir,
    [int]$Port = 0
)

$ErrorActionPreference = 'Stop'

if (-not (Test-Path $LogsDir)) { New-Item -ItemType Directory -Path $LogsDir -Force | Out-Null }
Start-Transcript -Path (Join-Path $LogsDir 'install-service.log') | Out-Null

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

function Set-EnvValue {
    param([string]$EnvFile, [string]$Key, [string]$Value)
    if (-not (Test-Path $EnvFile)) { return $false }
    $lines = @(Get-Content -Path $EnvFile -ErrorAction SilentlyContinue)
    $found = $false
    for ($i = 0; $i -lt $lines.Count; $i++) {
        if ($lines[$i] -match "^\s*$([regex]::Escape($Key))\s*=") {
            $lines[$i] = "$Key=$Value"
            $found = $true
            break
        }
    }
    if (-not $found) { $lines += "$Key=$Value" }
    Set-Content -Path $EnvFile -Value $lines -Encoding ASCII
    return $true
}

function Remove-RemoteDbEnvKeys {
    param([string]$EnvFile)
    if (-not (Test-Path $EnvFile)) { return }
    $lines = @(Get-Content -Path $EnvFile -ErrorAction SilentlyContinue | Where-Object { $_ -notmatch '^\s*(DB_SSL_CA|AIVEN[A-Z0-9_]*)\s*=' })
    Set-Content -Path $EnvFile -Value $lines -Encoding ASCII
}

# Self-heal a missing SESSION_SECRET / BACKUP_ENCRYPTION_KEY before starting,
# so the backend does not refuse to load and leave the service in a restart loop.
$envLines = @(Get-Content $EnvFile -ErrorAction SilentlyContinue)
$sessionLine = $envLines | Where-Object { $_ -match '^\s*SESSION_SECRET\s*=' } | Select-Object -First 1
$sessionValue = if ($sessionLine -and $sessionLine -match '^\s*SESSION_SECRET\s*=\s*(.*)$') { $matches[1].Trim() } else { '' }
if (-not $sessionValue -or $sessionValue -match '^__[A-Z0-9_]+__$' -or $sessionValue.Length -lt 32) {
    $newSessionSecret = -join ((1..32) | ForEach-Object { '{0:x2}' -f (Get-Random -Maximum 256) })
    if (Set-EnvValue -EnvFile $EnvFile -Key 'SESSION_SECRET' -Value $newSessionSecret) {
        Write-Host "Generated SESSION_SECRET in $EnvFile."
        $envLines = @(Get-Content $EnvFile -ErrorAction SilentlyContinue)
    }
}
$backupLine = $envLines | Where-Object { $_ -match '^\s*BACKUP_ENCRYPTION_KEY\s*=' } | Select-Object -First 1
$backupValue = if ($backupLine -and $backupLine -match '^\s*BACKUP_ENCRYPTION_KEY\s*=\s*(.*)$') { $matches[1].Trim() } else { '' }
if (-not $backupValue -or $backupValue -match '^__[A-Z0-9_]+__$') {
    $bytes = New-Object byte[] 32
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($bytes)
    $rng.Dispose()
    $newBackupKey = [Convert]::ToBase64String($bytes)
    if (Set-EnvValue -EnvFile $EnvFile -Key 'BACKUP_ENCRYPTION_KEY' -Value $newBackupKey) {
        Write-Host "Generated BACKUP_ENCRYPTION_KEY in $EnvFile."
        $envLines = @(Get-Content $EnvFile -ErrorAction SilentlyContinue)
    }
}

# The backend refuses to start without SESSION_SECRET and the DB_* keys (see
# backend/server.js), and the service would then sit in a restart loop. Report
# it here, where the operator reads the setup log, before the service is made.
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
# service would then spend its start loop failing. db-tool.js (the backend
# driver) tests the .env credentials; if they fail but the AppUser/AppPassword recorded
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

function Invoke-DbTool {
    param([hashtable]$DbEnv, [int]$TimeoutMs = 30000)
    $exe = Join-Path $AppDir 'DOTr HRIS.exe'
    $tool = Join-Path $AppDir 'scripts\db-tool.js'
    if (-not (Test-Path -LiteralPath $exe)) {
        return [pscustomobject]@{ Ok = $false; Error = "app executable not found: $exe"; Rows = @(); Password = '' }
    }
    if (-not (Test-Path -LiteralPath $tool)) {
        return [pscustomobject]@{ Ok = $false; Error = "database helper not found: $tool"; Rows = @(); Password = '' }
    }
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $exe
    $psi.Arguments = "`"$tool`""
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.EnvironmentVariables['ELECTRON_RUN_AS_NODE'] = '1'
    $psi.EnvironmentVariables['HRIS_APP_DIR'] = $AppDir
    foreach ($key in $DbEnv.Keys) {
        if ($null -eq $DbEnv[$key]) { $psi.EnvironmentVariables[$key] = '' } else { $psi.EnvironmentVariables[$key] = [string]$DbEnv[$key] }
    }
    try {
        $proc = [System.Diagnostics.Process]::Start($psi)
        $outTask = $proc.StandardOutput.ReadToEndAsync()
        $errTask = $proc.StandardError.ReadToEndAsync()
        if (-not $proc.WaitForExit($TimeoutMs)) {
            try { $proc.Kill() } catch {}
            return [pscustomobject]@{ Ok = $false; Error = 'the database helper did not answer in time'; Rows = @(); Password = '' }
        }
        $stdout = $outTask.Result
        $stderr = $errTask.Result
    } catch {
        return [pscustomobject]@{ Ok = $false; Error = $_.Exception.Message; Rows = @(); Password = '' }
    }
    $line = @($stdout -split "`r?`n" | Where-Object { $_.Trim().StartsWith('{') }) | Select-Object -Last 1
    if (-not $line) {
        $detail = if ($stderr.Trim()) { $stderr.Trim() } else { "exit code $($proc.ExitCode)" }
        return [pscustomobject]@{ Ok = $false; Error = "the database helper returned no result ($detail)"; Rows = @(); Password = '' }
    }
    try {
        $parsed = $line | ConvertFrom-Json
    } catch {
        return [pscustomobject]@{ Ok = $false; Error = "unreadable database helper output: $($_.Exception.Message)"; Rows = @(); Password = '' }
    }
    return [pscustomobject]@{ Ok = [bool]$parsed.ok; Error = [string]$parsed.error; Rows = $parsed.rows; Password = [string]$parsed.password }
}

function Test-DbLogin {
    param([string]$User, [string]$Password, [string]$DbHost, [int]$Port, [string]$Database)
    if (-not $User) { return [pscustomobject]@{ Ok = $false; Error = 'no user name' } }
    $targetHost = if ($DbHost -in @('localhost', '127.0.0.1', '::1', '.')) { '127.0.0.1' } else { $DbHost }
    return Invoke-DbTool -DbEnv @{
        HRIS_DB_CMD      = 'probe'
        HRIS_DB_HOST     = $targetHost
        HRIS_DB_PORT     = $Port
        HRIS_DB_USER     = $User
        HRIS_DB_PASSWORD = $Password
        HRIS_DB_NAME     = $Database
    }
}

function Set-DbAppUserPassword {
    param([string]$RootUser, [string]$RootPassword, [string]$AppUser, [string]$AppPassword, [string]$DbHost, [int]$Port, [string]$Database)
    $targetHost = if ($DbHost -in @('localhost', '127.0.0.1', '::1', '.')) { '127.0.0.1' } else { $DbHost }
    return Invoke-DbTool -DbEnv @{
        HRIS_DB_CMD       = 'setup-app-user'
        HRIS_DB_HOST      = $targetHost
        HRIS_DB_PORT      = $Port
        HRIS_DB_USER      = $RootUser
        HRIS_DB_PASSWORD  = $RootPassword
        HRIS_DB_NAME      = $Database
        HRIS_APP_USER     = $AppUser
        HRIS_APP_PASSWORD = $AppPassword
    }
}

function Set-EnvDatabaseCredentials {
    param([string]$EnvFile, [string]$User, [string]$Password)
    $lines = New-Object System.Collections.Generic.List[string]
    foreach ($line in @(Get-Content -Path $EnvFile -ErrorAction SilentlyContinue)) { $lines.Add($line) }
    $hasUser = $false
    $hasPass = $false
    for ($i = 0; $i -lt $lines.Count; $i++) {
        if ($lines[$i] -match '^\s*DB_USER\s*=') { $lines[$i] = "DB_USER=$User"; $hasUser = $true }
        elseif ($lines[$i] -match '^\s*DB_PASSWORD\s*=') { $lines[$i] = "DB_PASSWORD=$Password"; $hasPass = $true }
    }
    if (-not $hasUser) { $lines.Add("DB_USER=$User") }
    if (-not $hasPass) { $lines.Add("DB_PASSWORD=$Password") }
    Set-Content -Path $EnvFile -Value ($lines.ToArray()) -Encoding ASCII
}

# Self-heal a database login that does not work. First tries the application
# account saved in db-settings.json (the .env copy may be stale). If that
# account no longer logs in, uses the saved root account to set a new password
# on it, verifies the new login, and writes both db-settings.json and .env.
# All probes run through db-tool.js (the backend driver), not mysql.exe.
function Repair-AppDatabaseLogin {
    param([string]$SettingsPath, [string]$EnvFile, [string]$DbHost, [int]$Port, [string]$Database)
    if (-not (Test-Path -LiteralPath $SettingsPath)) {
        return [pscustomobject]@{ Fixed = $false; Mode = ''; User = ''; Reason = 'db-settings.json not found' }
    }
    try {
        $settings = Get-Content -Path $SettingsPath -Raw | ConvertFrom-Json
    } catch {
        return [pscustomobject]@{ Fixed = $false; Mode = ''; User = ''; Reason = 'db-settings.json could not be read' }
    }
    $appUser = [string]$settings.AppUser
    $appPass = [string]$settings.AppPassword
    if (-not $appUser) {
        return [pscustomobject]@{ Fixed = $false; Mode = ''; User = ''; Reason = 'db-settings.json has no AppUser' }
    }
    $appProbe = Test-DbLogin -User $appUser -Password $appPass -DbHost $DbHost -Port $Port -Database $Database
    if ($appProbe.Ok) {
        Set-EnvDatabaseCredentials -EnvFile $EnvFile -User $appUser -Password $appPass
        return [pscustomobject]@{ Fixed = $true; Mode = 'env'; User = $appUser; Reason = '' }
    }
    $rootUser = if ($settings.User) { [string]$settings.User } else { 'root' }
    $rootPass = if ($null -ne $settings.Password) { [string]$settings.Password } else { '' }
    $rootProbe = Test-DbLogin -User $rootUser -Password $rootPass -DbHost $DbHost -Port $Port -Database ''
    if (-not $rootProbe.Ok) {
        return [pscustomobject]@{ Fixed = $false; Mode = ''; User = $appUser; Reason = "the saved $rootUser login failed: $($rootProbe.Error)" }
    }
    if ($Database -notmatch '^[A-Za-z0-9_]+$') {
        return [pscustomobject]@{ Fixed = $false; Mode = ''; User = $appUser; Reason = "unexpected database name: $Database" }
    }
    $newPass = -join ((48..57 + 65..90 + 97..122) | Get-Random -Count 24 | ForEach-Object { [char]$_ })
    $reset = Set-DbAppUserPassword -RootUser $rootUser -RootPassword $rootPass -AppUser $appUser -AppPassword $newPass -DbHost $DbHost -Port $Port -Database $Database
    if (-not $reset.Ok) {
        return [pscustomobject]@{ Fixed = $false; Mode = ''; User = $appUser; Reason = "resetting the password with the saved $rootUser login failed: $($reset.Error)" }
    }
    $verify = Test-DbLogin -User $appUser -Password $newPass -DbHost $DbHost -Port $Port -Database $Database
    if (-not $verify.Ok) {
        return [pscustomobject]@{ Fixed = $false; Mode = ''; User = $appUser; Reason = "the new password for '$appUser' did not work: $($verify.Error)" }
    }
    $settings | Add-Member -NotePropertyName AppUser -NotePropertyValue $appUser -Force
    $settings | Add-Member -NotePropertyName AppPassword -NotePropertyValue $newPass -Force
    $settings | ConvertTo-Json -Depth 4 | Set-Content -Path $SettingsPath -Encoding UTF8
    Set-EnvDatabaseCredentials -EnvFile $EnvFile -User $appUser -Password $newPass
    return [pscustomobject]@{ Fixed = $true; Mode = 'reset'; User = $appUser; Reason = '' }
}

$configDir = Split-Path -Parent $EnvFile
$settingsPath = Join-Path $configDir 'db-settings.json'
$dataRoot = Split-Path -Parent $configDir

# The installed app must use its own environment, never the developer's
# repository paths or a remote database. Rewrite the machine-specific keys on
# every service install/repair before any login test runs.
Set-EnvValue -EnvFile $EnvFile -Key 'ENV_FILE' -Value $EnvFile | Out-Null
Set-EnvValue -EnvFile $EnvFile -Key 'BACKUP_DIR' -Value (Join-Path $dataRoot 'Backups') | Out-Null
Set-EnvValue -EnvFile $EnvFile -Key 'LOG_FILE' -Value (Join-Path $LogsDir 'backend.log') | Out-Null
Set-EnvValue -EnvFile $EnvFile -Key 'DB_HOST' -Value 'localhost' | Out-Null
Remove-RemoteDbEnvKeys -EnvFile $EnvFile
if (Test-Path -LiteralPath $settingsPath) {
    try {
        $dbSettings = Get-Content -Path $settingsPath -Raw | ConvertFrom-Json
        if ($dbSettings.Port) { Set-EnvValue -EnvFile $EnvFile -Key 'DB_PORT' -Value ([string]$dbSettings.Port) | Out-Null }
        if ($dbSettings.Name) { Set-EnvValue -EnvFile $EnvFile -Key 'DB_NAME' -Value ([string]$dbSettings.Name) | Out-Null }
        $appUser = if ($dbSettings.AppUser) { [string]$dbSettings.AppUser } elseif ($dbSettings.User) { [string]$dbSettings.User } else { '' }
        $appPass = if ($null -ne $dbSettings.AppPassword) { [string]$dbSettings.AppPassword } elseif ($null -ne $dbSettings.Password) { [string]$dbSettings.Password } else { '' }
        if ($appUser) {
            Set-EnvValue -EnvFile $EnvFile -Key 'DB_USER' -Value $appUser | Out-Null
            Set-EnvValue -EnvFile $EnvFile -Key 'DB_PASSWORD' -Value $appPass | Out-Null
        }
    } catch {}
}
$envMap = Read-KeyValueFile -Path $EnvFile
$envHost = if ($envMap.ContainsKey('DB_HOST')) { $envMap['DB_HOST'] } else { 'localhost' }
$isLocalEnv = @('localhost', '127.0.0.1', '::1', '.') -contains $envHost
if ($isLocalEnv -and $envMap.ContainsKey('DB_USER')) {
    $envPort = 3306
    if ($envMap.ContainsKey('DB_PORT') -and $envMap['DB_PORT'] -match '^\d+$') { $envPort = [int]$envMap['DB_PORT'] }
    $envDb = if ($envMap.ContainsKey('DB_NAME')) { $envMap['DB_NAME'] } else { 'hris' }
    $envUser = $envMap['DB_USER']
    $envPass = if ($envMap.ContainsKey('DB_PASSWORD')) { $envMap['DB_PASSWORD'] } else { '' }
    $probeHost = if ($isLocalEnv) { '127.0.0.1' } else { $envHost }
    Write-Host "Testing the database login in .env (user '$envUser', database '$envDb', ${envHost}:${envPort})..."
    $probe = Test-DbLogin -User $envUser -Password $envPass -DbHost $probeHost -Port $envPort -Database $envDb
    if ($probe.Ok) {
        Write-Host "Database login with the credentials in .env works."
    } else {
        Write-Host "Database login with the credentials in .env failed: $($probe.Error)"
        $repair = Repair-AppDatabaseLogin -SettingsPath $settingsPath -EnvFile $EnvFile -DbHost $probeHost -Port $envPort -Database $envDb
        if ($repair.Fixed) {
            if ($repair.Mode -eq 'env') {
                Write-Host "Corrected DB_USER/DB_PASSWORD in $EnvFile from db-settings.json (the saved application account still logs in)."
            } else {
                Write-Host "Reset the password of MySQL account '$($repair.User)'@'localhost' with the saved root login and updated $EnvFile and db-settings.json."
            }
        } else {
            $message = "WARNING: The database login in $EnvFile failed ($($probe.Error)) and could not be repaired: $($repair.Reason). The backend will fail to start until the .env password matches the MySQL account. See $configDir\setup-database.log."
            Write-Host $message
            try { Add-Content -Path (Join-Path $LogsDir 'install-service.log') -Value $message -Encoding UTF8 } catch {}
        }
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
    $waitDeadline = (Get-Date).AddSeconds(120)
    while ((Get-Date) -lt $waitDeadline) {
        $mysqlSvc = Get-Service -Name 'MySQL*' -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq 'Running' } | Select-Object -First 1
        if ($mysqlSvc) { break }
        Start-Sleep -Seconds 2
    }
}
if (-not $mysqlSvc) {
    # MySQL may be installed but stopped: try to start it before giving up.
    $stoppedMySql = @(Get-Service -Name 'MySQL*' -ErrorAction SilentlyContinue | Where-Object { $_.Status -ne 'Running' })
    foreach ($svc in $stoppedMySql) {
        try {
            Write-Host "Starting MySQL service $($svc.Name)..."
            Start-Service -Name $svc.Name -ErrorAction Stop
            $startDeadline = (Get-Date).AddSeconds(60)
            while ((Get-Date) -lt $startDeadline) {
                $mysqlSvc = Get-Service -Name 'MySQL*' -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq 'Running' } | Select-Object -First 1
                if ($mysqlSvc) { break }
                Start-Sleep -Seconds 2
            }
        } catch {
            Write-Host "Could not start MySQL service $($svc.Name): $($_.Exception.Message)"
        }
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
Invoke-Nssm @('set', $serviceName, 'AppEnvironmentExtra', 'ELECTRON_RUN_AS_NODE=1', "ENV_FILE=$EnvFile", 'DB_HOST=localhost') | Out-Null
Invoke-Nssm @('set', $serviceName, 'AppStdout', (Join-Path $LogsDir 'backend-out.log')) | Out-Null
Invoke-Nssm @('set', $serviceName, 'AppStderr', (Join-Path $LogsDir 'backend-err.log')) | Out-Null
Invoke-Nssm @('set', $serviceName, 'AppRotateFiles', '1') | Out-Null
Invoke-Nssm @('set', $serviceName, 'AppRotateBytes', '10485760') | Out-Null
Invoke-Nssm @('set', $serviceName, 'Start', 'SERVICE_AUTO_START') | Out-Null
Invoke-Nssm @('set', $serviceName, 'AppRestartDelay', '5000') | Out-Null
Invoke-Nssm @('set', $serviceName, 'AppThrottle', '10000') | Out-Null
Invoke-Nssm @('set', $serviceName, 'AppExit', 'Default', 'Restart') | Out-Null

# No DependOnService entry: with the MySQL service running, Windows still
# refused the start with "The dependency service or group failed to start"
# (event 1068) on the test PC. This script already waits for MySQL and starts
# it when it is stopped. At boot NSSM restarts the backend if MySQL is not up
# yet, so the dependency is not needed.

# Start the service with empty backend logs so old runs never mix with this
# one. backend.log is also replaced at each backend start (utils/logger.js).
foreach ($logName in @('backend.log', 'backend-out.log', 'backend-err.log')) {
    $logPath = Join-Path $LogsDir $logName
    if (Test-Path -LiteralPath $logPath) {
        try { [System.IO.File]::WriteAllText($logPath, '') } catch {}
    }
}

# Remember where backend-err.log ends before the service starts, so a failure
# below shows only the lines this start produced. Reading the last 30 lines of
# the whole file used to show old "Access denied" lines from earlier runs and
# hid the real error.
$errLog = Join-Path $LogsDir 'backend-err.log'
$errOffset = 0
if (Test-Path -LiteralPath $errLog) { try { $errOffset = (Get-Item -LiteralPath $errLog).Length } catch { $errOffset = 0 } }
function Get-NewBackendErrorTail {
    param([int]$Lines = 30)
    if (-not (Test-Path -LiteralPath $errLog)) { return '' }
    try {
        $stream = [System.IO.File]::Open($errLog, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)
        try {
            $start = $errOffset
            if ($start -gt $stream.Length) { $start = 0 }
            $stream.Seek($start, [System.IO.SeekOrigin]::Begin) | Out-Null
            $reader = New-Object System.IO.StreamReader($stream)
            $text = $reader.ReadToEnd()
            $reader.Dispose()
        } finally { $stream.Close() }
        $arr = @($text -split "`r?`n" | Where-Object { $_.Trim() })
        if ($arr.Count -gt $Lines) { $arr = $arr[($arr.Count - $Lines)..($arr.Count - 1)] }
        return ($arr -join "`n")
    } catch { return '' }
}

# Start the service. nssm's own start command prints "Unexpected status ... in
# response to START control" for a normal slow start, so its output is logged
# and the wait below decides: Running is success, Paused is the NSSM throttle.
$startResult = Invoke-Nssm @('start', $serviceName)
Write-Host "nssm start (exit $($startResult.ExitCode)): $($startResult.Output)"
# The MySQL dependency can make Windows refuse the start ("The dependency
# service or group failed to start") even when MySQL is running. The script
# already confirmed MySQL is up, so drop the dependency and start again
# instead of leaving the service stopped.
# nssm output can contain NUL bytes between characters (UTF-16 read as ANSI),
# so strip them and collapse spaces before matching the message text.
$startText = (($startResult.Output -replace "`0", '') -replace '\s+', ' ')
if ($startText -match 'dependency service or group failed to start') {
    Write-Host "The start was blocked by the service dependency. Removing it and starting the service again..."
    Invoke-Nssm @('reset', $serviceName, 'DependOnService') | Out-Null
    $startResult = Invoke-Nssm @('start', $serviceName)
    Write-Host "nssm start (exit $($startResult.ExitCode)): $($startResult.Output)"
}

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
    $tail = Get-NewBackendErrorTail
    if (-not $tail) { $tail = "See $errLog." }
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
        $req = [System.Net.WebRequest]::Create("http://127.0.0.1:$Port/api/health")
        $req.Timeout = 3000
        $resp = $req.GetResponse()
        if ([int]$resp.StatusCode -eq 200) { $healthy = $true }
        $resp.Close()
        if ($healthy) { break }
    } catch {}
    $watch = Get-Service -Name $serviceName -ErrorAction SilentlyContinue
    if ($watch -and $watch.Status -eq 'Paused') { break }
    Start-Sleep -Seconds 2
}
if (-not $healthy) {
    $tail = Get-NewBackendErrorTail
    if (-not $tail) { $tail = "See $errLog." }
    throw "Backend health check failed within 180s. $tail"
}

Stop-Transcript | Out-Null
Write-Host "HRIS-Backend service installed and healthy."
