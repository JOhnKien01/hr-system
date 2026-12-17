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

# Format version of the generated configuration (TODO.md item 11). Bump this when
# the *shape* of .env changes - a key renamed, a key removed, a default that must
# be rewritten. The ordinary job (append missing plain keys, fill empty ones) does
# not need a bump. Settings -> Configuration and check-install.ps1 read the marker
# file written below.
$ConfigVersion = 2

# Setup runs hidden, so a warning only reaches the operator through a log file.
function Write-InstallLog {
    param([string]$Message)
    try {
        $logPath = Join-Path $LogsDir 'init-config.log'
        Add-Content -Path $logPath -Value (((Get-Date).ToString('s')) + '  ' + $Message) -Encoding UTF8
    } catch {}
}

# Version of the installed application, taken from the executable the setup just
# copied. The backend reports this through /api/health and Settings ->
# Configuration, so an operator can tell which build a service is running.
function Get-InstalledAppVersion {
    try {
        $exe = Join-Path $AppDir 'DOTr HRIS.exe'
        if (Test-Path -LiteralPath $exe) {
            $info = (Get-Item -LiteralPath $exe).VersionInfo
            # FileVersion is the three-part version electron-builder writes from
            # package.json ("1.1.8"); ProductVersion carries a fourth number
            # ("1.1.8.0") and would not match app.getVersion() in Settings ->
            # About. Only a real fourth part is dropped.
            $value = [string]$info.FileVersion
            if (-not $value) { $value = [string]$info.ProductVersion }
            $value = $value.Trim()
            if ($value -match '^(\d+\.\d+\.\d+)\.0$') { $value = $matches[1] }
            if ($value) { return $value }
        }
    } catch {}
    return ''
}

# .env holds the database password, SESSION_SECRET and BACKUP_ENCRYPTION_KEY.
# ProgramData inherits an entry that lets every local user read it, so the config
# folder and its files are reduced to SYSTEM (the account HRIS-Backend runs as)
# and Administrators. SIDs are used because group names are localised.
function Set-ConfigAcl {
    if (-not (Test-Path -LiteralPath $ConfigDir)) { return }
    # Files first, the folder last: restricting a folder makes every child
    # recompute its inherited entries at once, and the current account (the
    # elevated setup) would lose its own access to those files before it could
    # touch them.
    $files = @()
    foreach ($name in @('.env', 'db-settings.json', 'app-secrets.json', 'config-version.json')) {
        $candidate = Join-Path $ConfigDir $name
        if (Test-Path -LiteralPath $candidate) { $files += $candidate }
    }
    $problems = @()
    foreach ($target in $files) {
        & icacls $target /inheritance:r /grant:r '*S-1-5-18:F' '*S-1-5-32-544:F' > $null 2>&1
        if ($LASTEXITCODE -ne 0) { $problems += $target }
    }
    & icacls $ConfigDir /inheritance:r /grant:r '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' > $null 2>&1
    if ($LASTEXITCODE -ne 0) { $problems += $ConfigDir }
    if ($problems.Count -gt 0) {
        $message = "Could not restrict permissions on: $($problems -join ', ')"
        Write-Host $message
        Write-InstallLog $message
        return
    }
    Write-Host 'Restricted the configuration folder to SYSTEM and Administrators.'
}

# Records which build and which configuration format produced the current .env.
function Write-ConfigVersion {
    param(
        [string]$Mode,
        [string[]]$AddedKeys = @(),
        [string[]]$PendingKeys = @()
    )
    $marker = [ordered]@{
        configVersion = $ConfigVersion
        appVersion    = (Get-InstalledAppVersion)
        writtenAt     = (Get-Date).ToString('o')
        lastRun       = $Mode
        addedKeys     = @($AddedKeys)
        pendingKeys   = @($PendingKeys)
    }
    $markerPath = Join-Path $ConfigDir 'config-version.json'
    try {
        $marker | ConvertTo-Json -Depth 4 | Set-Content -Path $markerPath -Encoding UTF8
        Write-Host "Wrote configuration marker (format version $ConfigVersion) to $markerPath"
    } catch {
        $message = "Could not write the configuration marker: $($_.Exception.Message)"
        Write-Host $message
        Write-InstallLog $message
    }
}

# Pick up MySQL connection details produced by setup-database.ps1 (if any),
# so the generated .env matches the provisioned database instead of the
# empty defaults.
$dbSettingsPath = Join-Path $ConfigDir 'db-settings.json'
$appUserValue = ''
$appPasswordValue = ''
$mysqlBinSetting = ''
if (Test-Path $dbSettingsPath) {
    try {
        $db = Get-Content $dbSettingsPath -Raw | ConvertFrom-Json
        if ($db.Host)     { $MySqlHost     = $db.Host }
        if ($db.Port)     { $MySqlPort     = [string]$db.Port }
        if ($db.Name)     { $MySqlName     = $db.Name }
        if ($db.User)     { $MySqlUser     = $db.User }
        if ($null -ne $db.Password) { $MySqlPassword = [string]$db.Password }
        # The application does not use root: setup-database.ps1 creates a user
        # with rights on the hris database only and verifies it before writing
        # these two values. Root stays in User/Password for setup itself.
        if ($db.AppUser) { $appUserValue = [string]$db.AppUser }
        if ($null -ne $db.AppPassword) { $appPasswordValue = [string]$db.AppPassword }
        if ($appUserValue) {
            $MySqlUser = $appUserValue
            $MySqlPassword = $appPasswordValue
        }
        # The database step records where MySQL's client tools live, so a MySQL
        # installed outside the default Program Files folder is still found.
        if ($db.MysqlBin) { $mysqlBinSetting = [string]$db.MysqlBin }
        elseif ($db.MysqlExe) { $mysqlBinSetting = Split-Path -Parent ([string]$db.MysqlExe) }
    } catch {
        Write-Host "Could not parse db-settings.json; using defaults."
    }
}

# The Google client secret and the mail app password are no longer shipped with
# the setup (TODO.md item 0). The wizard's "Sign-in and email" page stores what
# the operator typed in config\app-secrets.json; this script writes it into
# .env and then deletes the file.
$appSecretsPath = Join-Path $ConfigDir 'app-secrets.json'
$secretValues = @{}
if (Test-Path $appSecretsPath) {
    try {
        $secrets = Get-Content $appSecretsPath -Raw | ConvertFrom-Json
        if ($secrets.GoogleClientSecret) { $secretValues['GOOGLE_CLIENT_SECRET'] = [string]$secrets.GoogleClientSecret }
        if ($secrets.MailAppPassword) { $secretValues['EMAIL_APP_PASSWORD'] = [string]$secrets.MailAppPassword }
    } catch {
        Write-Host "Could not read app-secrets.json; no new sign-in or email secret was applied."
    }
}

# Rewrites the listed keys in a list of .env lines and appends any key the file
# does not have yet. Plain text replacement: a secret may hold any character.
function Set-EnvValues {
    param(
        [string[]]$Lines,
        [hashtable]$Values
    )
    $result = New-Object System.Collections.Generic.List[string]
    $pending = @{}
    foreach ($key in $Values.Keys) { $pending[$key] = $Values[$key] }
    foreach ($line in $Lines) {
        $replaced = $false
        foreach ($key in @($pending.Keys)) {
            if ($line -match "^\s*$([regex]::Escape($key))\s*=") {
                $result.Add("$key=$($pending[$key])")
                $pending.Remove($key)
                $replaced = $true
                break
            }
        }
        if (-not $replaced) { $result.Add($line) }
    }
    foreach ($key in $pending.Keys) { $result.Add("$key=$($pending[$key])") }
    return ,$result.ToArray()
}

# Locate mysqldump.exe: the folder recorded by setup-database.ps1, the usual
# MySQL install folders, the installer registry record, then PATH. The backend
# needs it to make backup and safety-backup files.
function Find-MySqlDumpPath {
    param([string]$Hint = '')
    $candidates = New-Object System.Collections.Generic.List[string]
    if ($Hint) { $candidates.Add((Join-Path $Hint 'mysqldump.exe')) | Out-Null }
    foreach ($p in @(
        'C:\Program Files\MySQL\MySQL Server 8.4\bin\mysqldump.exe',
        'C:\Program Files\MySQL\MySQL Server 8.0\bin\mysqldump.exe',
        'C:\Program Files\MySQL\MySQL Server 5.7\bin\mysqldump.exe'
    )) { $candidates.Add($p) | Out-Null }
    foreach ($root in @('C:\Program Files\MySQL', 'C:\Program Files (x86)\MySQL', "$env:ProgramFiles\MySQL")) {
        if (-not $root -or -not (Test-Path -LiteralPath $root)) { continue }
        foreach ($dir in @(Get-ChildItem -Path $root -Directory -ErrorAction SilentlyContinue)) {
            $candidates.Add((Join-Path $dir.FullName 'bin\mysqldump.exe')) | Out-Null
        }
    }
    foreach ($regRoot in @('HKLM:\SOFTWARE\MySQL AB', 'HKLM:\SOFTWARE\WOW6432Node\MySQL AB')) {
        foreach ($key in @(Get-ChildItem -Path $regRoot -ErrorAction SilentlyContinue)) {
            $location = (Get-ItemProperty -Path $key.PSPath -ErrorAction SilentlyContinue).Location
            if ($location) { $candidates.Add((Join-Path $location 'bin\mysqldump.exe')) | Out-Null }
        }
    }
    foreach ($candidate in $candidates) {
        if ($candidate -and (Test-Path -LiteralPath $candidate)) { return $candidate }
    }
    $onPath = Get-Command mysqldump.exe -ErrorAction SilentlyContinue | Where-Object { $_.Source -notmatch 'xampp|mariadb' } | Select-Object -First 1
    if ($onPath) { return $onPath.Source }
    return ''
}

$detectedDump = Find-MySqlDumpPath -Hint $mysqlBinSetting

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
    $addedKeyNames = @()
    $needsValue = @()
    foreach ($line in (Get-Content $TemplatePath)) {
        if ($line -notmatch '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$') { continue }
        $key = $matches[1]
        $value = $matches[2]
        if ($known.ContainsKey($key)) { continue }
        if ($value -match '__[A-Z0-9_]+__') { $needsValue += $key; continue }
        $added += $line.TrimEnd()
        $addedKeyNames += $key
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
    # Repair a missing or stale MYSQLDUMP_PATH so create-backup and restore do
    # not fail with "spawn mysqldump ENOENT".
    $dumpValue = ''
    $dumpIndex = -1
    $envLines = @(Get-Content $envPath)
    for ($i = 0; $i -lt $envLines.Count; $i++) {
        if ($envLines[$i] -match '^\s*MYSQLDUMP_PATH\s*=\s*(.*)$') {
            $dumpValue = $matches[1].Trim()
            $dumpIndex = $i
            break
        }
    }
    if ($detectedDump -and ((-not $dumpValue) -or (-not (Test-Path -LiteralPath $dumpValue)) -or ($dumpValue -match 'xampp|mariadb'))) {
        if ($dumpIndex -ge 0) { $envLines[$dumpIndex] = "MYSQLDUMP_PATH=$detectedDump" }
        else { $envLines += "MYSQLDUMP_PATH=$detectedDump" }
        Set-Content -Path $envPath -Value $envLines -Encoding ASCII
        Write-Host "Set MYSQLDUMP_PATH in .env to $detectedDump."
    }
    # Upgrade: an older database step wrote DB_PORT=3306 even when MySQL listens
    # elsewhere, and every later check then said "No database server answers at
    # localhost:3306". If .env points at a local server and db-settings.json
    # records another port, correct DB_PORT. A remote DB_HOST is never touched.
    if (Test-Path $dbSettingsPath) {
        $envHost = 'localhost'
        $envPort = ''
        foreach ($line in (Get-Content $envPath)) {
            if ($line -match '^\s*DB_HOST\s*=\s*(\S+)\s*$') { $envHost = $matches[1] }
            elseif ($line -match '^\s*DB_PORT\s*=\s*(\S+)\s*$') { $envPort = $matches[1] }
        }
        $envUser = ''
        $envPassword = ''
        foreach ($line in (Get-Content $envPath)) {
            if ($line -match '^\s*DB_USER\s*=\s*(.*)$') { $envUser = $matches[1].Trim() }
            elseif ($line -match '^\s*DB_PASSWORD\s*=\s*(.*)$') { $envPassword = $matches[1].Trim() }
        }
        $isLocalEnv = @('localhost', '127.0.0.1', '::1', '.') -contains $envHost
        $fixPort = $isLocalEnv -and $MySqlPort -match '^\d+$' -and $envPort -match '^\d+$' -and [int]$envPort -ne [int]$MySqlPort
        # A verified dedicated account replaces root on an upgraded install; an
        # account that .env already points at is left alone. An empty DB_USER
        # counts as wrong: after a failed database step the previous run wrote
        # the template defaults (empty user and password), and without this the
        # second run kept the empty pair even though db-settings.json held a
        # working account. The password counts too: setup-database.ps1 gives the
        # dedicated account a new password on a repaired install and records it
        # in db-settings.json, so an .env with the same user name and the old
        # password must be corrected or the backend fails with "Access denied".
        $fixUser = $isLocalEnv -and $appUserValue -and (($envUser -ne $appUserValue) -or ($envPassword -ne $appPasswordValue))
        if ($fixPort -or $fixUser) {
            $envLines = @(Get-Content $envPath)
            for ($i = 0; $i -lt $envLines.Count; $i++) {
                if ($fixPort -and $envLines[$i] -match '^\s*DB_PORT\s*=') { $envLines[$i] = "DB_PORT=$MySqlPort" }
                if ($fixUser -and $envLines[$i] -match '^\s*DB_USER\s*=') { $envLines[$i] = "DB_USER=$appUserValue" }
                if ($fixUser -and $envLines[$i] -match '^\s*DB_PASSWORD\s*=') { $envLines[$i] = "DB_PASSWORD=$appPasswordValue" }
            }
            Set-Content -Path $envPath -Value $envLines -Encoding ASCII
            if ($fixPort) { Write-Host "Corrected DB_PORT in .env to $MySqlPort (the port the database step recorded)." }
            if ($fixUser) { Write-Host "Set DB_USER/DB_PASSWORD in .env to the dedicated MySQL user '$appUserValue'." }
        }
    }
    # Secrets typed on the setup page replace the stored ones; a blank field was
    # already dropped by set-app-secrets.ps1, so an old value is never wiped.
    if ($secretValues.Count -gt 0) {
        $secretLines = Set-EnvValues -Lines @(Get-Content $envPath) -Values $secretValues
        Set-Content -Path $envPath -Value $secretLines -Encoding ASCII
        Write-Host "Set the sign-in/email secrets entered during setup in .env."
    }
    if (Test-Path $appSecretsPath) {
        Remove-Item -Path $appSecretsPath -Force -ErrorAction SilentlyContinue
    }
    # APP_VERSION is a fact about the installed build, not a user setting: it is
    # rewritten on every run so /api/health names the build actually running.
    $upgradeVersion = Get-InstalledAppVersion
    if ($upgradeVersion) {
        $versionLines = Set-EnvValues -Lines @(Get-Content $envPath) -Values @{ APP_VERSION = $upgradeVersion }
        Set-Content -Path $envPath -Value $versionLines -Encoding ASCII
    }
    Write-ConfigVersion -Mode 'upgrade' -AddedKeys $addedKeyNames -PendingKeys $needsValue
    Set-ConfigAcl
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

if (-not $MySqlDumpPath) { $MySqlDumpPath = $detectedDump }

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

# Secrets from the setup page. Keys the template has but the operator left blank
# stay empty, which keeps Google sign-in and email off instead of writing a
# placeholder into the file.
if ($secretValues.Count -gt 0) {
    $contentLines = Set-EnvValues -Lines ($content -split "\r?\n") -Values $secretValues
    $content = $contentLines -join "`r`n"
}

Set-Content -Path $envPath -Value $content -Encoding ASCII
if (Test-Path $appSecretsPath) {
    Remove-Item -Path $appSecretsPath -Force -ErrorAction SilentlyContinue
}
# APP_VERSION is a fact about the installed build, not a user setting.
$freshVersion = Get-InstalledAppVersion
if ($freshVersion) {
    $versionLines = Set-EnvValues -Lines @(Get-Content $envPath) -Values @{ APP_VERSION = $freshVersion }
    Set-Content -Path $envPath -Value $versionLines -Encoding ASCII
}
Write-ConfigVersion -Mode 'fresh' -AddedKeys @() -PendingKeys @()
Set-ConfigAcl
Write-Host "Generated new .env at $envPath"