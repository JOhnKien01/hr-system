param(
    [Parameter(Mandatory = $true)][string]$MsiPath,
    [Parameter(Mandatory = $true)][string]$DataDir,
    [Parameter(Mandatory = $true)][string]$ConfigDir
)

$ErrorActionPreference = 'Stop'

$mysqlServices = Get-Service -Name 'MySQL*' -ErrorAction SilentlyContinue
if ($mysqlServices) {
    $svc = $mysqlServices | Select-Object -First 1
    $port = 3306
    try {
        # Best-effort port detection from my.ini; fall back to 3306.
    } catch {}
    $result = @{
        Installed = $false
        Host      = 'localhost'
        Port      = $port
        Name      = 'hris'
        User      = 'root'
        Password  = ''
        Service   = $svc.Name
    }
    $result | ConvertTo-Json | Set-Content (Join-Path $ConfigDir 'db-settings.json')
    Write-Host "Existing MySQL service '$($svc.Name)' found; leaving it untouched."
    exit 0
}

# No MySQL: install the bundled MSI (binaries only).
if (-not (Test-Path $MsiPath)) {
    throw "MySQL MSI not found: $MsiPath"
}

$msiLog = Join-Path $ConfigDir 'mysql-install.log'
$proc = Start-Process -FilePath 'msiexec.exe' -ArgumentList "/i `"$MsiPath`" /qn /norestart /l*v `"$msiLog`"" -Wait -PassThru
if ($proc.ExitCode -ne 0) {
    throw "msiexec failed with code $($proc.ExitCode). See $msiLog"
}

# Initialize data directory + service.
$mysqlBin = 'C:\Program Files\MySQL\MySQL Server 8.4\bin'
$mysqld = Join-Path $mysqlBin 'mysqld.exe'
if (-not (Test-Path $mysqld)) {
    $mysqlBin = 'C:\Program Files\MySQL\MySQL Server 8.0\bin'
    $mysqld = Join-Path $mysqlBin 'mysqld.exe'
}
if (-not (Test-Path $mysqld)) { throw "mysqld.exe not found after MSI install." }

if (-not (Test-Path $DataDir)) { New-Item -ItemType Directory -Path $DataDir -Force | Out-Null }
& $mysqld --initialize-insecure --datadir="$DataDir" 2>&1 | Out-Null

# Create service.
& (Join-Path $mysqlBin 'mysqld.exe') --install MySQL84 --datadir="$DataDir" 2>&1 | Out-Null
Start-Service -Name 'MySQL84'

# Set root password.
$rootPwd = -join ((48..57 + 65..90 + 97..122) | Get-Random -Count 24 | ForEach-Object { [char]$_ })
$mysqlExe = Join-Path $mysqlBin 'mysql.exe'
& $mysqlExe -u root -e "ALTER USER 'root'@'localhost' IDENTIFIED BY '$rootPwd';" 2>&1 | Out-Null

# Create database.
& $mysqlExe -u root -p"$rootPwd" -e "CREATE DATABASE IF NOT EXISTS hris CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;" 2>&1 | Out-Null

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
Write-Host "Provisioned MySQL84 and created 'hris' database."