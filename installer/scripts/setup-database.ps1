param(
    [Parameter(Mandatory = $true)][string]$MsiPath,
    [Parameter(Mandatory = $true)][string]$DataDir,
    [Parameter(Mandatory = $true)][string]$ConfigDir
)

$ErrorActionPreference = 'Stop'

# [Run] in hris.iss runs hidden and Inno ignores the exit code, so an abort
# would otherwise be invisible: record the reason where the operator looks.
$setupLog = Join-Path $ConfigDir 'setup-database.log'
trap {
    $line = "[$(Get-Date -Format s)] $($_.Exception.Message)"
    Write-Host $line
    try { Add-Content -Path $setupLog -Value $line -Encoding UTF8 } catch {}
    exit 1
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

function Invoke-MySql {
    param(
        [string]$MysqlExe,
        [string]$Password,
        [string[]]$Arguments
    )
    return Invoke-Native -FilePath $MysqlExe -Arguments (@('-u', 'root', "--password=$Password") + $Arguments)
}

function Invoke-SqlFile {
    param(
        [string]$MysqlExe,
        [string]$Password,
        [string]$Database,
        [string]$SqlFile
    )
    if (-not (Test-Path $SqlFile)) {
        Write-Host "SQL file not found, skipping: $SqlFile"
        return
    }
    Write-Host "Importing $SqlFile into $Database..."
    $sqlPath = $SqlFile -replace '\\','/'
    $r = Invoke-MySql -MysqlExe $MysqlExe -Password $Password -Arguments @($Database, '-e', "source $sqlPath")
    if ($r.ExitCode -ne 0) {
        throw "Failed to import $SqlFile (exit $($r.ExitCode)): $($r.Output.Trim())"
    }
}

function Test-TableExists {
    param(
        [string]$MysqlExe,
        [string]$Password,
        [string]$Database,
        [string]$Table
    )
    $r = Invoke-MySql -MysqlExe $MysqlExe -Password $Password -Arguments @(
        '-N', '-B', $Database, '-e',
        "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='$Database' AND table_name='$Table';"
    )
    return ($r.Output -match '(?m)^\s*1\s*$')
}

function Test-MySqlLogin {
    param(
        [string]$MysqlExe,
        [string]$Password
    )
    return ((Invoke-MySql -MysqlExe $MysqlExe -Password $Password -Arguments @('-N', '-B', '-e', 'SELECT 1;')).ExitCode -eq 0)
}

function Bootstrap-Schema {
    param(
        [string]$MysqlExe,
        [string]$Password,
        [string]$Database
    )
    if (Test-TableExists -MysqlExe $MysqlExe -Password $Password -Database $Database -Table 'users') {
        Write-Host "Schema already present in $Database; skipping bootstrap."
        return
    }
    # Ensure the database exists.
    $r = Invoke-MySql -MysqlExe $MysqlExe -Password $Password -Arguments @('-e', "CREATE DATABASE IF NOT EXISTS $Database CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;")
    if ($r.ExitCode -ne 0) {
        throw "Failed to create database $Database (exit $($r.ExitCode)): $($r.Output.Trim())"
    }
    Invoke-SqlFile -MysqlExe $MysqlExe -Password $Password -Database $Database -SqlFile $schemaFile
    Invoke-SqlFile -MysqlExe $MysqlExe -Password $Password -Database $Database -SqlFile $seedFile
    Write-Host "Bootstrapped schema and reference data into $Database."
}

$mysqlServices = Get-Service -Name 'MySQL*' -ErrorAction SilentlyContinue
if ($mysqlServices) {
    $svc = $mysqlServices | Select-Object -First 1
    $port = 3306

    $password = ''
    $existingSettings = Join-Path $ConfigDir 'db-settings.json'
    if (Test-Path $existingSettings) {
        try {
            $prev = Get-Content $existingSettings -Raw | ConvertFrom-Json
            if ($null -ne $prev.Password) { $password = [string]$prev.Password }
            if ($prev.Port) { $port = [int]$prev.Port }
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

    # Locate mysql.exe: known install dirs, the service's own binary path, then
    # PATH. An existing MySQL may live anywhere, and without its client the
    # script cannot tell whether the stored password works.
    $mysqlExe = $null
    foreach ($candidate in @(
        'C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe',
        'C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe'
    )) {
        if (Test-Path $candidate) { $mysqlExe = $candidate; break }
    }
    if (-not $mysqlExe) {
        $servicePath = (Get-CimInstance Win32_Service -Filter "Name='$($svc.Name)'" -ErrorAction SilentlyContinue).PathName
        if ($servicePath -match '(?i)"?([A-Z]:\\[^"]*?)\\mysqld\.exe') {
            $candidate = Join-Path $matches[1] 'mysql.exe'
            if (Test-Path $candidate) { $mysqlExe = $candidate }
        }
    }
    if (-not $mysqlExe) {
        $onPath = Get-Command mysql.exe -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($onPath) { $mysqlExe = $onPath.Source }
    }

    $result = @{
        Installed = $false
        Host      = 'localhost'
        Port      = $port
        Name      = 'hris'
        User      = 'root'
        Password  = $password
        Service   = $svc.Name
    }
    # Write the connection settings before touching the schema, so a failed
    # import still leaves .env able to talk to this server.
    $result | ConvertTo-Json | Set-Content (Join-Path $ConfigDir 'db-settings.json')

    $bootstrapProblem = $null
    if (-not $mysqlExe) {
        $bootstrapProblem = "MySQL service '$($svc.Name)' was found, but mysql.exe could not be located, so the schema was not checked or imported. Add the MySQL bin folder to PATH and set DB_PASSWORD in $ConfigDir\.env, then restart HRIS-Backend."
    } elseif (-not (Test-MySqlLogin -MysqlExe $mysqlExe -Password $password)) {
        $bootstrapProblem = "MySQL service '$($svc.Name)' was found, but root login failed with the password stored in $ConfigDir\.env / db-settings.json, so the schema was not checked or imported. Start the service if it is stopped; if its root password is different, set DB_PASSWORD to the right value in $ConfigDir\.env and restart HRIS-Backend. If that instance is not the one HRIS should use, stop and remove its service so setup provisions a private MySQL84."
    }
    if ($bootstrapProblem) {
        Write-Host $bootstrapProblem
        try { Add-Content -Path $setupLog -Value "[$(Get-Date -Format s)] WARNING: $bootstrapProblem" -Encoding UTF8 } catch {}
    } else {
        Bootstrap-Schema -MysqlExe $mysqlExe -Password $password -Database 'hris'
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

$msiLog = Join-Path $ConfigDir 'mysql-install.log'
$proc = Start-Process -FilePath 'msiexec.exe' -ArgumentList "/i `"$MsiPath`" /qn /norestart /l*v `"$msiLog`"" -Wait -PassThru
# 3010 (success, restart required) and 1641 (success, restart started) are not
# failures; MySQL's MSI returns them on a fresh machine, and treating them as
# errors aborted the database step before the server was initialized.
if ($proc.ExitCode -notin @(0, 3010, 1641)) {
    throw "msiexec failed with code $($proc.ExitCode). See $msiLog"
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

if (Test-Path $DataDir) {
    # Never wipe an existing datadir: it may hold the live HRIS database after
    # the MySQL service was unregistered or renamed.
    if (Get-ChildItem -Path $DataDir -Force -ErrorAction SilentlyContinue | Select-Object -First 1) {
        throw "Refusing to overwrite the existing MySQL data directory '$DataDir' because no MySQL service is registered. Start or re-register the MySQL service instead of reinstalling."
    }
} else {
    New-Item -ItemType Directory -Path $DataDir -Force | Out-Null
}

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
    if ((Invoke-MySql -MysqlExe $mysqlExe -Password '' -Arguments @('-N', '-B', '-e', 'SELECT 1;')).ExitCode -eq 0) {
        $ready = $true
        break
    }
    Start-Sleep -Seconds 2
}
if (-not $ready) { throw "MySQL84 did not become ready within 60s." }

$rootPwd = -join ((48..57 + 65..90 + 97..122) | Get-Random -Count 24 | ForEach-Object { [char]$_ })
$r = Invoke-MySql -MysqlExe $mysqlExe -Password '' -Arguments @('-e', "ALTER USER 'root'@'localhost' IDENTIFIED BY '$rootPwd';")
if ($r.ExitCode -ne 0) {
    throw "Failed to set MySQL root password: $($r.Output.Trim())"
}

$r = Invoke-MySql -MysqlExe $mysqlExe -Password $rootPwd -Arguments @('-e', 'SELECT 1;')
if ($r.ExitCode -ne 0) {
    throw "MySQL root password verification failed: $($r.Output.Trim())"
}

$r = Invoke-MySql -MysqlExe $mysqlExe -Password $rootPwd -Arguments @('-e', 'CREATE DATABASE IF NOT EXISTS hris CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;')
if ($r.ExitCode -ne 0) {
    throw "Failed to create hris database: $($r.Output.Trim())"
}

# Bootstrap schema + reference data into the fresh hris DB.
if (-not (Test-TableExists -MysqlExe $mysqlExe -Password $rootPwd -Database 'hris' -Table 'users')) {
    Invoke-SqlFile -MysqlExe $mysqlExe -Password $rootPwd -Database 'hris' -SqlFile $schemaFile
    Invoke-SqlFile -MysqlExe $mysqlExe -Password $rootPwd -Database 'hris' -SqlFile $seedFile
}

$result = @{
    Installed = $true
    Host      = 'localhost'
    Port      = 3306
    Name      = 'hris'
    User      = 'root'
    Password  = $rootPwd
    Service   = 'MySQL84'
}
$result | ConvertTo-Json | Set-Content (Join-Path $ConfigDir 'db-settings.json')
Write-Host "Provisioned MySQL84, bootstrapped schema, and created 'hris' database."
