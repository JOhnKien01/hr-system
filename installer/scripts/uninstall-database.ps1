# Removes the MySQL instance that the DOTr HRIS setup installed (the MySQL84
# service and the MySQL Server 8.4 program), so a reinstall starts clean with no
# leftover service. The data directory under C:\ProgramData\HRIS is application
# data and is kept; the next setup reuses it.
# Runs only from the uninstaller ([UninstallRun]). Upgrades call
# install-service.ps1 only and never reach this script.
param(
    [string]$ConfigDir = 'C:\ProgramData\HRIS\config',
    [string]$DataDir = 'C:\ProgramData\HRIS\MySQL\Data',
    [string]$LogsDir = 'C:\ProgramData\HRIS\Logs'
)

$ErrorActionPreference = 'SilentlyContinue'
$serviceName = 'MySQL84'
$logPath = Join-Path $LogsDir 'uninstall-database.log'

function Write-Log {
    param([string]$Message)
    Write-Host $Message
    try { Add-Content -Path $logPath -Value "[$(Get-Date -Format s)] $Message" -Encoding UTF8 } catch {}
}

try { New-Item -ItemType Directory -Path $LogsDir -Force | Out-Null } catch {}
Write-Log 'Starting database cleanup.'

# Decide whether this MySQL instance belongs to DOTr HRIS. A server that was
# already on the computer (for example MySQL80) is left alone.
$settingsPath = Join-Path $ConfigDir 'db-settings.json'
$recordedService = ''
if (Test-Path $settingsPath) {
    try {
        $settings = Get-Content $settingsPath -Raw | ConvertFrom-Json
        if ($settings.Service) { $recordedService = [string]$settings.Service }
    } catch {}
}
$ownsDataDir = Test-Path $DataDir
if (-not $ownsDataDir -or ($recordedService -and $recordedService -ne $serviceName)) {
    if ($recordedService) {
        Write-Log "Keeping MySQL service '$recordedService'; it was not installed by DOTr HRIS."
    } else {
        Write-Log "Keeping MySQL; no DOTr HRIS database directory was found at $DataDir."
    }
    exit 0
}

# 1. Stop and delete the MySQL84 service that setup registered with
#    mysqld --install. A service left behind blocks the next setup.
$svc = Get-Service -Name $serviceName -ErrorAction SilentlyContinue
if ($svc) {
    Write-Log "Stopping and removing MySQL service '$serviceName'..."
    try { Stop-Service -Name $serviceName -Force -ErrorAction Stop } catch { & sc.exe stop $serviceName 2>&1 | Out-Null }
    $stoppedDeadline = (Get-Date).AddSeconds(60)
    while ((Get-Date) -lt $stoppedDeadline) {
        $svc = Get-Service -Name $serviceName -ErrorAction SilentlyContinue
        if (-not $svc -or $svc.Status -eq 'Stopped') { break }
        Start-Sleep -Seconds 1
    }
    & sc.exe delete $serviceName 2>&1 | Out-Null
    $goneDeadline = (Get-Date).AddSeconds(30)
    while ((Get-Date) -lt $goneDeadline -and (Get-Service -Name $serviceName -ErrorAction SilentlyContinue)) {
        Start-Sleep -Seconds 1
    }
    if (Get-Service -Name $serviceName -ErrorAction SilentlyContinue) {
        Write-Log "WARNING: MySQL service '$serviceName' is still registered. Restart Windows, then run 'sc.exe delete $serviceName' as administrator."
    } else {
        Write-Log "MySQL service '$serviceName' removed."
    }
} else {
    Write-Log "MySQL service '$serviceName' is not registered."
}

# 2. Uninstall the MySQL Server 8.4 program that the bundled MSI installed.
$uninstallRoots = @(
    'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall',
    'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall'
)
$products = @()
foreach ($root in $uninstallRoots) {
    if (-not (Test-Path $root)) { continue }
    foreach ($key in @(Get-ChildItem $root -ErrorAction SilentlyContinue)) {
        $props = Get-ItemProperty $key.PSPath -ErrorAction SilentlyContinue
        if ($props -and $props.DisplayName -like 'MySQL Server 8.4*' -and $key.PSChildName -match '^\{[0-9A-Fa-f-]+\}$') {
            $products += [pscustomobject]@{ Code = $key.PSChildName; Name = [string]$props.DisplayName }
        }
    }
}

if ($products.Count -eq 0) {
    Write-Log 'MySQL Server 8.4 is not registered as an installed program.'
} else {
    Start-Sleep -Seconds 2
    foreach ($product in $products) {
        Write-Log "Uninstalling $($product.Name)..."
        $msiLog = Join-Path $LogsDir 'mysql-uninstall.log'
        $msiArgs = "/x `"$($product.Code)`" /qn /norestart /l*v `"$msiLog`""
        $exitCode = -1
        for ($attempt = 1; $attempt -le 6; $attempt++) {
            $proc = Start-Process -FilePath 'msiexec.exe' -ArgumentList $msiArgs -Wait -PassThru
            $exitCode = $proc.ExitCode
            # 1618 = another Windows Installer job is running. Wait and retry.
            if ($exitCode -ne 1618) { break }
            Start-Sleep -Seconds 10
        }
        # 1605 = product already removed; 3010/1641 = success, restart needed.
        if ($exitCode -in @(0, 3010, 1641, 1605)) {
            Write-Log "$($product.Name) uninstalled (exit code $exitCode)."
        } else {
            Write-Log "WARNING: $($product.Name) did not uninstall cleanly (exit code $exitCode). See $msiLog"
        }
    }
}

Write-Log "Database files were kept at $DataDir."
Write-Log 'Database cleanup finished.'
exit 0
