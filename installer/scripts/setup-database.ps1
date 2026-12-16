param(
    [Parameter(Mandatory = $true)][string]$MsiPath,
    [Parameter(Mandatory = $true)][string]$DataDir,
    [Parameter(Mandatory = $true)][string]$ConfigDir
)

$ErrorActionPreference = 'Stop'
$AppDir = Split-Path -Parent $PSScriptRoot

# [Run] in hris.iss runs hidden and Inno ignores the exit code, so an abort
# would otherwise be invisible: record the reason where the operator looks.
$setupLog = Join-Path $ConfigDir 'setup-database.log'
trap {
    $line = "[$(Get-Date -Format s)] $($_.Exception.Message)"
    Write-Host $line
    try { Add-Content -Path $setupLog -Value $line -Encoding UTF8 } catch {}
    exit 1
}

# A bare "msiexec failed with code 1603" sends the operator to a multi-megabyte
# log. Windows Installer records the real cause just before the "Return value 3"
# marker, so quote those lines in the report (install-check.txt shows the tail of
# setup-database.log, which is all an operator can screenshot from a locked VM).
function Get-MsiFailureDetail {
    param([string]$Path, [int]$Context = 12)
    if (-not (Test-Path $Path)) { return '' }
    try { $lines = @(Get-Content -Path $Path -ErrorAction Stop) } catch { return '' }
    if ($lines.Count -eq 0) { return '' }
    $index = -1
    for ($i = $lines.Count - 1; $i -ge 0; $i--) {
        if ($lines[$i] -match 'Return value 3\.') { $index = $i; break }
    }
    if ($index -lt 0) {
        for ($i = $lines.Count - 1; $i -ge 0; $i--) {
            if ($lines[$i] -match '^\s*Error \d{4}') { $index = $i; break }
        }
    }
    if ($index -lt 0) { return '' }
    $start = [Math]::Max(0, $index - $Context)
    $picked = New-Object System.Collections.Generic.List[string]
    for ($i = $start; $i -le $index; $i++) {
        $line = ([string]$lines[$i]).Trim()
        if ($line) { $picked.Add($line) | Out-Null }
    }
    return ($picked -join "`r`n")
}

# MySQL 8.4 ships no runtime of its own; without the VC++ 2019/2022 runtime the
# MSI stops with 1603. Its launch condition reads Major = 14 and Minor >= 20
# from HKLM\SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64 (and the
# 32-bit view), so this check must read the same values. The old check accepted
# System32\vcruntime140*.dll, but other programs can copy those files without
# registering the runtime; setup then skipped vc_redist and the MSI failed with
# "requires Visual Studio 2019 x64 Redistributable" on the test PC (1.3.13).
function Test-VcRuntime {
    $paths = @(
        'HKLM:\SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64',
        'HKLM:\SOFTWARE\WOW6432Node\Microsoft\VisualStudio\14.0\VC\Runtimes\x64'
    )
    foreach ($path in $paths) {
        $key = Get-ItemProperty -Path $path -ErrorAction SilentlyContinue
        if ($key -and [int]$key.Major -eq 14 -and [int]$key.Minor -ge 20) { return $true }
    }
    return $false
}

# Setup ships vc_redist.x64.exe next to nssm.exe. Installing it here is what
# keeps a clean machine (no Visual Studio, no MySQL) from reaching the 1603
# state at all, instead of explaining the failure after the fact.
function Install-VcRuntime {
    $vcRedist = Join-Path (Split-Path $PSScriptRoot -Parent) 'tools\vc_redist.x64.exe'
    if (-not (Test-Path $vcRedist)) {
        return "No Visual C++ 2015-2022 x64 runtime is installed and $vcRedist is missing, so MySQL cannot install."
    }

    Write-Host 'Installing the Microsoft Visual C++ 2015-2022 x64 runtime that MySQL requires...'
    $vcProc = Start-Process -FilePath $vcRedist -ArgumentList '/install', '/quiet', '/norestart' -Wait -PassThru
    try { Add-Content -Path $setupLog -Value "[$(Get-Date -Format s)] vc_redist.x64.exe exit code $($vcProc.ExitCode)" -Encoding UTF8 } catch {}

    # 0 = installed, 1638 = a newer version is already present,
    # 3010 = installed and Windows asks for a restart.
    if ($vcProc.ExitCode -notin @(0, 1638, 3010)) {
        Write-Host "vc_redist.x64.exe returned code $($vcProc.ExitCode); continuing."
    }

    # The marker key appears once the install finishes writing it.
    $deadline = (Get-Date).AddSeconds(20)
    while ((Get-Date) -lt $deadline) {
        if (Test-VcRuntime) { return '' }
        Start-Sleep -Seconds 2
    }
    return "vc_redist.x64.exe ran (exit code $($vcProc.ExitCode)) but the Visual C++ 2015-2022 x64 runtime is still not registered. Restart Windows, then run setup again."
}

$mysqlDir = Split-Path $MsiPath -Parent
$schemaFile = Join-Path $mysqlDir 'schema.sql'
$seedFile = Join-Path $mysqlDir 'seed.sql'

# Run a native program and return its exit code plus merged output. While
# $ErrorActionPreference is 'Stop', any line a native tool writes to stderr
# becomes a terminating NativeCommandError (mysqld logs to stderr, and mysql
# always warns about --password on the command line), so the preference is
# relaxed for the call and the exit code carries the result.
function Invoke-Native {
    param(
        [string]$FilePath,
        [string[]]$Arguments
    )
    $prevPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $output = & $FilePath @Arguments 2>&1
        return [pscustomobject]@{ ExitCode = $LASTEXITCODE; Output = ($output | Out-String) }
    } finally {
        $ErrorActionPreference = $prevPreference
    }
}

# Database helper through the backend's own mysql2 driver (db-tool.js run by
# the app executable as Node). An existing MySQL service on a PC may have no
# MySQL 8 mysql.exe, and an old client (for example XAMPP/MariaDB) cannot load
# the caching_sha2_password plugin that MySQL 8 accounts use. The helper does
# not depend on any mysql.exe on the machine.
function Invoke-DbTool {
    param([hashtable]$DbEnv, [int]$TimeoutMs = 60000)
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

function Test-NodeDbLogin {
    param([string]$User = 'root', [string]$Password = '', [int]$Port = 3306, [string]$Database = '')
    return Invoke-DbTool -DbEnv @{
        HRIS_DB_CMD      = 'probe'
        HRIS_DB_HOST     = '127.0.0.1'
        HRIS_DB_PORT     = $Port
        HRIS_DB_USER     = $User
        HRIS_DB_PASSWORD = $Password
        HRIS_DB_NAME     = $Database
    } -TimeoutMs 20000
}

function New-NodeAppUser {
    param([string]$RootUser = 'root', [string]$RootPassword, [int]$Port, [string]$Database = 'hris', [string]$AppUser = 'hris')
    $newPass = -join ((48..57 + 65..90 + 97..122) | Get-Random -Count 24 | ForEach-Object { [char]$_ })
    $r = Invoke-DbTool -DbEnv @{
        HRIS_DB_CMD       = 'setup-app-user'
        HRIS_DB_HOST      = '127.0.0.1'
        HRIS_DB_PORT      = $Port
        HRIS_DB_USER      = $RootUser
        HRIS_DB_PASSWORD  = $RootPassword
        HRIS_DB_NAME      = $Database
        HRIS_APP_USER     = $AppUser
        HRIS_APP_PASSWORD = $newPass
    }
    if (-not $r.Ok) { throw $r.Error }
    return $newPass
}

function Bootstrap-SchemaNode {
    param([string]$RootUser = 'root', [string]$Password, [string]$Database, [int]$Port = 3306)
    $q = Invoke-DbTool -DbEnv @{
        HRIS_DB_CMD      = 'query'
        HRIS_DB_HOST     = '127.0.0.1'
        HRIS_DB_PORT     = $Port
        HRIS_DB_USER     = $RootUser
        HRIS_DB_PASSWORD = $Password
        HRIS_DB_SQL      = "SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema='$Database' AND table_name='users';"
    }
    if (-not $q.Ok) { throw "Failed to inspect database '$Database': $($q.Error)" }
    $count = 0
    if ($q.Rows -and @($q.Rows).Count -gt 0) { $count = [int](@($q.Rows)[0].n) }
    if ($count -ge 1) {
        Write-Host "Schema already present in $Database; skipping bootstrap."
        return
    }
    $c = Invoke-DbTool -DbEnv @{
        HRIS_DB_CMD      = 'query'
        HRIS_DB_HOST     = '127.0.0.1'
        HRIS_DB_PORT     = $Port
        HRIS_DB_USER     = $RootUser
        HRIS_DB_PASSWORD = $Password
        HRIS_DB_SQL      = "CREATE DATABASE IF NOT EXISTS $Database CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
    }
    if (-not $c.Ok) { throw "Failed to create database ${Database}: $($c.Error)" }
    foreach ($file in @($schemaFile, $seedFile)) {
        if (-not (Test-Path -LiteralPath $file)) {
            Write-Host "SQL file not found, skipping: $file"
            continue
        }
        Write-Host "Importing $file into $Database..."
        $r = Invoke-DbTool -DbEnv @{
            HRIS_DB_CMD      = 'execfile'
            HRIS_DB_HOST     = '127.0.0.1'
            HRIS_DB_PORT     = $Port
            HRIS_DB_USER     = $RootUser
            HRIS_DB_PASSWORD = $Password
            HRIS_DB_NAME     = $Database
            HRIS_DB_SQL_FILE = $file
        } -TimeoutMs 180000
        if (-not $r.Ok) { throw "Failed to import ${file}: $($r.Error)" }
    }
    Write-Host "Bootstrapped schema and reference data into $Database."
}

# mysql.exe looks for account plugins such as caching_sha2_password.dll inside
# lib\plugin next to bin. A client found elsewhere (PATH, a copied exe) fails
# with "Plugin caching_sha2_password could not be loaded", so pass the folder
# explicitly when it exists.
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

function Invoke-MySql {
    param(
        [string]$MysqlExe,
        [string]$Password,
        [string[]]$Arguments,
        [int]$Port = 3306
    )
    # The port and TCP are explicit: mysql.exe otherwise uses the default 3306
    # (or a named pipe), so an existing server on another port would be missed.
    $cliArgs = @('-u', 'root', "--password=$Password", '--protocol=TCP', '--host=127.0.0.1', "--port=$Port")
    $pluginDir = Get-MysqlPluginDir -MysqlExe $MysqlExe
    if ($pluginDir) { $cliArgs += "--plugin-dir=$pluginDir" }
    return Invoke-Native -FilePath $MysqlExe -Arguments ($cliArgs + $Arguments)
}

function Test-TcpPort {
    param([int]$Port, [string]$DbHost = '127.0.0.1', [int]$TimeoutMs = 2000)
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $pending = $client.BeginConnect($DbHost, $Port, $null, $null)
        if (-not $pending.AsyncWaitHandle.WaitOne($TimeoutMs)) { return $false }
        $client.EndConnect($pending)
        return $true
    } catch {
        return $false
    } finally {
        $client.Close()
    }
}

# The port an existing service really listens on. A second instance, or a
# my.ini that sets a custom port, is common on office machines; assuming 3306
# wrote a .env the backend could never use (then "No database server answers at
# localhost:3306" on every later check).
function Get-MySqlServicePort {
    param([string]$ServiceName)
    $candidates = @()
    $pathName = (Get-CimInstance Win32_Service -Filter "Name='$ServiceName'" -ErrorAction SilentlyContinue).PathName
    if ($pathName -match '(?i)--defaults-file\s*=\s*"?([^"]+?\.ini)"?') { $candidates += $matches[1] }
    $candidates += @(
        'C:\ProgramData\MySQL\MySQL Server 8.4\my.ini',
        'C:\ProgramData\MySQL\MySQL Server 8.0\my.ini',
        'C:\ProgramData\MySQL\MySQL Server 5.7\my.ini',
        'C:\Program Files\MySQL\MySQL Server 8.4\my.ini',
        'C:\Program Files\MySQL\MySQL Server 8.0\my.ini'
    )
    foreach ($ini in $candidates) {
        if (-not (Test-Path $ini)) { continue }
        $inServerSection = $false
        foreach ($line in (Get-Content $ini -ErrorAction SilentlyContinue)) {
            if ($line -match '^\s*\[(.+?)\]\s*$') {
                $inServerSection = ($matches[1] -match '(?i)^(mysqld|server|mysqld-8\.[0-9])$')
                continue
            }
            if ($inServerSection -and $line -match '(?i)^\s*port\s*=\s*(\d+)\s*(#.*)?$') { return [int]$matches[1] }
        }
    }
    return 0
}

function Invoke-SqlFile {
    param(
        [string]$MysqlExe,
        [string]$Password,
        [string]$Database,
        [string]$SqlFile,
        [int]$Port = 3306
    )
    if (-not (Test-Path $SqlFile)) {
        Write-Host "SQL file not found, skipping: $SqlFile"
        return
    }
    Write-Host "Importing $SqlFile into $Database..."
    $sqlPath = $SqlFile -replace '\\','/'
    # `source` takes the rest of the line as the file name, so the space in
    # "C:\Program Files\DOTr HRIS" is fine - but do not add quotes: the mysql
    # client treats them as part of the name (MySQL manual, mysql Client
    # Commands). The character set is stated so non-ASCII seed values survive.
    $r = Invoke-MySql -MysqlExe $MysqlExe -Password $Password -Port $Port -Arguments @('--default-character-set=utf8mb4', $Database, '-e', "source $sqlPath")
    if ($r.ExitCode -ne 0) {
        throw "Failed to import $SqlFile (exit $($r.ExitCode)): $($r.Output.Trim())"
    }
}

function Test-TableExists {
    param(
        [string]$MysqlExe,
        [string]$Password,
        [string]$Database,
        [string]$Table,
        [int]$Port = 3306
    )
    $r = Invoke-MySql -MysqlExe $MysqlExe -Password $Password -Port $Port -Arguments @(
        '-N', '-B', $Database, '-e',
        "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='$Database' AND table_name='$Table';"
    )
    return ($r.Output -match '(?m)^\s*1\s*$')
}

function Test-MySqlLogin {
    param(
        [string]$MysqlExe,
        [string]$Password,
        [int]$Port = 3306
    )
    return ((Invoke-MySql -MysqlExe $MysqlExe -Password $Password -Port $Port -Arguments @('-N', '-B', '-e', 'SELECT 1;')).ExitCode -eq 0)
}

function Test-DbUserLogin {
    param(
        [string]$MysqlExe,
        [string]$User,
        [string]$Password,
        [int]$Port,
        [string]$Database
    )
    $cliArgs = @(
        '-u', $User, "--password=$Password", '--protocol=TCP', '--host=127.0.0.1',
        "--port=$Port", $Database, '-N', '-B', '-e', 'SELECT 1;'
    )
    $pluginDir = Get-MysqlPluginDir -MysqlExe $MysqlExe
    if ($pluginDir) { $cliArgs += "--plugin-dir=$pluginDir" }
    $r = Invoke-Native -FilePath $MysqlExe -Arguments $cliArgs
    return ($r.ExitCode -eq 0)
}

# The application does not need root: all of its tables live in one database.
# A dedicated user limits the damage if the application password leaks, and the
# app (including every migration and mysqldump backup) works with rights on that
# database alone. Root stays in db-settings.json because setup itself needs it.
function Set-AppDatabaseUser {
    param(
        [string]$MysqlExe,
        [string]$RootPassword,
        [int]$Port,
        [string]$Database = 'hris'
    )
    $appUser = 'hris'
    $appPassword = -join ((48..57 + 65..90 + 97..122) | Get-Random -Count 24 | ForEach-Object { [char]$_ })
    $statements = @(
        "CREATE USER IF NOT EXISTS '$appUser'@'localhost' IDENTIFIED BY '$appPassword';",
        "ALTER USER '$appUser'@'localhost' IDENTIFIED BY '$appPassword';",
        "GRANT ALL PRIVILEGES ON ``$Database``.* TO '$appUser'@'localhost';",
        'FLUSH PRIVILEGES;'
    )
    foreach ($statement in $statements) {
        $r = Invoke-MySql -MysqlExe $MysqlExe -Password $RootPassword -Port $Port -Arguments @('-e', $statement)
        if ($r.ExitCode -ne 0) {
            throw "Failed to prepare MySQL user '$appUser' (exit $($r.ExitCode)): $($r.Output.Trim())"
        }
    }
    # Verified before the settings are written: .env must never point at an
    # account that cannot log in.
    if (-not (Test-DbUserLogin -MysqlExe $MysqlExe -User $appUser -Password $appPassword -Port $Port -Database $Database)) {
        throw "The new MySQL user '$appUser' could not log in to $Database after it was created."
    }
    return $appPassword
}

function Bootstrap-Schema {
    param(
        [string]$MysqlExe,
        [string]$Password,
        [string]$Database,
        [int]$Port = 3306
    )
    if (Test-TableExists -MysqlExe $MysqlExe -Password $Password -Database $Database -Table 'users' -Port $Port) {
        Write-Host "Schema already present in $Database; skipping bootstrap."
        return
    }
    # Ensure the database exists.
    $r = Invoke-MySql -MysqlExe $MysqlExe -Password $Password -Port $Port -Arguments @('-e', "CREATE DATABASE IF NOT EXISTS $Database CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;")
    if ($r.ExitCode -ne 0) {
        throw "Failed to create database $Database (exit $($r.ExitCode)): $($r.Output.Trim())"
    }
    Invoke-SqlFile -MysqlExe $MysqlExe -Password $Password -Database $Database -SqlFile $schemaFile -Port $Port
    Invoke-SqlFile -MysqlExe $MysqlExe -Password $Password -Database $Database -SqlFile $seedFile -Port $Port
    Write-Host "Bootstrapped schema and reference data into $Database."
}

# A MySQL service whose binary is gone is a leftover from an uninstalled MySQL:
# Windows keeps the service registration, but it can never start or accept a
# connection. Leaving it would block setup from installing the bundled MySQL84
# forever, so it is removed here. A service with a real binary is never touched.
function Remove-OrphanMySqlService {
    param([string]$ServiceName, [string]$PathName)
    $exePath = $null
    if ($PathName -and $PathName -match '(?i)"?([A-Z]:\\[^"]*?\.exe)') { $exePath = $matches[1] }
    if ($exePath -and (Test-Path $exePath)) { return $false }
    $reason = if ($exePath) { "binary missing: $exePath" } else { 'no binary path recorded' }
    Write-Host "MySQL service '$ServiceName' is a leftover ($reason); removing it."
    try { Add-Content -Path $setupLog -Value "[$(Get-Date -Format s)] MySQL service '$ServiceName' is a leftover ($reason); removing the service so setup can install MySQL84." -Encoding UTF8 } catch {}
    $r = Invoke-Native -FilePath 'sc.exe' -Arguments @('delete', $ServiceName)
    if ($r.ExitCode -ne 0) {
        Write-Host "Could not remove leftover MySQL service '$ServiceName' (exit $($r.ExitCode)): $($r.Output.Trim())"
        return $false
    }
    # Windows can keep the name while the service is marked for deletion.
    $goneDeadline = (Get-Date).AddSeconds(15)
    while ((Get-Date) -lt $goneDeadline -and (Get-Service -Name $ServiceName -ErrorAction SilentlyContinue)) {
        Start-Sleep -Seconds 1
    }
    return ($null -eq (Get-Service -Name $ServiceName -ErrorAction SilentlyContinue))
}

$mysqlServices = @(Get-Service -Name 'MySQL*' -ErrorAction SilentlyContinue)
if ($mysqlServices.Count -gt 0) {
    $remaining = @()
    foreach ($ms in $mysqlServices) {
        $msPath = (Get-CimInstance Win32_Service -Filter "Name='$($ms.Name)'" -ErrorAction SilentlyContinue).PathName
        if (Remove-OrphanMySqlService -ServiceName $ms.Name -PathName $msPath) { continue }
        $remaining += $ms
    }
    $mysqlServices = $remaining
}
if ($mysqlServices.Count -gt 0) {
    # Prefer a service that is already running: a stopped leftover service must
    # not hide a healthy instance on the same machine.
    $svc = $mysqlServices | Where-Object { $_.Status -eq 'Running' } | Select-Object -First 1
    if (-not $svc) { $svc = $mysqlServices | Select-Object -First 1 }
    $port = 3306

    $password = ''
    $appUserStored = $null
    $appPasswordStored = $null
    $existingSettings = Join-Path $ConfigDir 'db-settings.json'
    if (Test-Path $existingSettings) {
        try {
            $prev = Get-Content $existingSettings -Raw | ConvertFrom-Json
            if ($null -ne $prev.Password) { $password = [string]$prev.Password }
            if ($prev.Port) { $port = [int]$prev.Port }
            if ($prev.AppUser) { $appUserStored = [string]$prev.AppUser }
            if ($null -ne $prev.AppPassword) { $appPasswordStored = [string]$prev.AppPassword }
        } catch {}
    }
    if (-not $password) {
        $existingEnv = Join-Path $ConfigDir '.env'
        if (Test-Path $existingEnv) {
            try {
                $line = Get-Content $existingEnv | Where-Object { $_ -match '^DB_PASSWORD=' } | Select-Object -First 1
                if ($line) { $password = $line.Substring('DB_PASSWORD='.Length) }
            } catch {}
        }
    }

    # Locate mysql.exe: known install dirs, any MySQL folder under Program Files,
    # the installer's registry record, the service's own binary path, then PATH.
    # An existing MySQL may live anywhere, and without its client the script
    # cannot tell whether the stored password works - the case that left a
    # machine with an empty DB_USER/DB_PASSWORD in .env.
    $mysqlExe = $null
    $exeCandidates = @(
        'C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe',
        'C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe',
        'C:\Program Files\MySQL\MySQL Server 5.7\bin\mysql.exe'
    )
    foreach ($root in @('C:\Program Files\MySQL', 'C:\Program Files (x86)\MySQL', "$env:ProgramFiles\MySQL")) {
        if (-not $root -or -not (Test-Path $root)) { continue }
        foreach ($dir in @(Get-ChildItem -Path $root -Directory -ErrorAction SilentlyContinue)) {
            $exeCandidates += (Join-Path $dir.FullName 'bin\mysql.exe')
        }
    }
    foreach ($regRoot in @('HKLM:\SOFTWARE\MySQL AB', 'HKLM:\SOFTWARE\WOW6432Node\MySQL AB')) {
        foreach ($key in @(Get-ChildItem -Path $regRoot -ErrorAction SilentlyContinue)) {
            $location = (Get-ItemProperty -Path $key.PSPath -ErrorAction SilentlyContinue).Location
            if ($location) { $exeCandidates += (Join-Path $location 'bin\mysql.exe') }
        }
    }
    $servicePath = (Get-CimInstance Win32_Service -Filter "Name='$($svc.Name)'" -ErrorAction SilentlyContinue).PathName
    if ($servicePath -match '(?i)"?([A-Z]:\\[^"]*?)\\mysqld?(-nt)?\.exe') {
        $exeCandidates += (Join-Path $matches[1] 'mysql.exe')
    }
    # Some installs are a zip unpacked anywhere (XAMPP, Laragon, a D: drive), so
    # the usual relative spots on every fixed drive are searched too.
    $wildcardCandidates = @()
    foreach ($drive in @(Get-PSDrive -PSProvider FileSystem -ErrorAction SilentlyContinue)) {
        if ($drive.Root -notmatch '^[A-Z]:\\$') { continue }
        $root = $drive.Root
        $wildcardCandidates += @(
            (Join-Path $root 'mysql\bin\mysql.exe'),
            (Join-Path $root 'xampp\mysql\bin\mysql.exe'),
            (Join-Path $root 'laragon\bin\mysql\*\bin\mysql.exe'),
            (Join-Path $root 'Program Files\MySQL\*\bin\mysql.exe'),
            (Join-Path $root 'MySQL\*\bin\mysql.exe')
        )
    }
    foreach ($pattern in $wildcardCandidates) {
        $hit = @(Resolve-Path -Path $pattern -ErrorAction SilentlyContinue) | Select-Object -First 1
        if ($hit) { $exeCandidates += $hit.Path }
    }
    foreach ($candidate in $exeCandidates) {
        if ($candidate -and (Test-Path $candidate) -and (Test-MySql8Client -Exe $candidate)) { $mysqlExe = $candidate; break }
    }
    if (-not $mysqlExe) {
        foreach ($candidate in $exeCandidates) {
            if ($candidate -and (Test-Path $candidate) -and (Get-MysqlPluginDir -MysqlExe $candidate)) { $mysqlExe = $candidate; break }
        }
    }
    if (-not $mysqlExe) {
        foreach ($candidate in $exeCandidates) {
            if ($candidate -and (Test-Path $candidate)) { $mysqlExe = $candidate; break }
        }
    }
    if (-not $mysqlExe) {
        $onPath = Get-Command mysql.exe -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($onPath) { $mysqlExe = $onPath.Source }
    }
    if (-not $mysqlExe) {
        # Say what the service points at: on a machine whose MySQL folder was
        # removed, the service stays registered but nothing can run or connect.
        $binNote = 'The service has no recorded binary path.'
        if ($servicePath) {
            $binNote = "The service binary path is: $servicePath"
            if ($servicePath -match '(?i)"?([A-Z]:\\[^"]*?\.exe)') {
                $binNote += " (binary present: $(Test-Path $matches[1]))"
            }
        }
        Write-Host "MySQL client: not found. $binNote"
        try { Add-Content -Path $setupLog -Value "[$(Get-Date -Format s)] MySQL client not found. $binNote" -Encoding UTF8 } catch {}
    } else {
        Write-Host "MySQL client: $mysqlExe"
    }

    # A stopped service answers nothing. Starting it here is the same repair
    # check-install.ps1 attempts, and it removes the most common reason this
    # step reported no usable database.
    if ($svc.Status -ne 'Running') {
        Write-Host "MySQL service '$($svc.Name)' is $($svc.Status); trying to start it..."
        try {
            Start-Service -Name $svc.Name -ErrorAction Stop
            $readyDeadline = (Get-Date).AddSeconds(30)
            while ((Get-Date) -lt $readyDeadline) {
                $svc = Get-Service -Name $svc.Name -ErrorAction SilentlyContinue
                if ($svc -and $svc.Status -eq 'Running') { break }
                Start-Sleep -Seconds 2
            }
        } catch {
            $startProblem = "Could not start MySQL service '$($svc.Name)': $($_.Exception.Message)"
            Write-Host $startProblem
            try { Add-Content -Path $setupLog -Value "[$(Get-Date -Format s)] WARNING: $startProblem" -Encoding UTF8 } catch {}
        }
    }

    # The existing server may listen on any port. Order of preference: the port
    # its my.ini declares, then what an earlier setup recorded, then the usual
    # defaults. The port that accepts a login with the stored password wins;
    # otherwise the first one that accepts a TCP connection is used.
    $portCandidates = @()
    $iniPort = 0
    try { $iniPort = Get-MySqlServicePort -ServiceName $svc.Name } catch {}
    if ($iniPort -gt 0) { $portCandidates += $iniPort }
    if ($port -gt 0) { $portCandidates += $port }
    $portCandidates += @(3306, 3307, 3308, 3309)
    $portCandidates = @($portCandidates | Where-Object { $_ -gt 0 } | Select-Object -Unique)

    $loginPort = $null
    foreach ($candidatePort in $portCandidates) {
        if ((Test-NodeDbLogin -User 'root' -Password $password -Port $candidatePort).Ok) { $loginPort = $candidatePort; break }
    }
    if ($loginPort) {
        $port = $loginPort
        Write-Host "Existing MySQL service '$($svc.Name)' answers on port $port."
    } else {
        foreach ($candidatePort in $portCandidates) {
            if (Test-TcpPort -Port $candidatePort) { $port = $candidatePort; break }
        }
        try { Add-Content -Path $setupLog -Value "[$(Get-Date -Format s)] Using port $port for existing MySQL service '$($svc.Name)'." -Encoding UTF8 } catch {}
    }

    $result = @{
        Installed = $false
        Host      = 'localhost'
        Port      = $port
        Name      = 'hris'
        User      = 'root'
        Password  = $password
        Service   = $svc.Name
        MysqlBin  = $(if ($mysqlExe) { Split-Path -Parent $mysqlExe } else { '' })
    }
    $bootstrapProblem = $null
    $rootLogin = Test-NodeDbLogin -User 'root' -Password $password -Port $port
    if (-not $rootLogin.Ok) {
        $bootstrapProblem = "MySQL service '$($svc.Name)' was found, but root login failed with the password stored in $ConfigDir\.env / db-settings.json ($($rootLogin.Error)), so the schema was not checked or imported. Start the service if it is stopped; if its root password is different, set DB_PASSWORD to the right value in $ConfigDir\.env and restart HRIS-Backend. If that instance is not the one HRIS should use, stop and remove its service so setup provisions a private MySQL84."
    }
    if ($bootstrapProblem) {
        $bootstrapProblem = "$bootstrapProblem (server port $port)"
        Write-Host $bootstrapProblem
        try { Add-Content -Path $setupLog -Value "[$(Get-Date -Format s)] WARNING: $bootstrapProblem" -Encoding UTF8 } catch {}
    } else {
        Bootstrap-SchemaNode -RootUser 'root' -Password $password -Database 'hris' -Port $port
    }

    # Root stays setup's account. The application gets its own, which is kept
    # when it still logs in, so an upgrade does not change a working .env.
    if (-not $bootstrapProblem) {
        $appUser = 'root'
        $appPassword = $password
        if ($appUserStored -and $appPasswordStored -and
            (Test-NodeDbLogin -User $appUserStored -Password $appPasswordStored -Port $port -Database 'hris').Ok) {
            $appUser = $appUserStored
            $appPassword = $appPasswordStored
            Write-Host "Application database user '$appUser' still works; keeping it."
        } else {
            try {
                $appPassword = New-NodeAppUser -RootUser 'root' -RootPassword $password -Port $port -Database 'hris'
                $appUser = 'hris'
                Write-Host "Created the application database user '$appUser' (rights on hris only)."
            } catch {
                $msg = "Could not create a dedicated MySQL user; the application keeps using root. $($_.Exception.Message)"
                Write-Host $msg
                try { Add-Content -Path $setupLog -Value "[$(Get-Date -Format s)] WARNING: $msg" -Encoding UTF8 } catch {}
                $appUser = 'root'
                $appPassword = $password
            }
        }
        $result.AppUser = $appUser
        $result.AppPassword = $appPassword
        $result | ConvertTo-Json | Set-Content (Join-Path $ConfigDir 'db-settings.json')
    }

    # Do not report success for a database the setup could not use. The old
    # code exited 0 here even when no client was found or the login failed, so
    # init-config.ps1 then wrote .env from that unusable state and the backend
    # died with "Access denied for user ''@'localhost'". Exit code 2 keeps the
    # Inno run going (it ignores the code) but records the failure for
    # install-check.txt.
    if ($bootstrapProblem) {
        try { Add-Content -Path $setupLog -Value "[$(Get-Date -Format s)] FAILED: the existing MySQL service could not be used, so the database settings were not written." -Encoding UTF8 } catch {}
        exit 2
    }
    Write-Host "Existing MySQL service '$($svc.Name)' found; leaving it untouched."
    exit 0
}

if (-not (Test-Path $MsiPath)) {
    throw "MySQL MSI not found: $MsiPath"
}

# A server on 3306 that has no MySQL* service (renamed service, client-only
# config, MariaDB) would be mistaken for the new instance: the readiness ping
# and the ALTER USER below would hit that other server. Refuse before touching
# anything.
$probe = New-Object System.Net.Sockets.TcpClient
try {
    $probe.Connect('127.0.0.1', 3306)
    $portInUse = $true
} catch {
    $portInUse = $false
} finally {
    $probe.Dispose()
}
if ($portInUse) {
    throw "Something is already listening on 127.0.0.1:3306, but no MySQL* service was found. Stop that server (or register it as a service named MySQL84) and rerun setup. Nothing was installed."
}

# --- Preflight for a fresh machine ------------------------------------------
# Windows Installer answers most environment problems with the same "1603" and a
# log, so the three conditions that cause it on a new machine are checked first
# and named in setup-database.log (which install-check.txt prints the tail of).
$preflightProblems = New-Object System.Collections.Generic.List[string]

# 1. A pending restart: Windows can refuse an MSI while a previous install or
#    Windows Update waits for a reboot. The flag is often stale (a driver or an
#    update left PendingFileRenameOperations behind), so it is logged as a note
#    and the install still runs. Blocking here stopped a machine whose service
#    cleanup itself had just finished; if msiexec really refuses, the failure
#    message below names the pending restart as the likely cause.
$pendingReboot = $false
$pendingReasons = @()
foreach ($signal in @(
    @{ Path = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\RebootPending'; Name = 'a Windows component install (CBS)' },
    @{ Path = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired'; Name = 'Windows Update' }
)) {
    if (Test-Path $signal.Path) { $pendingReboot = $true; $pendingReasons += $signal.Name }
}
$pendingRenames = Get-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\Session Manager' -Name PendingFileRenameOperations -ErrorAction SilentlyContinue
if ($pendingRenames -and @($pendingRenames.PendingFileRenameOperations).Count -gt 0) {
    $pendingReboot = $true
    $pendingReasons += 'PendingFileRenameOperations'
}
if ($pendingReboot) {
    $note = "Windows reports a pending restart ($($pendingReasons -join ', ')); the MySQL install is still attempted. If it fails, restart Windows and run setup again."
    Write-Host $note
    try { Add-Content -Path $setupLog -Value "[$(Get-Date -Format s)] NOTE: $note" -Encoding UTF8 } catch {}
}

# 2. The Windows Installer service itself.
$msiService = Get-Service -Name 'msiserver' -ErrorAction SilentlyContinue
if (-not $msiService -or $msiService.StartType -eq 'Disabled') {
    $preflightProblems.Add('The Windows Installer service (msiserver) is missing or disabled, so no MSI can be installed.')
}

# 3. Free space on the drive that holds MySQL. Program files, the data
#    directory (in ProgramData\HRIS) and the MSI's temporary copy add up.
$driveLetter = (Split-Path -Qualifier $MsiPath).TrimEnd(':')
$freeGb = 0
$driveInfo = Get-PSDrive -Name $driveLetter -ErrorAction SilentlyContinue
if ($driveInfo -and $driveInfo.Free) { $freeGb = [math]::Round($driveInfo.Free / 1GB, 1) }
if ($freeGb -lt 2) {
    $preflightProblems.Add("Only $freeGb GB of free space is left on $($driveLetter):, and MySQL plus its data files need about 2 GB.")
}

if ($preflightProblems.Count -gt 0) {
    $joined = ($preflightProblems -join ' ')
    try { Add-Content -Path $setupLog -Value "[$(Get-Date -Format s)] $joined" -Encoding UTF8 } catch {}
    throw "The database cannot be installed on this computer yet. $joined Nothing was installed."
}

# A clean Windows has no Visual C++ runtime, and the MySQL MSI stops with 1603
# without it. Install the shipped redistributable first, then the database.
if (-not (Test-VcRuntime)) {
    $vcProblem = Install-VcRuntime
    if ($vcProblem) { throw $vcProblem }
    Write-Host 'Microsoft Visual C++ 2015-2022 x64 runtime is now installed.'
}

# Names the MSI-based work that currently holds Windows Installer, so a
# persistent 1618 names the blocker instead of only the error code.
function Get-MsiBusyDetail {
    $lines = @()
    try {
        $procs = @(Get-CimInstance Win32_Process -Filter "Name='msiexec.exe'" -ErrorAction SilentlyContinue)
        foreach ($p in $procs) {
            $cmd = [string]$p.CommandLine
            if ($cmd -match '(?i)\s/V\s*$' -or -not $cmd) { continue }
            if ($cmd.Length -gt 140) { $cmd = $cmd.Substring(0, 140) + '...' }
            $lines += "msiexec.exe PID $($p.ProcessId): $cmd"
        }
    } catch {}
    try {
        foreach ($name in @('TrustedInstaller', 'wuauserv')) {
            $s = Get-Service -Name $name -ErrorAction SilentlyContinue
            if ($s -and $s.Status -eq 'Running') { $lines += "$name service" }
        }
    } catch {}
    return ($lines -join '; ')
}

$msiLog = Join-Path $ConfigDir 'mysql-install.log'
$msiArgs = "/i `"$MsiPath`" /qn /norestart /l*v `"$msiLog`""
# Error 1618 (ERROR_INSTALL_ALREADY_RUNNING) means another MSI transaction
# (Windows Update, another installer, a vendor updater) holds Windows
# Installer. It is often gone a minute later, so wait and retry; the old
# single attempt aborted the database step and left the machine with no
# MySQL service and a Paused backend.
$maxMsiAttempts = 24
$msiRetryDelaySec = 20
$proc = $null
for ($attempt = 1; $attempt -le $maxMsiAttempts; $attempt++) {
    $proc = Start-Process -FilePath 'msiexec.exe' -ArgumentList $msiArgs -Wait -PassThru
    if ($proc.ExitCode -ne 1618) { break }
    if ($attempt -eq $maxMsiAttempts) { break }
    $busy = Get-MsiBusyDetail
    $note = "msiexec returned 1618 (another installation in progress) on attempt $attempt of $maxMsiAttempts."
    if ($busy) { $note += " Running: $busy." }
    $note += " Waiting $msiRetryDelaySec s and retrying."
    Write-Host $note
    try { Add-Content -Path $setupLog -Value "[$(Get-Date -Format s)] $note" -Encoding UTF8 } catch {}
    Start-Sleep -Seconds $msiRetryDelaySec
}
if ($proc.ExitCode -eq 1618) {
    $busy = Get-MsiBusyDetail
    $busyNote = if ($busy) { " Running: $busy." } else { '' }
    try { Add-Content -Path $setupLog -Value "[$(Get-Date -Format s)] msiexec returned 1618 after $maxMsiAttempts attempts (about $([math]::Round(($maxMsiAttempts - 1) * $msiRetryDelaySec / 60)) min).$busyNote" -Encoding UTF8 } catch {}
}
# 3010 (success, restart required) and 1641 (success, restart started) are not
# failures; MySQL's MSI returns them on a fresh machine, and treating them as
# errors aborted the database step before the server was initialized.
if ($proc.ExitCode -notin @(0, 3010, 1641)) {
    $detail = Get-MsiFailureDetail -Path $msiLog
    $hint = ''
    if ($proc.ExitCode -eq 1618) {
        $busy = Get-MsiBusyDetail
        $busyNote = if ($busy) { " Running: $busy." } else { '' }
        $hint = " Another installation kept Windows Installer busy for about $([math]::Round(($maxMsiAttempts - 1) * $msiRetryDelaySec / 60)) min.$busyNote Restart Windows, then run setup again."
    }
    if ($detail -match 'requires Visual Studio 2019 x64 Redistributable') {
        $vcPath = Join-Path (Split-Path -Parent $PSScriptRoot) 'tools\vc_redist.x64.exe'
        $hint += " The MySQL installer did not find the Visual C++ 2019 x64 runtime (registry Major 14, Minor 20 or newer). Run $vcPath by hand, then run setup again."
    }
    if (-not (Test-VcRuntime)) {
        $hint += " No Microsoft Visual C++ 2015-2022 x64 runtime was found; MySQL needs it. Install vc_redist.x64.exe, then run setup again."
    }
    $msiService = Get-Service -Name 'msiserver' -ErrorAction SilentlyContinue
    if (-not $msiService -or $msiService.StartType -eq 'Disabled') {
        $hint += ' The Windows Installer service (msiserver) is disabled; enable it and run setup again.'
    }
    if ($pendingReboot -and $proc.ExitCode -ne 1618) {
        $hint += " Windows reports a pending restart ($($pendingReasons -join ', ')); restart Windows and run setup again."
    }
    # The MSI path is quoted so the operator can run the same installer by hand
    # (the supported workaround when msiexec is blocked by policy).
    if ($detail) {
        throw "msiexec failed with code $($proc.ExitCode).$hint Cause reported by the MySQL installer:`r`n$detail`r`nFull log: $msiLog`r`nInstaller: $MsiPath"
    }
    throw "msiexec failed with code $($proc.ExitCode).$hint See $msiLog`r`nInstaller: $MsiPath"
}
if ($proc.ExitCode -in @(3010, 1641)) {
    Write-Host "MySQL MSI reported success and requests a restart (code $($proc.ExitCode)); continuing."
}

# msiexec can return while the Windows Installer service is still copying (the
# restart-manager control is disabled in this MSI), so poll for the binaries
# instead of failing the whole install on the first look.
$mysqlBin = $null
$binDeadline = (Get-Date).AddSeconds(120)
do {
    foreach ($candidate in @(
        'C:\Program Files\MySQL\MySQL Server 8.4\bin',
        'C:\Program Files\MySQL\MySQL Server 8.0\bin'
    )) {
        if (Test-Path (Join-Path $candidate 'mysqld.exe')) { $mysqlBin = $candidate; break }
    }
    if ($mysqlBin) { break }
    Start-Sleep -Seconds 3
} while ((Get-Date) -lt $binDeadline)
if (-not $mysqlBin) {
    throw "mysqld.exe not found under C:\Program Files\MySQL\MySQL Server 8.4\bin or 8.0\bin after the MSI install. See $msiLog"
}

$mysqld = Join-Path $mysqlBin 'mysqld.exe'
$mysqlExe = Join-Path $mysqlBin 'mysql.exe'

$reuseDataDir = $false
if (Test-Path $DataDir) {
    # Never wipe an existing datadir: it may hold the live HRIS database after
    # the MySQL service was unregistered or renamed, or the data of an earlier
    # setup run that was interrupted (for example by the pending restart) after
    # initialization but before the service registration.
    if (Get-ChildItem -Path $DataDir -Force -ErrorAction SilentlyContinue | Select-Object -First 1) {
        $reuseDataDir = $true
    }
} else {
    New-Item -ItemType Directory -Path $DataDir -Force | Out-Null
}

$rootPwd = $null
if ($reuseDataDir) {
    # Register MySQL84 on the data directory in place instead of refusing.
    # Registering the service is harmless; the login check below decides whether
    # the data can be used, and the service is removed again when it cannot.
    $note = "Existing MySQL data directory '$DataDir' found with no registered MySQL service; registering MySQL84 on it instead of re-initializing."
    Write-Host $note
    try { Add-Content -Path $setupLog -Value "[$(Get-Date -Format s)] NOTE: $note" -Encoding UTF8 } catch {}

    $r = Invoke-Native -FilePath $mysqld -Arguments @('--remove', 'MySQL84')
    Start-Sleep -Seconds 1
    $r = Invoke-Native -FilePath $mysqld -Arguments @('--install', 'MySQL84', "--datadir=$DataDir")
    if ($r.ExitCode -ne 0) {
        throw "Failed to register the MySQL84 service on the existing data directory '$DataDir' (exit $($r.ExitCode)): $($r.Output.Trim())"
    }
    try {
        Start-Service -Name 'MySQL84' -ErrorAction Stop
    } catch {
        Invoke-Native -FilePath $mysqld -Arguments @('--remove', 'MySQL84') | Out-Null
        throw "Could not start the MySQL84 service on the existing data directory '$DataDir': $($_.Exception.Message)"
    }

    $ready = $false
    $deadline = (Get-Date).AddSeconds(60)
    while ((Get-Date) -lt $deadline) {
        if (Test-TcpPort -Port 3306) { $ready = $true; break }
        Start-Sleep -Seconds 2
    }
    if (-not $ready) {
        Invoke-Native -FilePath $mysqld -Arguments @('--remove', 'MySQL84') | Out-Null
        throw "MySQL84 did not become ready within 60s on the existing data directory '$DataDir'."
    }

    $candidatePasswords = New-Object System.Collections.Generic.List[string]
    $candidatePasswords.Add('') | Out-Null
    $settingsFile = Join-Path $ConfigDir 'db-settings.json'
    if (Test-Path $settingsFile) {
        try {
            $prevSettings = Get-Content $settingsFile -Raw | ConvertFrom-Json
            foreach ($key in @('Password', 'AppPassword')) {
                $value = [string]$prevSettings.$key
                if ($value) { $candidatePasswords.Add($value) | Out-Null }
            }
        } catch {}
    }
    $existingEnv = Join-Path $ConfigDir '.env'
    if (Test-Path $existingEnv) {
        try {
            $line = Get-Content $existingEnv | Where-Object { $_ -match '^DB_PASSWORD=' } | Select-Object -First 1
            if ($line) {
                $value = $line.Substring('DB_PASSWORD='.Length)
                if ($value) { $candidatePasswords.Add($value) | Out-Null }
            }
        } catch {}
    }

    foreach ($candidate in ($candidatePasswords | Select-Object -Unique)) {
        if (Test-MySqlLogin -MysqlExe $mysqlExe -Password $candidate -Port 3306) { $rootPwd = $candidate; break }
    }
    if ($null -eq $rootPwd) {
        Invoke-Native -FilePath $mysqld -Arguments @('--remove', 'MySQL84') | Out-Null
        throw "The existing MySQL data directory '$DataDir' could not be opened with an empty root password or the password saved in $ConfigDir. The data was left in place. If this data is not needed, rename or delete '$DataDir' and run setup again; if it is needed, start MySQL on that directory and record its root password in db-settings.json."
    }
    # A directory initialized by an interrupted run still has a blank root
    # password; give it one now so the finished install is not left open.
    if ($rootPwd -eq '') {
        $newRootPwd = -join ((48..57 + 65..90 + 97..122) | Get-Random -Count 24 | ForEach-Object { [char]$_ })
        $r = Invoke-MySql -MysqlExe $mysqlExe -Password '' -Port 3306 -Arguments @('-e', "ALTER USER 'root'@'localhost' IDENTIFIED BY '$newRootPwd';")
        if ($r.ExitCode -ne 0) {
            Invoke-Native -FilePath $mysqld -Arguments @('--remove', 'MySQL84') | Out-Null
            throw "Failed to set the MySQL root password on the existing data directory '$DataDir': $($r.Output.Trim())"
        }
        $rootPwd = $newRootPwd
    }
    Write-Host "Reusing the existing MySQL data directory '$DataDir'."
} else {
    $r = Invoke-Native -FilePath $mysqld -Arguments @('--initialize-insecure', "--datadir=$DataDir")
    if ($r.ExitCode -ne 0) {
        throw "mysqld --initialize-insecure failed (exit $($r.ExitCode)): $($r.Output.Trim())"
    }

    $r = Invoke-Native -FilePath $mysqld -Arguments @('--remove', 'MySQL84')
    Start-Sleep -Seconds 1
    $r = Invoke-Native -FilePath $mysqld -Arguments @('--install', 'MySQL84', "--datadir=$DataDir")
    if ($r.ExitCode -ne 0) {
        throw "Failed to register the MySQL84 service (exit $($r.ExitCode)): $($r.Output.Trim())"
    }

    Start-Service -Name 'MySQL84'

    $ready = $false
    $deadline = (Get-Date).AddSeconds(60)
    while ((Get-Date) -lt $deadline) {
        if ((Invoke-MySql -MysqlExe $mysqlExe -Password '' -Port 3306 -Arguments @('-N', '-B', '-e', 'SELECT 1;')).ExitCode -eq 0) {
            $ready = $true
            break
        }
        Start-Sleep -Seconds 2
    }
    if (-not $ready) { throw "MySQL84 did not become ready within 60s." }

    $rootPwd = -join ((48..57 + 65..90 + 97..122) | Get-Random -Count 24 | ForEach-Object { [char]$_ })
    $r = Invoke-MySql -MysqlExe $mysqlExe -Password '' -Port 3306 -Arguments @('-e', "ALTER USER 'root'@'localhost' IDENTIFIED BY '$rootPwd';")
    if ($r.ExitCode -ne 0) {
        throw "Failed to set MySQL root password: $($r.Output.Trim())"
    }

    $r = Invoke-MySql -MysqlExe $mysqlExe -Password $rootPwd -Port 3306 -Arguments @('-e', 'SELECT 1;')
    if ($r.ExitCode -ne 0) {
        throw "MySQL root password verification failed: $($r.Output.Trim())"
    }

    # Record the credentials as soon as they are known. Everything below can still
    # fail (schema import, user creation), and without this file a later setup run
    # would see MySQL84 with no password to log in with - the install could never be
    # repaired without re-initializing the data directory. The final write at the
    # end of this script adds the application account.
    @{
        Installed   = $true
        Host        = 'localhost'
        Port        = 3306
        Name        = 'hris'
        User        = 'root'
        Password    = $rootPwd
        Service     = 'MySQL84'
        AppUser     = 'root'
        AppPassword = $rootPwd
        MysqlBin    = (Split-Path -Parent $mysqlExe)
    } | ConvertTo-Json | Set-Content (Join-Path $ConfigDir 'db-settings.json')
}

# Record the root credentials before the schema and the application account
# are written: a failure below must not leave a data directory that a later
# run cannot log in to.
@{
    Installed   = $true
    Host        = 'localhost'
    Port        = 3306
    Name        = 'hris'
    User        = 'root'
    Password    = $rootPwd
    Service     = 'MySQL84'
    AppUser     = 'root'
    AppPassword = $rootPwd
    MysqlBin    = (Split-Path -Parent $mysqlExe)
} | ConvertTo-Json | Set-Content (Join-Path $ConfigDir 'db-settings.json')

$r = Invoke-MySql -MysqlExe $mysqlExe -Password $rootPwd -Port 3306 -Arguments @('-e', 'CREATE DATABASE IF NOT EXISTS hris CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;')
if ($r.ExitCode -ne 0) {
    throw "Failed to create hris database: $($r.Output.Trim())"
}

# Bootstrap schema + reference data into the fresh hris DB.
if (-not (Test-TableExists -MysqlExe $mysqlExe -Password $rootPwd -Database 'hris' -Table 'users' -Port 3306)) {
    Invoke-SqlFile -MysqlExe $mysqlExe -Password $rootPwd -Database 'hris' -SqlFile $schemaFile -Port 3306
    Invoke-SqlFile -MysqlExe $mysqlExe -Password $rootPwd -Database 'hris' -SqlFile $seedFile -Port 3306
}

$appUser = 'root'
$appPassword = $rootPwd
if ($mysqlExe) {
    try {
        $appPassword = Set-AppDatabaseUser -MysqlExe $mysqlExe -RootPassword $rootPwd -Port 3306
        $appUser = 'hris'
        Write-Host "Created the application database user '$appUser' (rights on hris only)."
    } catch {
        $msg = "Could not create a dedicated MySQL user; the application keeps using root. $($_.Exception.Message)"
        Write-Host $msg
        try { Add-Content -Path $setupLog -Value "[$(Get-Date -Format s)] WARNING: $msg" -Encoding UTF8 } catch {}
    }
}

$result = @{
    Installed   = $true
    Host        = 'localhost'
    Port        = 3306
    Name        = 'hris'
    User        = 'root'
    Password    = $rootPwd
    Service     = 'MySQL84'
    AppUser     = $appUser
    AppPassword = $appPassword
    MysqlBin    = (Split-Path -Parent $mysqlExe)
}
$result | ConvertTo-Json | Set-Content (Join-Path $ConfigDir 'db-settings.json')
Write-Host "Provisioned MySQL84, bootstrapped schema, and created 'hris' database."
