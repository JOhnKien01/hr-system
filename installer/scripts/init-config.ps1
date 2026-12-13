param(
    [Parameter(Mandatory = $true)][string]$AppDir,
    [Parameter(Mandatory = $true)][string]$ConfigDir,
    [Parameter(Mandatory = $true)][string]$LogsDir,
    [Parameter(Mandatory = $true)][string]$BackupsDir,
    [Parameter(Mandatory = $true)][string]$TemplatePath,
    [string]$MySqlHost = 'localhost',
    [string]$MySqlPort = '3306',
    [string]$MySqlName = 'hris',
    [string]$MySqlUser = 'root',
    [string]$MySqlPassword = '',
    [string]$MySqlDumpPath = ''
)

$ErrorActionPreference = 'Stop'

# Pick up MySQL connection details produced by setup-database.ps1 (if any),
# so the generated .env matches the provisioned database instead of the
# empty defaults.
$dbSettingsPath = Join-Path $ConfigDir 'db-settings.json'
if (Test-Path $dbSettingsPath) {
    try {
        $db = Get-Content $dbSettingsPath -Raw | ConvertFrom-Json
        if ($db.Host)     { $MySqlHost     = $db.Host }
        if ($db.Port)     { $MySqlPort     = [string]$db.Port }
        if ($db.Name)     { $MySqlName     = $db.Name }
        if ($db.User)     { $MySqlUser     = $db.User }
        if ($null -ne $db.Password) { $MySqlPassword = [string]$db.Password }
    } catch {
        Write-Host "Could not parse db-settings.json; using defaults."
    }
}

# Create the ProgramData layout.
foreach ($d in @($ConfigDir, $LogsDir, $BackupsDir)) {
    if (-not (Test-Path $d)) { New-Item -ItemType Directory -Path $d -Force | Out-Null }
}

$envPath = Join-Path $ConfigDir '.env'
if (Test-Path $envPath) {
    # Upgrade: keep every existing value, but add plain keys a newer release
    # introduced. Placeholder values are skipped - they need a real secret.
    if (-not (Test-Path $TemplatePath)) { throw "Env template not found: $TemplatePath" }
    $known = @{}
    foreach ($line in (Get-Content $envPath)) {
        if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=') { $known[$matches[1]] = $true }
    }
    $added = @()
    $needsValue = @()
    foreach ($line in (Get-Content $TemplatePath)) {
        if ($line -notmatch '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$') { continue }
        $key = $matches[1]
        $value = $matches[2]
        if ($known.ContainsKey($key)) { continue }
        if ($value -match '__[A-Z0-9_]+__') { $needsValue += $key; continue }
        $added += $line.TrimEnd()
        $known[$key] = $true
    }
    if ($added.Count -gt 0) {
        Add-Content -Path $envPath -Value '' -Encoding ASCII
        Add-Content -Path $envPath -Value "# Added by setup $(Get-Date -Format yyyy-MM-dd): new keys in this release." -Encoding ASCII
        foreach ($line in $added) { Add-Content -Path $envPath -Value $line -Encoding ASCII }
        Write-Host "Added $($added.Count) new key(s) to the existing .env."
    }
    if ($needsValue.Count -gt 0) {
        $warning = "# WARNING: new keys need a value: $($needsValue -join ', ')"
        if (-not (Get-Content $envPath -Raw).Contains($warning)) {
            Add-Content -Path $envPath -Value $warning -Encoding ASCII
        }
        Write-Host "New keys that need a value (not added automatically): $($needsValue -join ', ')"
    }
    # The setup now ships fixed deployment settings (Google sign-in, SMTP) in its
    # template. An existing .env that already lists such a key with no value keeps
    # it empty forever, so every upgraded machine would need a hand edit; fill only
    # those empty values and never touch what the operator typed.
    $fillable = @{}
    foreach ($line in (Get-Content $TemplatePath)) {
        if ($line -notmatch '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$') { continue }
        $key = $matches[1]
        $value = $matches[2].Trim()
        if ($value -match '^__[A-Z0-9_]+__$') { continue }
        $fillable[$key] = $value
    }
    if ($fillable.Count -gt 0) {
        $lines = @(Get-Content $envPath)
        $filled = @()
        for ($i = 0; $i -lt $lines.Count; $i++) {
            if ($lines[$i] -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*$') {
                $key = $matches[1]
                if ($fillable.ContainsKey($key)) {
                    $lines[$i] = "$key=$($fillable[$key])"
                    $filled += $key
                }
            }
        }
        if ($filled.Count -gt 0) {
            Set-Content -Path $envPath -Value $lines -Encoding ASCII
            Write-Host "Filled empty key(s) from the setup template: $($filled -join ', ')"
        }
    }
    Write-Host "Existing .env found; kept its values."
    exit 0
}

if (-not (Test-Path $TemplatePath)) {
    throw "Env template not found: $TemplatePath"
}

# Generate secrets.
$sessionSecret = -join ((1..32) | ForEach-Object { '{0:x2}' -f (Get-Random -Maximum 256) })
$backupKeyBytes = New-Object byte[] 32
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($backupKeyBytes)
$rng.Dispose()
$backupKey = [Convert]::ToBase64String($backupKeyBytes)

if (-not $MySqlDumpPath) {
    $candidates = @(
        'C:\Program Files\MySQL\MySQL Server 8.4\bin\mysqldump.exe',
        'C:\Program Files\MySQL\MySQL Server 8.0\bin\mysqldump.exe'
    )
    foreach ($c in $candidates) { if (Test-Path $c) { $MySqlDumpPath = $c; break } }
}

$content = Get-Content $TemplatePath -Raw
$content = $content.Replace('__SESSION_SECRET__', $sessionSecret)
$content = $content.Replace('__BACKUP_KEY__', $backupKey)
$content = $content.Replace('__DB_HOST__', $MySqlHost)
$content = $content.Replace('__DB_PORT__', $MySqlPort)
$content = $content.Replace('__DB_NAME__', $MySqlName)
$content = $content.Replace('__DB_USER__', $MySqlUser)
$content = $content.Replace('__DB_PASSWORD__', $MySqlPassword)
# Windows paths go into .env as written (one backslash per separator, the same
# form a human edits by hand); dotenv keeps them literal and the backend
# resolves them with path.resolve/fs.
# The joined path must be built in its own variable: a bare
# `Join-Path $LogsDir 'backend.log' -replace ...` binds -replace as a Join-Path
# parameter, so the whole script died with "A parameter cannot be found that
# matches parameter name 'replace'" before the new .env was written - the cause
# of a fresh install finishing with no .env and therefore no backend service.
$logFileValue = Join-Path $LogsDir 'backend.log'
$content = $content.Replace('__BACKUP_DIR__', $BackupsDir)
$content = $content.Replace('__LOG_FILE__', $logFileValue)
$content = $content.Replace('__MYSQLDUMP_PATH__', $MySqlDumpPath)

Set-Content -Path $envPath -Value $content -Encoding ASCII
Write-Host "Generated new .env at $envPath"