# Installs the Tailscale MSI that the setup ships, turns on Unattended Mode and
# joins the DOTr tailnet when {app}\config\tailscale.json holds an auth key.
#
# Same rule as MySQL: a Tailscale that is already on the computer (installed by
# hand or by another tool) is left untouched and no ownership marker is written,
# so the uninstaller keeps it.
#
# Tailscale is optional. The hotspot/LAN UDP discovery path still works without
# it, so a failure here is logged and exits 0; the install check reports the
# state as a warning.
param(
    [Parameter(Mandatory = $true)][string]$MsiPath,
    [Parameter(Mandatory = $true)][string]$ConfigDir,
    [string]$LogsDir = '',
    [string]$AppDir = ''
)

$ErrorActionPreference = 'Stop'
if (-not $AppDir) { $AppDir = Split-Path -Parent $PSScriptRoot }
$setupLog = Join-Path $ConfigDir 'setup-tailscale.log'

function Write-SetupLog {
    param([string]$Message)
    Write-Host $Message
    try { Add-Content -Path $setupLog -Value "[$(Get-Date -Format s)] $Message" -Encoding UTF8 } catch {}
}

trap {
    $line = "[$(Get-Date -Format s)] $($_.Exception.Message)"
    Write-Host $line
    try { Add-Content -Path $setupLog -Value $line -Encoding UTF8 } catch {}
    exit 1
}

try { New-Item -ItemType Directory -Path $ConfigDir -Force | Out-Null } catch {}
Write-SetupLog 'Starting Tailscale step.'

function Get-TailscaleExe {
    $candidates = @(
        (Join-Path $env:ProgramFiles 'Tailscale\tailscale.exe')
    )
    if (${env:ProgramFiles(x86)}) { $candidates += (Join-Path ${env:ProgramFiles(x86)} 'Tailscale\tailscale.exe') }
    foreach ($candidate in $candidates) {
        if ($candidate -and (Test-Path -LiteralPath $candidate)) { return $candidate }
    }
    return ''
}

function Get-TailscaleProducts {
    $found = @()
    $roots = @(
        'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall',
        'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall'
    )
    foreach ($root in $roots) {
        if (-not (Test-Path $root)) { continue }
        foreach ($key in @(Get-ChildItem $root -ErrorAction SilentlyContinue)) {
            $props = Get-ItemProperty $key.PSPath -ErrorAction SilentlyContinue
            if ($props -and $props.DisplayName -like 'Tailscale*' -and $key.PSChildName -match '^\{[0-9A-Fa-f-]+\}$') {
                $found += [pscustomobject]@{
                    Code      = $key.PSChildName
                    Name      = [string]$props.DisplayName
                    Uninstall = [string]$props.UninstallString
                }
            }
        }
    }
    return $found
}

function Test-TailscaleInstalled {
    if (Get-TailscaleExe) { return $true }
    if (Get-Service -Name 'Tailscale' -ErrorAction SilentlyContinue) { return $true }
    return (@(Get-TailscaleProducts).Count -gt 0)
}

# Remove the shipped auth key copy once it is no longer needed, so the secret
# does not stay in the install folder.
function Remove-AuthKeyConfig {
    if (Test-Path -LiteralPath $configFile) {
        try { Remove-Item -LiteralPath $configFile -Force } catch {}
    }
}

$configFile = Join-Path $AppDir 'config\tailscale.json'
$authKeyFile = Join-Path $ConfigDir 'tailscale-authkey.txt'

if (Test-TailscaleInstalled) {
    Write-SetupLog 'Tailscale is already installed on this computer; leaving it untouched.'
    Remove-AuthKeyConfig
    exit 0
}

if (-not (Test-Path -LiteralPath $MsiPath)) {
    throw "Tailscale MSI not found: $MsiPath"
}

$msiLog = Join-Path $ConfigDir 'tailscale-install.log'
$msiArgs = "/i `"$MsiPath`" /qn /norestart /l*v `"$msiLog`""
# Error 1618 = another Windows Installer job is running (Windows Update, another
# setup). Wait and retry, like the MySQL step does.
$maxAttempts = 12
$retryDelaySec = 15
$proc = $null
for ($attempt = 1; $attempt -le $maxAttempts; $attempt++) {
    $proc = Start-Process -FilePath 'msiexec.exe' -ArgumentList $msiArgs -Wait -PassThru
    if ($proc.ExitCode -ne 1618) { break }
    if ($attempt -eq $maxAttempts) { break }
    $note = "msiexec returned 1618 (another installation in progress) on attempt $attempt of $maxAttempts; waiting $retryDelaySec s and retrying."
    Write-SetupLog $note
    Start-Sleep -Seconds $retryDelaySec
}
if ($proc.ExitCode -notin @(0, 3010, 1641)) {
    throw "msiexec failed with code $($proc.ExitCode) while installing Tailscale. See $msiLog and $MsiPath"
}
if ($proc.ExitCode -in @(3010, 1641)) {
    Write-SetupLog "Tailscale MSI reported success and requests a restart (code $($proc.ExitCode)); continuing."
}

# msiexec can return before the files land, so poll for the program instead of
# failing on the first look.
$tailscaleExe = ''
$deadline = (Get-Date).AddSeconds(120)
while ((Get-Date) -lt $deadline) {
    $tailscaleExe = Get-TailscaleExe
    if ($tailscaleExe) { break }
    Start-Sleep -Seconds 3
}
if (-not $tailscaleExe) {
    throw "tailscale.exe was not found under C:\Program Files\Tailscale after the MSI install. See $msiLog"
}

# Record that this setup installed Tailscale, so the uninstaller removes it.
# A Tailscale that was already on the computer never reaches this point.
$productCode = ''
$product = @(Get-TailscaleProducts) | Where-Object { $_.Uninstall -match '(?i)msiexec' } | Select-Object -First 1
if ($product) { $productCode = $product.Code }
$marker = Join-Path $ConfigDir 'tailscale-installed-by-hris.json'
$markerData = [ordered]@{
    InstalledAt = (Get-Date -Format s)
    ProductCode = $productCode
    MsiPath     = $MsiPath
}
$markerData | ConvertTo-Json | Set-Content -Path $marker -Encoding UTF8
Write-SetupLog "Tailscale installed from $MsiPath."

$authKey = ''
$hostname = ''
if (Test-Path -LiteralPath $configFile) {
    try {
        $cfg = Get-Content -LiteralPath $configFile -Raw | ConvertFrom-Json
        if ($cfg.authKey) { $authKey = [string]$cfg.authKey }
        if ($cfg.hostname) { $hostname = [string]$cfg.hostname }
    } catch {
        Write-SetupLog "WARNING: $configFile could not be read: $($_.Exception.Message)"
    }
}

$prevPreference = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
$output = @()
$tsCode = 0
$joined = $false
try {
    if ($authKey) {
        # The key travels in a file so it does not appear in the command line.
        Set-Content -Path $authKeyFile -Value $authKey -Encoding ASCII -NoNewline
        $upArgs = @('up', "--authkey=file:$authKeyFile", '--unattended', '--timeout=120s')
        if ($hostname) { $upArgs += "--hostname=$hostname" }
        $output = @(& $tailscaleExe @upArgs 2>&1)
        $tsCode = $LASTEXITCODE
        $joined = ($tsCode -eq 0)
    } else {
        # No auth key: still turn on Unattended Mode so a later sign-in survives
        # sign-out and reboot.
        $output = @(& $tailscaleExe set --unattended 2>&1)
        $tsCode = $LASTEXITCODE
    }
    $tailscaleIp = ''
    if ($joined) {
        $tailscaleIp = [string](@(& $tailscaleExe ip -4 2>$null) | Select-Object -First 1)
    }
} finally {
    $ErrorActionPreference = $prevPreference
    if (Test-Path -LiteralPath $authKeyFile) {
        try { Remove-Item -LiteralPath $authKeyFile -Force } catch {}
    }
}

$outputText = (($output | ForEach-Object { [string]$_ }) -join ' ').Trim()
if ($authKey -and -not $joined) {
    Write-SetupLog "WARNING: Tailscale could not join the tailnet (exit code $tsCode). $outputText"
    Write-SetupLog "This PC is not on the tailnet yet. $configFile was kept; fix the auth key and run setup again, or sign in from the Tailscale tray icon. Clients can still connect on the same LAN or hotspot."
    exit 0
}
if (-not $authKey -and $tsCode -ne 0) {
    Write-SetupLog "WARNING: Tailscale Unattended Mode could not be turned on (exit code $tsCode). $outputText"
}
if ($authKey) {
    $addressText = if ($tailscaleIp) { $tailscaleIp } else { '(address not reported yet)' }
    Write-SetupLog "Joined the tailnet. Tailscale address: $addressText"
    Remove-AuthKeyConfig
} else {
    Write-SetupLog "No Tailscale auth key was configured ($configFile was not shipped). Tailscale is installed but not signed in; sign in from the Tailscale tray icon."
}
Write-SetupLog 'Tailscale setup finished.'
exit 0
