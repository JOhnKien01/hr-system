# Removes the Tailscale program only when the DOTr HRIS setup installed it
# (recorded in tailscale-installed-by-hris.json). A Tailscale that was already
# on the computer is left alone, same rule as MySQL.
# Runs only from the uninstaller ([UninstallRun]). Upgrades call
# install-service.ps1 only and never reach this script.
param(
    [string]$ConfigDir = 'C:\ProgramData\HRIS\config',
    [string]$LogsDir = 'C:\ProgramData\HRIS\Logs'
)

$ErrorActionPreference = 'SilentlyContinue'
$logPath = Join-Path $LogsDir 'uninstall-tailscale.log'

function Write-Log {
    param([string]$Message)
    Write-Host $Message
    try { Add-Content -Path $logPath -Value "[$(Get-Date -Format s)] $Message" -Encoding UTF8 } catch {}
}

try { New-Item -ItemType Directory -Path $LogsDir -Force | Out-Null } catch {}
Write-Log 'Starting Tailscale cleanup.'

$marker = Join-Path $ConfigDir 'tailscale-installed-by-hris.json'
if (-not (Test-Path -LiteralPath $marker)) {
    Write-Log 'Tailscale was not installed by DOTr HRIS; keeping it.'
    exit 0
}

$recordedCode = ''
try {
    $recorded = Get-Content -LiteralPath $marker -Raw | ConvertFrom-Json
    if ($recorded.ProductCode) { $recordedCode = [string]$recorded.ProductCode }
} catch {}

$products = @()
if ($recordedCode) {
    $products += [pscustomobject]@{ Code = $recordedCode; Name = 'Tailscale' }
}
if ($products.Count -eq 0) {
    $roots = @(
        'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall',
        'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall'
    )
    foreach ($root in $roots) {
        if (-not (Test-Path $root)) { continue }
        foreach ($key in @(Get-ChildItem $root -ErrorAction SilentlyContinue)) {
            $props = Get-ItemProperty $key.PSPath -ErrorAction SilentlyContinue
            if (-not $props) { continue }
            if ($props.DisplayName -notlike 'Tailscale*') { continue }
            if ($key.PSChildName -notmatch '^\{[0-9A-Fa-f-]+\}$') { continue }
            if ([string]$props.UninstallString -notmatch '(?i)msiexec') { continue }
            $products += [pscustomobject]@{ Code = $key.PSChildName; Name = [string]$props.DisplayName }
        }
    }
}

if ($products.Count -eq 0) {
    Write-Log 'Tailscale is not registered as an MSI program; nothing to remove.'
    Remove-Item -LiteralPath $marker -Force
    exit 0
}

$allRemoved = $true
foreach ($product in $products) {
    Write-Log "Uninstalling $($product.Name)..."
    $msiLog = Join-Path $LogsDir 'tailscale-uninstall.log'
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
        $allRemoved = $false
    }
}

if ($allRemoved) {
    # Remove Tailscale policies this setup wrote (client hidden windowed UI and
    # pinned tailnet, server UnattendedMode) so a later manual Tailscale install
    # is not locked to these settings.
    $policyKey = 'HKLM:\SOFTWARE\Policies\Tailscale'
    if (Test-Path -LiteralPath $policyKey) {
        foreach ($name in @('HideWindowedUI', 'OnboardingFlow', 'Tailnet', 'UnattendedMode')) {
            Remove-ItemProperty -Path $policyKey -Name $name -ErrorAction SilentlyContinue
        }
        Write-Log 'Removed Tailscale policies written by the DOTr HRIS setup.'
    }
    Remove-Item -LiteralPath $marker -Force
} else {
    Write-Log 'Tailscale ownership marker kept so a later uninstall can try again.'
}
Write-Log 'Tailscale cleanup finished.'
exit 0
