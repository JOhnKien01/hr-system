param(
    [Parameter(Mandatory = $true)][string]$MsiPath,
    [Parameter(Mandatory = $true)][string]$DataDir,
    [Parameter(Mandatory = $true)][string]$ConfigDir
)

$ErrorActionPreference = 'Stop'

$mysqlDir = Split-Path $MsiPath -Parent
$schemaFile = Join-Path $mysqlDir 'schema.sql'
$seedFile = Join-Path $mysqlDir 'seed.sql'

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
    & $MysqlExe -u root "--password=$Password" $Database -e "source $sqlPath" 2>&1 | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "Failed to import $SqlFile (exit $LASTEXITCODE)."
    }
}

function Test-TableExists {
    param(
        [string]$MysqlExe,
        [string]$Password,
        [string]$Database,
        [string]$Table
    )
    $out = & $MysqlExe -u root "--password=$Password" -N -B $Database -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='$Database' AND table_name='$Table';" 2>&1
    return ($out -match '^\s*1\s*$')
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
    & $MysqlExe -u root "--password=$Password" -e "CREATE DATABASE IF NOT EXISTS $Database CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;" 2>&1 | Out-Null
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

    # Locate mysql.exe for an existing install.
    $mysqlExe = $null
    foreach ($candidate in @(
        'C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe',
        'C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe'
    )) {
        if (Test-Path $candidate) { $mysqlExe = $candidate; break }
    }

    if ($mysqlExe -and $password) {
        try {
            Bootstrap-Schema -MysqlExe $mysqlExe -Password $password -Database 'hris'
        } catch {
            Write-Host "Schema bootstrap skipped/failed on existing MySQL: $($_.Exception.Message)"
        }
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
    $result | ConvertTo-Json | Set-Content (Join-Path $ConfigDir 'db-settings.json')
    Write-Host "Existing MySQL service '$($svc.Name)' found; leaving it untouched."
    exit 0
}

if (-not (Test-Path $MsiPath)) {
    throw "MySQL MSI not found: $MsiPath"
}

$msiLog = Join-Path $ConfigDir 'mysql-install.log'
$proc = Start-Process -FilePath 'msiexec.exe' -ArgumentList "/i `"$MsiPath`" /qn /norestart /l*v `"$msiLog`"" -Wait -PassThru
if ($proc.ExitCode -ne 0) {
    throw "msiexec failed with code $($proc.ExitCode). See $msiLog"
}

$mysqlBin = $null
foreach ($candidate in @(
    'C:\Program Files\MySQL\MySQL Server 8.4\bin',
    'C:\Program Files\MySQL\MySQL Server 8.0\bin'
)) {
    if (Test-Path (Join-Path $candidate 'mysqld.exe')) { $mysqlBin = $candidate; break }
}
if (-not $mysqlBin) { throw "mysqld.exe not found after MSI install." }

$mysqld = Join-Path $mysqlBin 'mysqld.exe'
$mysqlExe = Join-Path $mysqlBin 'mysql.exe'
$mysqlAdmin = Join-Path $mysqlBin 'mysqladmin.exe'

if (Test-Path $DataDir) {
    # Never wipe an existing datadir: it may hold the live HRIS database after
    # the MySQL service was unregistered or renamed.
    if (Get-ChildItem -Path $DataDir -Force -ErrorAction SilentlyContinue | Select-Object -First 1) {
        throw "Refusing to overwrite the existing MySQL data directory '$DataDir' because no MySQL service is registered. Start or re-register the MySQL service instead of reinstalling."
    }
} else {
    New-Item -ItemType Directory -Path $DataDir -Force | Out-Null
}

& $mysqld --initialize-insecure --datadir="$DataDir" 2>&1 | Out-Null
if ($LASTEXITCODE -ne 0) {
    throw "mysqld --initialize-insecure failed (exit $LASTEXITCODE)."
}

& $mysqld --remove MySQL84 2>&1 | Out-Null
Start-Sleep -Seconds 1
& $mysqld --install MySQL84 --datadir="$DataDir" 2>&1 | Out-Null
if ($LASTEXITCODE -ne 0) {
    throw "Failed to register the MySQL84 service (exit $LASTEXITCODE)."
}

Start-Service -Name 'MySQL84'

$ready = $false
$deadline = (Get-Date).AddSeconds(60)
while ((Get-Date) -lt $deadline) {
    try {
        if (Test-Path $mysqlAdmin) {
            & $mysqlAdmin -u root ping 2>&1 | Out-Null
            if ($LASTEXITCODE -eq 0) { $ready = $true; break }
        } else {
            & $mysqlExe -u root -e "SELECT 1;" 2>&1 | Out-Null
            if ($LASTEXITCODE -eq 0) { $ready = $true; break }
        }
    } catch {}
    Start-Sleep -Seconds 2
}
if (-not $ready) { throw "MySQL84 did not become ready within 60s." }

$rootPwd = -join ((48..57 + 65..90 + 97..122) | Get-Random -Count 24 | ForEach-Object { [char]$_ })
$alterOut = & $mysqlExe -u root -e "ALTER USER 'root'@'localhost' IDENTIFIED BY '$rootPwd';" 2>&1
if ($LASTEXITCODE -ne 0) {
    throw "Failed to set MySQL root password: $alterOut"
}

$verifyOut = & $mysqlExe -u root -p"$rootPwd" -e "SELECT 1;" 2>&1
if ($LASTEXITCODE -ne 0) {
    throw "MySQL root password verification failed: $verifyOut"
}

$dbOut = & $mysqlExe -u root -p"$rootPwd" -e "CREATE DATABASE IF NOT EXISTS hris CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;" 2>&1
if ($LASTEXITCODE -ne 0) {
    throw "Failed to create hris database: $dbOut"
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
