param(
    [string]$ConfigDir = '',
    [int]$Port = 0,
    [string]$RootPassword = '',
    [string]$PasswordFile = '',
    [switch]$ClearPassword,
    [switch]$Detect,
    [string]$ResultFile = ''
)

# Used by the setup wizard's "MySQL database" page (and callable by hand):
#  -Detect        find the MySQL* Windows service and the port it listens on.
#  -Port/-Password  verify that root login works and record it in
#                 db-settings.json, which setup-database.ps1 and
#                 init-config.ps1 then use for DB_PORT / DB_PASSWORD.
#
# Exit codes: 0 = ok, 1 = the server refused the login, 2 = no MySQL* service,
#             3 = nothing could be tested. Every mode also writes STATUS/PORT/
#             SERVICE/MESSAGE lines to -ResultFile when it is given, because the
#             setup runs this hidden and cannot read stdout.

$ErrorActionPreference = 'Stop'

function Write-Result {
    param([hashtable]$Values)
    if (-not $ResultFile) { return }
    $lines = @()
    foreach ($key in @('STATUS', 'PORT', 'SERVICE', 'MESSAGE')) {
        if ($Values.ContainsKey($key) -and $null -ne $Values[$key]) { $lines += "$key=$($Values[$key])" }
    }
    try {
        $dir = Split-Path -Parent $ResultFile
        if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
        # ASCII: the setup reads this with Inno's LoadStringsFromFile, which does
        # not expect a BOM.
        Set-Content -Path $ResultFile -Value ($lines -join "`r`n") -Encoding ASCII
    } catch {}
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

# The port an existing service listens on, read from the my.ini the service
# starts from. A second instance or a custom my.ini is why 3306 cannot be
# assumed (see docs/PROJECT_KNOWLEDGE.md).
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

function Find-MysqlExe {
    param([string]$ServiceName)
    foreach ($candidate in @(
        'C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe',
        'C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe'
    )) {
        if (Test-Path $candidate) { return $candidate }
    }
    if ($ServiceName) {
        $servicePath = (Get-CimInstance Win32_Service -Filter "Name='$ServiceName'" -ErrorAction SilentlyContinue).PathName
        if ($servicePath -match '(?i)"?([A-Z]:\\[^"]*?)\\mysqld\.exe') {
            $candidate = Join-Path $matches[1] 'mysql.exe'
            if (Test-Path $candidate) { return $candidate }
        }
    }
    $onPath = Get-Command mysql.exe -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($onPath) { return $onPath.Source }
    return $null
}

function Test-MySqlLogin {
    param([string]$MysqlExe, [string]$Password, [int]$Port)
    $prevPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        & $MysqlExe -u root "--password=$Password" --protocol=TCP --host=127.0.0.1 "--port=$Port" -N -B -e 'SELECT 1;' 2>&1 | Out-Null
        return ($LASTEXITCODE -eq 0)
    } finally {
        $ErrorActionPreference = $prevPreference
    }
}

function Read-StoredSetting {
    param([string]$Name)
    $path = Join-Path $ConfigDir 'db-settings.json'
    if (-not (Test-Path $path)) { return $null }
    try {
        $obj = Get-Content $path -Raw | ConvertFrom-Json
        return $obj.$Name
    } catch {
        return $null
    }
}

$svc = Get-Service -Name 'MySQL*' -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $svc) {
    Write-Result @{ STATUS = 'no_service'; MESSAGE = 'No MySQL* Windows service was found.' }
    Write-Host 'No MySQL* Windows service was found.'
    exit 2
}

$mysqlExe = Find-MysqlExe -ServiceName $svc.Name

if ($Detect) {
    $detectedPort = 0
    try { $detectedPort = Get-MySqlServicePort -ServiceName $svc.Name } catch {}
    if ($detectedPort -le 0) {
        $stored = Read-StoredSetting -Name 'Port'
        if ($stored) { $detectedPort = [int]$stored }
    }
    if ($detectedPort -le 0) {
        foreach ($candidatePort in @(3306, 3307, 3308, 3309)) {
            if (Test-TcpPort -Port $candidatePort) { $detectedPort = $candidatePort; break }
        }
    }
    if ($detectedPort -le 0) { $detectedPort = 3306 }
    Write-Result @{ STATUS = 'ok'; PORT = $detectedPort; SERVICE = $svc.Name }
    Write-Host "PORT=$detectedPort"
    exit 0
}

if (-not $ConfigDir) {
    Write-Result @{ STATUS = 'error'; MESSAGE = 'No configuration folder was given.' }
    exit 3
}
if (-not (Test-Path $ConfigDir)) { New-Item -ItemType Directory -Path $ConfigDir -Force | Out-Null }

if ($Port -le 0) {
    $Port = 0
    try { $Port = Get-MySqlServicePort -ServiceName $svc.Name } catch {}
    if ($Port -le 0) {
        $stored = Read-StoredSetting -Name 'Port'
        if ($stored) { $Port = [int]$stored }
    }
    if ($Port -le 0) { $Port = 3306 }
}

# The wizard passes the password in a file, so a password holding quotes or
# shell characters cannot break the command line.
if ($PasswordFile -and (Test-Path $PasswordFile)) {
    try { $RootPassword = (Get-Content -Path $PasswordFile -Raw) -replace '\r?\n$', '' } catch {}
}

# An empty field means "keep the password the previous setup stored"; the
# wizard's "no password" checkbox passes -ClearPassword instead.
$password = ''
if ($ClearPassword) {
    $password = ''
} elseif ($RootPassword) {
    $password = $RootPassword
} else {
    $stored = Read-StoredSetting -Name 'Password'
    if ($null -ne $stored) { $password = [string]$stored }
}

$message = ''
$status = 'ok'
if ($mysqlExe) {
    if (-not (Test-MySqlLogin -MysqlExe $mysqlExe -Password $password -Port $Port)) {
        $status = 'auth_failed'
        $message = "MySQL on port $Port did not accept that root password. Check the password (and the port) and try again."
    }
} else {
    $message = "The details were saved, but mysql.exe was not found, so the password could not be tested."
}

if ($status -ne 'ok') {
    Write-Result @{ STATUS = $status; PORT = $Port; SERVICE = $svc.Name; MESSAGE = $message }
    Write-Host $message
    exit 1
}

# Merge into an existing file instead of replacing it. A previous setup records
# Installed/AppUser/AppPassword there; this page only knows port and root
# password, so a plain write silently dropped the dedicated application account
# and sent the app back to root on the next install or upgrade.
$settingsPath = Join-Path $ConfigDir 'db-settings.json'
$settings = [ordered]@{
    Installed   = $false
    Host        = 'localhost'
    Port        = $Port
    Name        = 'hris'
    User        = 'root'
    Password    = $password
    Service     = $svc.Name
    AppUser     = 'root'
    AppPassword = $password
}
if (Test-Path $settingsPath) {
    try {
        $previous = Get-Content $settingsPath -Raw | ConvertFrom-Json
        foreach ($name in @('Installed', 'AppUser', 'AppPassword')) {
            $storedValue = $previous.$name
            if ($null -ne $storedValue -and "$storedValue" -ne '') { $settings[$name] = $storedValue }
        }
    } catch {}
}
$settings | ConvertTo-Json | Set-Content -Path $settingsPath

Write-Result @{ STATUS = 'ok'; PORT = $Port; SERVICE = $svc.Name; MESSAGE = $message }
Write-Host "Saved MySQL settings for service '$($svc.Name)' on port $Port."
exit 0
