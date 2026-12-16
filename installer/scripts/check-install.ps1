param(
    [string]$AppDir = '',
    [string]$ConfigDir = '',
    [string]$LogsDir = '',
    [int]$Port = 0,
    [switch]$Repair
)

# Verifies that every component a working install needs is present, configured
# and running: app payload, config file, MySQL reachability, the HRIS-Backend
# service and its /api/health endpoint. Setup calls this at the end of an
# installation (Inno ignores [Run] exit codes, so this is the only step that can
# tell the operator that the backend is missing) and the Start Menu shortcut
# calls it again with -Repair.
#
# Exit codes: 0 = healthy (warnings allowed), 1 = at least one failure,
#             2 = handed off to an elevated copy (see -Repair).

$ErrorActionPreference = 'Stop'

if (-not $AppDir) { $AppDir = Split-Path -Parent $PSScriptRoot }
if (-not $ConfigDir) { $ConfigDir = Join-Path $env:ProgramData 'HRIS\config' }
if (-not $LogsDir) { $LogsDir = Join-Path $env:ProgramData 'HRIS\Logs' }
$reportPath = Join-Path $LogsDir 'install-check.txt'
$envPath = Join-Path $ConfigDir '.env'
$serviceName = 'HRIS-Backend'
$appExe = Join-Path $AppDir 'DOTr HRIS.exe'

$report = New-Object System.Collections.Generic.List[string]
$failures = 0
$warnings = 0

function Write-Report {
    param([string]$Text)
    $report.Add($Text) | Out-Null
    Write-Host $Text
}

function Pass {
    param([string]$Text)
    Write-Report "[ OK ] $Text"
}

function Warn {
    param([string]$Text)
    $script:warnings += 1
    Write-Report "[WARN] $Text"
}

function Fail {
    param([string]$Text)
    $script:failures += 1
    Write-Report "[FAIL] $Text"
}

function Save-Report {
    try {
        if (-not (Test-Path $LogsDir)) { New-Item -ItemType Directory -Path $LogsDir -Force | Out-Null }
        Set-Content -Path $reportPath -Value ($report -join "`r`n") -Encoding UTF8
    } catch {
        Write-Host "Could not write $reportPath : $($_.Exception.Message)"
    }
}

function Read-EnvFile {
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

function Find-MysqlClient {
    $candidates = New-Object System.Collections.Generic.List[string]
    $settingsPath = Join-Path $ConfigDir 'db-settings.json'
    if (Test-Path $settingsPath) {
        try {
            $settings = Get-Content $settingsPath -Raw | ConvertFrom-Json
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
    foreach ($svc in @(Get-CimInstance Win32_Service -Filter "Name LIKE 'MySQL%'" -ErrorAction SilentlyContinue)) {
        if ($svc.PathName -match '(?i)"?([A-Z]:\\[^"]*?)\\mysqld?(-nt)?\.exe') {
            $candidates.Add((Join-Path $matches[1] 'mysql.exe')) | Out-Null
        }
    }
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
    # Prefer a MySQL 8+ client. An old 5.7 or MariaDB mysql.exe found first
    # (for example in XAMPP) fails against a MySQL 8 account with "Plugin
    # caching_sha2_password could not be loaded".
    foreach ($candidate in $candidates) {
        if ($candidate -and (Test-Path -LiteralPath $candidate) -and (Test-MySql8Client -Exe $candidate)) { return $candidate }
    }
    foreach ($candidate in $candidates) {
        if ($candidate -and (Test-Path -LiteralPath $candidate)) {
            $base = Split-Path -Parent (Split-Path -Parent $candidate)
            if ($base -and (Test-Path -LiteralPath (Join-Path $base 'lib\plugin'))) { return $candidate }
        }
    }
    foreach ($candidate in $candidates) {
        if ($candidate -and (Test-Path -LiteralPath $candidate)) { return $candidate }
    }
    $onPath = Get-Command mysql.exe -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($onPath) { return $onPath.Source }
    return ''
}

function Test-MySql8Client {
    param([string]$Exe)
    if (-not $Exe) { return $false }
    $prevPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $text = (& $Exe --version 2>&1 | Out-String)
        return ($text -match '(?i)Ver\s+[89]\.|Distrib\s+[89]\.')
    } catch {
        return $false
    } finally {
        $ErrorActionPreference = $prevPreference
    }
}

function Get-MysqlPluginDir {
    param([string]$MysqlExe)
    if (-not $MysqlExe) { return '' }
    $baseDir = Split-Path -Parent (Split-Path -Parent $MysqlExe)
    if (-not $baseDir) { return '' }
    foreach ($rel in @('lib\plugin', 'lib\mysql\plugin', 'plugins')) {
        $candidate = Join-Path $baseDir $rel
        if (Test-Path -LiteralPath $candidate) { return $candidate }
    }
    return ''
}

function Test-MySqlClientPluginError {
    param([string]$Message)
    return ($Message -match 'could not be loaded|caching_sha2_password\.dll|Plugin .* is not loaded')
}

function Invoke-MysqlClient {
    param([string]$MysqlExe, [string]$User, [string]$Password, [string]$DbHost, [int]$Port, [string]$Database, [string]$Sql)
    $pluginDir = Get-MysqlPluginDir -MysqlExe $MysqlExe
    $cliArgs = @('-u', $User, "--password=$Password", '--protocol=TCP', "--host=$DbHost", "--port=$Port")
    if ($Database) { $cliArgs += "--database=$Database" }
    if ($pluginDir) { $cliArgs += "--plugin-dir=$pluginDir" }
    $cliArgs += @('-N', '-B', '-e', $Sql)
    $prevPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $output = & $MysqlExe @cliArgs 2>&1
        $code = $LASTEXITCODE
        $text = (($output | Out-String).Trim() -replace '\s+', ' ')
        return [pscustomobject]@{ Ok = ($code -eq 0); ExitCode = $code; Message = $text }
    } finally {
        $ErrorActionPreference = $prevPreference
    }
}

function Test-DbLogin {
    param([string]$MysqlExe, [string]$User, [string]$Password, [string]$TargetHost, [int]$Port, [string]$Database)
    if (-not $MysqlExe -or -not $User) { return $null }
    return Invoke-MysqlClient -MysqlExe $MysqlExe -User $User -Password $Password -DbHost $TargetHost -Port $Port -Database $Database -Sql 'SELECT 1;'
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

function Repair-AppDatabaseLogin {
    param([string]$MysqlExe, [string]$SettingsPath, [string]$EnvFile, [string]$DbHost, [int]$Port, [string]$Database)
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
    $appProbe = Test-DbLogin -MysqlExe $MysqlExe -User $appUser -Password $appPass -TargetHost $DbHost -Port $Port -Database $Database
    if ($appProbe -and $appProbe.Ok) {
        Set-EnvDatabaseCredentials -EnvFile $EnvFile -User $appUser -Password $appPass
        return [pscustomobject]@{ Fixed = $true; Mode = 'env'; User = $appUser; Reason = '' }
    }
    if ($appProbe -and (Test-MySqlClientPluginError -Message $appProbe.Message)) {
        return [pscustomobject]@{ Fixed = $false; Mode = ''; User = $appUser; Reason = "mysql.exe could not load its password plugin: $($appProbe.Message)" }
    }
    $rootUser = if ($settings.User) { [string]$settings.User } else { 'root' }
    $rootPass = if ($null -ne $settings.Password) { [string]$settings.Password } else { '' }
    $rootProbe = Test-DbLogin -MysqlExe $MysqlExe -User $rootUser -Password $rootPass -TargetHost $DbHost -Port $Port -Database $Database
    if (-not ($rootProbe -and $rootProbe.Ok)) {
        $why = if ($rootProbe) { $rootProbe.Message } else { 'no saved root credentials' }
        return [pscustomobject]@{ Fixed = $false; Mode = ''; User = $appUser; Reason = "the saved $rootUser login failed: $why" }
    }
    if ($Database -notmatch '^[A-Za-z0-9_]+$') {
        return [pscustomobject]@{ Fixed = $false; Mode = ''; User = $appUser; Reason = "unexpected database name: $Database" }
    }
    $newPass = -join ((48..57 + 65..90 + 97..122) | Get-Random -Count 24 | ForEach-Object { [char]$_ })
    $escUser = $appUser.Replace("'", "''")
    $escPass = $newPass.Replace("'", "''")
    $sqlTemplate = @'
CREATE USER IF NOT EXISTS '{0}'@'localhost' IDENTIFIED BY '{1}';
ALTER USER '{0}'@'localhost' IDENTIFIED BY '{1}';
GRANT ALL PRIVILEGES ON `{2}`.* TO '{0}'@'localhost';
FLUSH PRIVILEGES;
'@
    $sql = $sqlTemplate -f $escUser, $escPass, $Database
    $reset = Invoke-MysqlClient -MysqlExe $MysqlExe -User $rootUser -Password $rootPass -DbHost $DbHost -Port $Port -Database $Database -Sql $sql
    if (-not $reset.Ok) {
        return [pscustomobject]@{ Fixed = $false; Mode = ''; User = $appUser; Reason = "resetting the password with the saved $rootUser login failed: $($reset.Message)" }
    }
    $verify = Test-DbLogin -MysqlExe $MysqlExe -User $appUser -Password $newPass -TargetHost $DbHost -Port $Port -Database $Database
    if (-not ($verify -and $verify.Ok)) {
        $why = if ($verify) { $verify.Message } else { 'no result' }
        return [pscustomobject]@{ Fixed = $false; Mode = ''; User = $appUser; Reason = "the new password for '$appUser' did not work: $why" }
    }
    $settings | Add-Member -NotePropertyName AppUser -NotePropertyValue $appUser -Force
    $settings | Add-Member -NotePropertyName AppPassword -NotePropertyValue $newPass -Force
    $settings | ConvertTo-Json -Depth 4 | Set-Content -Path $SettingsPath -Encoding UTF8
    Set-EnvDatabaseCredentials -EnvFile $EnvFile -User $appUser -Password $newPass
    return [pscustomobject]@{ Fixed = $true; Mode = 'reset'; User = $appUser; Reason = '' }
}

function Test-TcpPort {
    param([string]$TargetHost, [int]$TargetPort, [int]$TimeoutMs = 3000)
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $pending = $client.BeginConnect($TargetHost, $TargetPort, $null, $null)
        if (-not $pending.AsyncWaitHandle.WaitOne($TimeoutMs)) { return $false }
        $client.EndConnect($pending)
        return $true
    } catch {
        return $false
    } finally {
        $client.Close()
    }
}

# MySQL 8.4 stops with 1603 on a machine without the Microsoft Visual C++
# 2015-2022 x64 runtime. setup-database.ps1 installs the copy shipped in
# {app}\tools; this test only reports whether that worked.
function Test-VcRuntimeInstalled {
    $paths = @(
        'HKLM:\SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64',
        'HKLM:\SOFTWARE\WOW6432Node\Microsoft\VisualStudio\14.0\VC\Runtimes\x64'
    )
    foreach ($path in $paths) {
        $key = Get-ItemProperty -Path $path -ErrorAction SilentlyContinue
        if ($key -and $key.Installed -eq 1) { return $true }
    }
    # Both files: vcruntime140.dll alone is the older 2015 runtime, and MySQL
    # 8.4 needs vcruntime140_1.dll too.
    $hasMain = Test-Path (Join-Path $env:SystemRoot 'System32\vcruntime140.dll')
    $hasExtra = Test-Path (Join-Path $env:SystemRoot 'System32\vcruntime140_1.dll')
    return ($hasMain -and $hasExtra)
}

function Get-BackendService {
    return (Get-Service -Name $serviceName -ErrorAction SilentlyContinue)
}

function Get-BackendServicePath {
    $svc = Get-CimInstance Win32_Service -Filter "Name='$serviceName'" -ErrorAction SilentlyContinue
    if ($svc) { return [string]$svc.PathName }
    return ''
}

function Get-LogTail {
    param([string]$Path, [int]$Lines = 12)
    if (-not (Test-Path $Path)) { return '' }
    try {
        return ((Get-Content $Path -Tail $Lines -ErrorAction SilentlyContinue) -join "`r`n")
    } catch {
        return ''
    }
}

function Invoke-ServiceRepair {
    $installer = Join-Path $AppDir 'scripts\install-service.ps1'
    $nssm = Join-Path $AppDir 'tools\nssm.exe'
    if (-not (Test-Path $installer)) {
        Warn "Cannot repair the service: $installer is missing."
        return $false
    }
    Write-Report "       Re-running install-service.ps1 (this can take up to two minutes)..."
    try {
        & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $installer `
            -AppDir $AppDir -NssmPath $nssm -EnvFile $envPath -LogsDir $LogsDir -Port $Port
        if ($LASTEXITCODE -eq 0) {
            Write-Report "       install-service.ps1 reported success."
            return $true
        }
        Warn "install-service.ps1 exited with code $LASTEXITCODE; see $(Join-Path $LogsDir 'install-service.log')."
    } catch {
        Warn "Repair attempt failed: $($_.Exception.Message)"
    }
    return $false
}

function Test-Health {
    param([int]$HealthPort)
    $result = [pscustomobject]@{ Ok = $false; Status = 0; Detail = '' }
    $url = "http://127.0.0.1:$HealthPort/api/health"
    try {
        $response = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 10
        $result.Status = [int]$response.StatusCode
        try {
            $body = $response.Content | ConvertFrom-Json
            if ($body.ok) {
                $result.Ok = $true
            } elseif ($body.database -and $body.database.error) {
                $result.Detail = "database unreachable: $($body.database.error)"
            }
        } catch {
            $result.Ok = ($response.StatusCode -eq 200)
        }
    } catch {
        $response = $_.Exception.Response
        if ($response) {
            try {
                $stream = $response.GetResponseStream()
                $reader = New-Object System.IO.StreamReader($stream)
                $text = $reader.ReadToEnd()
                $reader.Dispose()
                $body = $text | ConvertFrom-Json
                $result.Status = [int]$body.StatusCode
                if ($body.database -and $body.database.error) {
                    $result.Detail = "database unreachable: $($body.database.error)"
                } else {
                    $result.Detail = $text
                }
            } catch {
                $result.Detail = $_.Exception.Message
            }
        } else {
            $result.Detail = $_.Exception.Message
        }
    }
    return $result
}

$currentPrincipal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
$isAdmin = $currentPrincipal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

# The shortcut cannot launch an elevated process, so -Repair relaunches itself.
if ($Repair -and -not $isAdmin) {
    try {
        $elevated = "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" -Repair"
        if ($AppDir) { $elevated += " -AppDir `"$AppDir`"" }
        if ($ConfigDir) { $elevated += " -ConfigDir `"$ConfigDir`"" }
        if ($LogsDir) { $elevated += " -LogsDir `"$LogsDir`"" }
        if ($Port -gt 0) { $elevated += " -Port $Port" }
        Start-Process -FilePath 'powershell.exe' -Verb RunAs -ArgumentList $elevated | Out-Null
        exit 2
    } catch {
        Write-Host "Could not start an elevated check: $($_.Exception.Message)"
        Write-Host "Run this shortcut with 'Run as administrator' to allow repairs."
    }
}

Write-Report "DOTr HRIS - installation check"
Write-Report "  Time:    $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')"
Write-Report "  App dir: $AppDir"
Write-Report "  Config:  $ConfigDir"
Write-Report "  Admin:   $isAdmin"
Write-Report "  Repair:  $([bool]$Repair)"
Write-Report ''

# --- 1. Application payload -------------------------------------------------
$exeVersion = 'unknown'
if (Test-Path $appExe) {
    try { $exeVersion = (Get-Item $appExe).VersionInfo.FileVersion } catch {}
    Pass "Application executable found (version $exeVersion)."
} else {
    $anyExe = Get-ChildItem -Path $AppDir -Filter '*.exe' -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -notlike 'unins*' -and $_.Name -ne 'nssm.exe' } |
        Select-Object -First 1
    if ($anyExe) {
        $appExe = $anyExe.FullName
        Pass "Application executable found: $($anyExe.Name) (expected 'DOTr HRIS.exe')."
    } else {
        Fail "Application executable missing from $AppDir. Re-run the setup file."
    }
}

$requiredFiles = @(
    @{ Path = 'resources\backend\server.js'; Label = 'backend server.js' },
    @{ Path = 'resources\backend\node_modules\express\package.json'; Label = 'backend dependencies (express)' },
    @{ Path = 'resources\frontend\dist\index.html'; Label = 'frontend build' },
    @{ Path = 'resources\shared\tableIII.json'; Label = 'shared/tableIII.json' },
    @{ Path = 'tools\nssm.exe'; Label = 'service manager (nssm.exe)' },
    @{ Path = 'scripts\install-service.ps1'; Label = 'install-service.ps1' }
)
foreach ($item in $requiredFiles) {
    $full = Join-Path $AppDir $item.Path
    if (Test-Path $full) {
        Pass "Found $($item.Label)."
    } else {
        Fail "Missing $($item.Label) at $full. Re-run the setup file (a partial copy or an antivirus quarantine can cause this)."
    }
}

# --- 2. Configuration -------------------------------------------------------
$configReadable = $true
if (Test-Path $envPath) {
    Pass "Configuration found: $envPath"
} elseif (Test-Path $ConfigDir) {
    # init-config.ps1 restricts this folder to SYSTEM and Administrators, so a
    # standard user sees the folder but not its files. "Configuration missing"
    # would send the operator to reinstall a healthy machine.
    $configReadable = $false
    Warn "Cannot read the configuration in ${ConfigDir}: the folder is restricted to SYSTEM and Administrators. Run this check as administrator."
} else {
    Fail "Configuration missing: $envPath. Re-run the setup file to generate it."
}

$envMap = if ($configReadable) { Read-EnvFile -Path $envPath } else { @{} }
if ($envMap.Count -gt 0) {
    $requiredKeys = @('SESSION_SECRET', 'DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER')
    foreach ($key in $requiredKeys) {
        if (-not $envMap.ContainsKey($key) -or -not $envMap[$key]) {
            Fail "Configuration key $key is missing or empty in $envPath."
        } elseif ($envMap[$key] -match '^__[A-Z0-9_]+__$') {
            Fail "Configuration key $key still has its placeholder value in $envPath."
        }
    }
    if ($envMap.ContainsKey('SESSION_SECRET') -and $envMap['SESSION_SECRET'].Length -lt 32) {
        Fail "SESSION_SECRET in $envPath is shorter than 32 characters; the backend may refuse to start."
    }
    if (-not $envMap.ContainsKey('DB_PASSWORD') -or -not $envMap['DB_PASSWORD']) {
        if ($envMap['DB_USER'] -and $envMap['DB_USER'] -ne 'root') {
            Fail "DB_PASSWORD is empty in $envPath while DB_USER is '$($envMap['DB_USER'])', so the backend cannot log in. See $ConfigDir\setup-database.log for why the database step did not write the settings, then run the setup again."
        } else {
            Warn "DB_PASSWORD is empty in $envPath. This is only correct for a MySQL root account with no password. See $ConfigDir\setup-database.log if this machine expected a generated password."
        }
    }
    if (-not $envMap['GOOGLE_CLIENT_ID'] -or -not $envMap['GOOGLE_CLIENT_SECRET']) {
        Warn "GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET are empty in $envPath. Google sign-in stays unavailable on this install (the backend answers not_configured)."
    }
    $placeholderWarnings = @(Get-Content $envPath -ErrorAction SilentlyContinue | Where-Object { $_ -match '^\s*#\s*WARNING: new keys need a value' })
    if ($placeholderWarnings.Count -gt 0) {
        Warn "New configuration keys still need values: $($placeholderWarnings -join ' ')"
    }

    if ($Port -le 0 -and $envMap.ContainsKey('PORT') -and $envMap['PORT'] -match '^\d+$') {
        $Port = [int]$envMap['PORT']
    }
}
if ($Port -le 0) { $Port = 5000 }

# --- 3. Database ------------------------------------------------------------
$dbHost = if ($envMap.ContainsKey('DB_HOST') -and $envMap['DB_HOST']) { $envMap['DB_HOST'] } else { 'localhost' }
$settingsPort = 0
$settingsPath = Join-Path $ConfigDir 'db-settings.json'
if (Test-Path $settingsPath) {
    try {
        $recorded = (Get-Content $settingsPath -Raw | ConvertFrom-Json).Port
        if ($recorded) { $settingsPort = [int]$recorded }
    } catch {}
}
$dbPort = 3306
if ($envMap.ContainsKey('DB_PORT') -and $envMap['DB_PORT'] -match '^\d+$') { $dbPort = [int]$envMap['DB_PORT'] }
elseif ($settingsPort -gt 0) { $dbPort = $settingsPort }
$isLocalDb = @('localhost', '127.0.0.1', '::1', '.') -contains $dbHost

$dbReachable = Test-TcpPort -TargetHost $dbHost -TargetPort $dbPort
if ($dbReachable) {
    Pass "Database server reachable at ${dbHost}:$dbPort."
} else {
    Fail "No database server answers at ${dbHost}:$dbPort. Start the MySQL service (e.g. MySQL84) and run this check again."
    # The database step records the port it found; if .env disagrees, the MySQL
    # server is on another port and the backend can never connect.
    if ($settingsPort -gt 0 -and $settingsPort -ne $dbPort) {
        Warn "The database step recorded port $settingsPort in db-settings.json, but $envPath says DB_PORT=$dbPort. Set DB_PORT=$settingsPort in .env, then restart $serviceName."
    }
    if ($isLocalDb) {
        $otherPorts = @(@(3306, 3307, 3308, 3309) | Where-Object { $_ -ne $dbPort -and (Test-TcpPort -TargetHost '127.0.0.1' -TargetPort $_) })
        if ($otherPorts.Count -gt 0) {
            Warn "MySQL answers on 127.0.0.1:$($otherPorts -join ', '). If that is this machine's MySQL, set DB_PORT=$(($otherPorts)[0]) in .env and restart $serviceName."
        }
    }
    # Setup's own database step records why it stopped; without it the operator
    # only sees "nothing answers on 3306" and has to guess.
    $dbSetupLog = Join-Path $ConfigDir 'setup-database.log'
    $dbSetupTail = Get-LogTail -Path $dbSetupLog -Lines 15
    if ($dbSetupTail) {
        Write-Report "       setup-database.log (tail):`r`n$dbSetupTail"
    } else {
        Write-Report "       No $dbSetupLog was written, so the database step did not reach its first error handler."
    }
    if ($isLocalDb -and -not (Test-VcRuntimeInstalled)) {
        Warn "The Microsoft Visual C++ 2015-2022 x64 runtime is not installed, and MySQL 8.4 cannot install without it. Run $AppDir\tools\vc_redist.x64.exe, then run setup again."
    }
    $mysqlMsi = Join-Path $AppDir 'mysql\mysql-8.4.13.1-winx64.msi'
    if (Test-Path $mysqlMsi) {
        Write-Report "       To install MySQL by hand, run: $mysqlMsi"
    }
}

# Login check with the exact credentials in .env. "Reachable" only proves a
# server listens; a wrong DB_PASSWORD still leaves the backend in a restart
# loop with "Access denied for user ...". Report which side is wrong.
if ($dbReachable -and $configReadable -and $envMap.ContainsKey('DB_USER') -and $envMap['DB_USER']) {
    $mysqlClient = Find-MysqlClient
    if (-not $mysqlClient) {
        Warn "Cannot test the database login for user '$($envMap['DB_USER'])': mysql.exe was not found. Add the MySQL bin folder to PATH or set MysqlBin in $ConfigDir\db-settings.json."
    }
    if ($mysqlClient) {
        $probeHost = if ($isLocalDb) { '127.0.0.1' } else { $dbHost }
        $dbName = if ($envMap.ContainsKey('DB_NAME')) { $envMap['DB_NAME'] } else { 'hris' }
        $pluginDir = Get-MysqlPluginDir -MysqlExe $mysqlClient
        Write-Report "       Testing the database login with $mysqlClient (plugin dir: $(if ($pluginDir) { $pluginDir } else { 'none' }))..."
        $loginProbe = Test-DbLogin -MysqlExe $mysqlClient -User $envMap['DB_USER'] -Password $(if ($envMap.ContainsKey('DB_PASSWORD')) { $envMap['DB_PASSWORD'] } else { '' }) -TargetHost $probeHost -Port $dbPort -Database $dbName
        if ($loginProbe.Ok) {
            Pass "Database login works for user '$($envMap['DB_USER'])'."
        } elseif (Test-MySqlClientPluginError -Message $loginProbe.Message) {
            Fail "Could not test the database login for user '$($envMap['DB_USER'])': mysql.exe at $mysqlClient could not load its password plugin: $($loginProbe.Message). This is a problem with the MySQL client tools, not with the account password."
        } else {
            $repaired = $false
            if ($Repair -and $isAdmin) {
                Write-Report "       The database login failed. Trying to repair the credentials from db-settings.json..."
                $repair = Repair-AppDatabaseLogin -MysqlExe $mysqlClient -SettingsPath $settingsPath -EnvFile $envPath -DbHost $probeHost -Port $dbPort -Database $dbName
                if ($repair.Fixed) {
                    if ($repair.Mode -eq 'env') {
                        Pass "Corrected DB_USER/DB_PASSWORD in ${envPath} from db-settings.json (the saved application account logs in)."
                    } else {
                        Pass "Reset the password of MySQL account '$($repair.User)'@'localhost' with the saved root login and updated db-settings.json and ${envPath}."
                    }
                    $repaired = $true
                } else {
                    Write-Report "       Repair failed: $($repair.Reason)"
                }
            }
            if (-not $repaired) {
                $hint = ''
                if (Test-Path $settingsPath) {
                    try {
                        $settings = Get-Content $settingsPath -Raw | ConvertFrom-Json
                        if ($settings.AppUser -and $null -ne $settings.AppPassword) {
                            $altProbe = Test-DbLogin -MysqlExe $mysqlClient -User ([string]$settings.AppUser) -Password ([string]$settings.AppPassword) -TargetHost $probeHost -Port $dbPort -Database $dbName
                            if ($altProbe -and (Test-MySqlClientPluginError -Message $altProbe.Message)) {
                                $hint = " The saved account ($($settings.AppUser)) could not be tested either, because mysql.exe could not load its password plugin."
                            } elseif ($altProbe -and $altProbe.Ok) {
                                $hint = " The account saved in db-settings.json ($($settings.AppUser)) does log in, so .env holds a stale password. Run Start Menu > DOTr HRIS > Check installation with Repair (or the setup again) to rewrite .env, then restart $serviceName."
                            } else {
                                $hint = " The account saved in db-settings.json ($($settings.AppUser)) also fails. Run the setup again so the database step resets the application password."
                            }
                        }
                    } catch {}
                }
                Fail "Database login failed for user '$($envMap['DB_USER'])' in ${envPath}: $($loginProbe.Message).$hint"
            }
        }
    }
}

if ($isLocalDb) {
    $mysqlServices = @(Get-Service -Name 'MySQL*' -ErrorAction SilentlyContinue)
    if ($mysqlServices.Count -eq 0) {
        # Only claim a server answers when the port test above succeeded; the
        # old wording printed both messages in the same report.
        if ($dbReachable) {
            Warn "No MySQL* Windows service is registered, but something answers on ${dbHost}:$dbPort. That is fine only if MySQL runs another way."
        } else {
            Warn "No MySQL* Windows service is registered and nothing answers on ${dbHost}:$dbPort. The MySQL server is not installed on this machine."
        }
    } else {
        $stopped = @($mysqlServices | Where-Object { $_.Status -ne 'Running' })
        if ($stopped.Count -gt 0) {
            $names = ($stopped | ForEach-Object { "$($_.Name) ($($_.Status))" }) -join ', '
            Fail "MySQL service not running: $names. Start it, then re-run this check."
            if ($Repair -and $isAdmin) {
                foreach ($svc in $stopped) {
                    try {
                        Start-Service -Name $svc.Name
                        Pass "Started MySQL service $($svc.Name)."
                    } catch {
                        Warn "Could not start MySQL service $($svc.Name): $($_.Exception.Message)"
                    }
                }
            }
        } else {
            $names = ($mysqlServices | ForEach-Object { $_.Name }) -join ', '
            Pass "MySQL service running: $names"
        }
    }
}

# --- 4. Backend service -----------------------------------------------------
$service = Get-BackendService
$serviceHealthy = $false

if (-not $service) {
    Fail "$serviceName service is not installed. This is why the backend is missing: the setup step that registers it did not complete."
    if ($Repair -and $isAdmin) {
        Write-Report "       Attempting repair..."
        if (Invoke-ServiceRepair) { $service = Get-BackendService }
        if (-not $service) {
            $tail = Get-LogTail -Path (Join-Path $LogsDir 'install-service.log') -Lines 20
            if ($tail) { Write-Report "       install-service.log (tail):`r`n$tail" }
        }
    } else {
        Write-Report "       Run this check as administrator (or use the Start Menu shortcut) to let it retry the service install."
    }
}

if ($service) {
    $servicePath = Get-BackendServicePath
    if ($servicePath -and $servicePath.ToLower().IndexOf($AppDir.ToLower()) -lt 0) {
        Warn "$serviceName is registered against another installation: $servicePath"
    }
    # A service that is still starting is not a failure yet: the backend applies
    # pending schema migrations before it listens, and on a slow machine that
    # kept this report at "StartPending (expected Running)" for a backend that
    # came up a minute later. Only a settled state is reported as a failure.
    if ($service.Status -ne 'Running' -and $service.Status -notin @('Stopped', 'NotFound')) {
        $settleDeadline = (Get-Date).AddSeconds(120)
        while ((Get-Date) -lt $settleDeadline) {
            Start-Sleep -Seconds 3
            $service = Get-BackendService
            if (-not $service -or $service.Status -eq 'Running') { break }
            if ($service.Status -eq 'Stopped') { break }
        }
    }

    if ($service -and $service.Status -eq 'Running') {
        Pass "$serviceName service is running."
        $serviceHealthy = $true
    } else {
        Fail "$serviceName service is $($service.Status) (expected Running)."
        if ($Repair -and $isAdmin) {
            Write-Report "       Attempting repair..."
            if (Invoke-ServiceRepair) {
                $service = Get-BackendService
                if ($service -and $service.Status -eq 'Running') {
                    Pass "$serviceName service is running after repair."
                    $serviceHealthy = $true
                }
            }
        }
        if (-not $serviceHealthy) {
            $tail = Get-LogTail -Path (Join-Path $LogsDir 'backend-err.log') -Lines 15
            if ($tail) { Write-Report "       backend-err.log (tail):`r`n$tail" }
        }
    }
}

# --- 5. Backend health ------------------------------------------------------
if ($serviceHealthy) {
    $health = Test-Health -HealthPort $Port
    if ($health.Ok) {
        Pass "Backend health check passed on http://127.0.0.1:$Port/api/health."
    } else {
        $detail = if ($health.Detail) { " ($($health.Detail))" } else { '' }
        Fail "Backend did not answer /api/health on port ${Port}${detail}."
        if ($health.Detail -like '*database unreachable*') {
            Write-Report "       Fix the database credentials in $envPath, then restart the $serviceName service."
        }
        $tail = Get-LogTail -Path (Join-Path $LogsDir 'backend-err.log') -Lines 15
        if ($tail) { Write-Report "       backend-err.log (tail):`r`n$tail" }
    }
}

# --- Summary ----------------------------------------------------------------
Write-Report ''
if ($failures -eq 0) {
    $suffix = if ($warnings -gt 0) { " ($warnings warning(s))" } else { '' }
    Write-Report "RESULT: PASS - DOTr HRIS is installed and the backend is healthy$suffix."
} else {
    Write-Report "RESULT: FAIL - $failures problem(s), $warnings warning(s). See $(Join-Path $LogsDir 'install-service.log') and $(Join-Path $LogsDir 'backend-err.log')."
}

Save-Report
if ($failures -gt 0) { exit 1 }
exit 0
