; DOTr HRIS Client setup.
;
; The client is a thin Electron shell: it has no backend, no database and no
; local UI. It finds the admin server on the LAN/hotspot by UDP broadcast or
; connects to the address typed at first run, then loads the UI from that
; server. The server setup is installer\hris.iss.

#if !FileExists("tailscale\tailscale-setup-1.106.6-amd64.msi")
  #error "installer/tailscale/tailscale-setup-1.106.6-amd64.msi is missing. Download the Tailscale MSI (see docs/TAILSCALE_GUIDE.md) into installer/tailscale/ before compiling."
#endif
#if !FileExists("scripts\setup-tailscale.ps1")
  #error "installer/scripts/setup-tailscale.ps1 is missing. The client setup would not install Tailscale."
#endif
#if !FileExists("scripts\uninstall-tailscale.ps1")
  #error "installer/scripts/uninstall-tailscale.ps1 is missing. The client setup could not clean up Tailscale."
#endif

#define AppName "DOTr HRIS Client"
#define AppVersion "1.6.15"
#define AppPublisher "Department of Transportation"
#define AppExeName "DOTr HRIS Client.exe"

; Note: electron-builder.client.json sets productName to "DOTr HRIS Client",
; so the built exe is "DOTr HRIS Client.exe". Adjust AppExeName if you change
; productName.

[Setup]
AppId={{C9E4B3A2-5D6F-7A8B-9C0D-1E2F3A4B5C6D}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher={#AppPublisher}
DefaultDirName={commonpf}\DOTr HRIS Client
DefaultGroupName={#AppName}
; Keep keyed (private) and key-free (public) setups in separate folders.
#if FileExists("config\tailscale-client.json")
OutputDir=output\client\private
OutputBaseFilename=DOTr-HRIS-Client-Setup-{#AppVersion}-private-keyed
#else
OutputDir=output\client\public
OutputBaseFilename=DOTr-HRIS-Client-Setup-{#AppVersion}
#endif
Compression=lzma2
SolidCompression=yes
PrivilegesRequired=admin
MinVersion=10.0.17763
ArchitecturesInstallIn64BitMode=x64
SetupIconFile=..\desktop\assets\app-icon.ico
; The running client is closed explicitly in PrepareToInstall with taskkill,
; like the server setup. Restart Manager only sends WM_CLOSE, which can leave
; files locked during an upgrade.
CloseApplications=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Files]
Source: "..\release-client\win-unpacked\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "tailscale\tailscale-setup-1.106.6-amd64.msi"; DestDir: "{app}\tailscale"; Flags: ignoreversion
Source: "scripts\setup-tailscale.ps1"; DestDir: "{app}\scripts"; Flags: ignoreversion
Source: "scripts\uninstall-tailscale.ps1"; DestDir: "{app}\scripts"; Flags: ignoreversion
; Two optional Tailscale auth key sources, both deleted from {app}\config by
; setup-tailscale.ps1 after a join:
; 1. installer/config/tailscale-client.json (untracked) is embedded in this
;    setup. Treat such a build as private; a leaked key can only create a
;    pending device when tailnet device approval is on.
; 2. tailscale.json placed next to the setup exe is copied at install time
;    (see StageTailscaleConfig), so a public exe can join without a rebuild.
#if FileExists("config\tailscale-client.json")
Source: "config\tailscale-client.json"; DestDir: "{app}\config"; DestName: "tailscale.json"; Flags: ignoreversion
#endif

[Dirs]
Name: "{commonappdata}\HRIS Client\config"
Name: "{commonappdata}\HRIS Client\Logs"

; Replace generated application folders instead of merging, so files removed
; between releases do not linger.
[InstallDelete]
Type: filesandordirs; Name: "{app}\resources"
Type: filesandordirs; Name: "{app}\locales"

[Icons]
Name: "{group}\{#AppName}"; Filename: "{app}\{#AppExeName}"
; Desktop shortcut is for a fresh install only; update mode hides the task page
; but Inno still applies the default checked tasks.
Name: "{commondesktop}\{#AppName}"; Filename: "{app}\{#AppExeName}"; Tasks: desktopicon; Check: FreshInstallOnly

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Run]
Filename: "{app}\{#AppExeName}"; Description: "Launch {#AppName}"; Flags: nowait postinstall skipifsilent

[UninstallRun]
; Remove the discovery firewall rule added by setup. The saved server address
; (%APPDATA%\DOTr HRIS Client\client.json) is kept on purpose so a reinstall
; reconnects to the same server without discovery.
Filename: "netsh.exe"; Parameters: "advfirewall firewall delete rule name=""DOTr HRIS Client discovery (UDP 41234)"""; Flags: runhidden waituntilterminated; RunOnceId: "RemoveHRISClientFirewallUDP"
; Remove Tailscale only when this client setup installed it; a Tailscale that
; was already on the PC (or was installed by the server setup) is kept.
Filename: "powershell.exe"; Parameters: "-ExecutionPolicy Bypass -File ""{app}\scripts\uninstall-tailscale.ps1"" -ConfigDir ""{commonappdata}\HRIS Client\config"" -LogsDir ""{commonappdata}\HRIS Client\Logs"""; Flags: runhidden waituntilterminated; RunOnceId: "UninstallHRISClientTailscale"

[Code]
const
  DiscoveryPort = '41234';

var
  IsUpdateMode: Boolean;

function YesNo(B: Boolean): String;
begin
  if B then Result := 'yes' else Result := 'no';
end;

function GetInstalledAppDir(): String;
var
  InstallDir: String;
begin
  Result := '';
  if RegQueryStringValue(HKLM,
    'Software\Microsoft\Windows\CurrentVersion\Uninstall\{C9E4B3A2-5D6F-7A8B-9C0D-1E2F3A4B5C6D}_is1',
    'InstallLocation', InstallDir) then
    Result := InstallDir
  else if RegQueryStringValue(HKLM,
    'Software\Microsoft\Windows\CurrentVersion\Uninstall\{C9E4B3A2-5D6F-7A8B-9C0D-1E2F3A4B5C6D}_is1',
    'Inno Setup: App Path', InstallDir) then
    Result := InstallDir;
  if Result = '' then
  begin
    if RegQueryStringValue(HKLM32,
      'Software\Microsoft\Windows\CurrentVersion\Uninstall\{C9E4B3A2-5D6F-7A8B-9C0D-1E2F3A4B5C6D}_is1',
      'InstallLocation', InstallDir) then
      Result := InstallDir
    else if RegQueryStringValue(HKLM32,
      'Software\Microsoft\Windows\CurrentVersion\Uninstall\{C9E4B3A2-5D6F-7A8B-9C0D-1E2F3A4B5C6D}_is1',
      'Inno Setup: App Path', InstallDir) then
      Result := InstallDir;
  end;
end;

function FreshInstallOnly(): Boolean;
begin
  Result := not IsUpdateMode;
end;

function VersionPart(const V: String; Index: Integer): Integer;
var
  I, Part, Start: Integer;
begin
  Result := 0;
  Part := 0;
  Start := 1;
  for I := 1 to Length(V) do
  begin
    if V[I] = '.' then
    begin
      if Part = Index then
      begin
        Result := StrToIntDef(Copy(V, Start, I - Start), 0);
        Exit;
      end;
      Inc(Part);
      Start := I + 1;
    end;
  end;
  if Part = Index then
    Result := StrToIntDef(Copy(V, Start, Length(V) - Start + 1), 0);
end;

function CompareVersions(const A, B: String): Integer;
var
  I, X, Y: Integer;
begin
  Result := 0;
  for I := 0 to 3 do
  begin
    X := VersionPart(A, I);
    Y := VersionPart(B, I);
    if X <> Y then
    begin
      if X > Y then Result := 1 else Result := -1;
      Exit;
    end;
  end;
end;

function InstalledVersionIsNewer(): Boolean;
var
  PreviousExe, PreviousVersion: String;
begin
  Result := False;
  PreviousExe := ExpandConstant('{app}\{#AppExeName}');
  if FileExists(PreviousExe) then
  begin
    if GetVersionNumbersString(PreviousExe, PreviousVersion) then
      Result := CompareVersions(PreviousVersion, '{#AppVersion}') > 0;
  end;
end;

function InitializeSetup(): Boolean;
var
  UpdateParam, InstalledDir: String;
begin
  IsUpdateMode := False;
  UpdateParam := ExpandConstant('{param:update|0}');
  Log('Update parameter: ' + UpdateParam);
  if UpdateParam = '1' then
  begin
    InstalledDir := GetInstalledAppDir();
    Log('Previous install folder from registry: ' + InstalledDir);
    IsUpdateMode := (InstalledDir <> '') and FileExists(InstalledDir + '\{#AppExeName}');
  end;
  Log('Update mode: ' + YesNo(IsUpdateMode));
  Result := True;
end;

procedure InitializeWizard();
begin
  if IsUpdateMode then
  begin
    // Update mode: no folder, component or task questions. The existing
    // installation folder and saved server address stay as they are.
    WizardForm.WelcomePage.Visible := False;
    WizardForm.SelectDirPage.Visible := False;
    WizardForm.SelectComponentsPage.Visible := False;
    WizardForm.SelectProgramGroupPage.Visible := False;
    WizardForm.SelectTasksPage.Visible := False;
    WizardForm.ReadyPage.Visible := False;
  end;
end;

// Allows the client to receive the server discovery broadcast (UDP 41234).
// Outbound connections to the server need no rule.
procedure EnsureClientFirewallRule();
var
  ResultCode: Integer;
  RuleName, AppPath: String;
begin
  RuleName := 'DOTr HRIS Client discovery (UDP ' + DiscoveryPort + ')';
  AppPath := ExpandConstant('{app}\{#AppExeName}');
  Exec('netsh.exe', 'advfirewall firewall delete rule name="' + RuleName + '"', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  if Exec('netsh.exe',
    'advfirewall firewall add rule name="' + RuleName + '" dir=in action=allow program="' + AppPath +
    '" protocol=UDP localport=' + DiscoveryPort + ' profile=any',
    '', SW_HIDE, ewWaitUntilTerminated, ResultCode) and (ResultCode = 0) then
    Log('Firewall rule added: ' + RuleName)
  else
    Log('Could not add firewall rule ' + RuleName + ' (exit code ' + IntToStr(ResultCode) + ').');
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  ResultCode: Integer;
begin
  NeedsRestart := False;
  Result := '';
  Log('PrepareToInstall: update mode ' + YesNo(IsUpdateMode));
  if InstalledVersionIsNewer() then
  begin
    Result := 'A newer version of {#AppName} is already installed. This setup (' + '{#AppVersion}' +
      ') is older. Use the newer setup file, or uninstall first if you really need this version.';
    Log('PrepareToInstall refused: installed version is newer. ' + Result);
    Exit;
  end;
  if FileExists(ExpandConstant('{app}\{#AppExeName}')) then
  begin
    Exec('taskkill.exe', '/F /T /IM "{#AppExeName}"', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
    Sleep(1000);
    Log('PrepareToInstall: running client closed (taskkill exit code ' + IntToStr(ResultCode) + ').');
  end;
end;

// Copies an optional tailscale.json from the folder that holds this setup exe
// into {app}\config, where setup-tailscale.ps1 reads it. The key is never
// compiled into the exe. The script deletes this copy after a successful join.
procedure StageTailscaleConfig();
var
  SrcConfig, DstDir, DstConfig: String;
begin
  SrcConfig := ExpandConstant('{src}\tailscale.json');
  if not FileExists(SrcConfig) then
  begin
    Log('No optional Tailscale config next to the setup exe.');
    Exit;
  end;
  DstDir := ExpandConstant('{app}\config');
  DstConfig := DstDir + '\tailscale.json';
  if not ForceDirectories(DstDir) then
  begin
    Log('Could not create folder: ' + DstDir);
    Exit;
  end;
  if FileCopy(SrcConfig, DstConfig, True) then
    Log('Copied optional Tailscale config from the setup folder.')
  else
    Log('Could not copy Tailscale config to ' + DstConfig + '.');
end;

// Installs the shipped Tailscale MSI and joins the tailnet when StageTailscaleConfig
// found an optional tailscale.json next to the setup exe. Optional: a missing key
// or a failure is logged and does not stop the client install, because the client
// can still connect by LAN/hotspot discovery or a typed server address.
procedure EnsureTailscale();
var
  ResultCode: Integer;
  ScriptPath, AppPath, ConfigDir, LogsDir: String;
begin
  ScriptPath := ExpandConstant('{app}\scripts\setup-tailscale.ps1');
  if not FileExists(ScriptPath) then
  begin
    Log('Tailscale setup script missing: ' + ScriptPath);
    Exit;
  end;
  AppPath := ExpandConstant('{app}');
  ConfigDir := ExpandConstant('{commonappdata}\HRIS Client\config');
  LogsDir := ExpandConstant('{commonappdata}\HRIS Client\Logs');
  StageTailscaleConfig();
  if Exec('powershell.exe',
    '-NoProfile -ExecutionPolicy Bypass -File "' + ScriptPath + '"' +
    ' -MsiPath "' + AppPath + '\tailscale\tailscale-setup-1.106.6-amd64.msi"' +
    ' -ConfigDir "' + ConfigDir + '"' +
    ' -LogsDir "' + LogsDir + '"' +
    ' -AppDir "' + AppPath + '"',
    '', SW_HIDE, ewWaitUntilTerminated, ResultCode) then
    Log('setup-tailscale.ps1 exit code: ' + IntToStr(ResultCode))
  else
    Log('Could not run setup-tailscale.ps1.');
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep <> ssPostInstall then Exit;
  EnsureClientFirewallRule();
  EnsureTailscale();
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  if not IsUpdateMode then Exit;
  if CurPageID = wpInstalling then
    WizardForm.CancelButton.Enabled := False
  else if CurPageID = wpFinished then
  begin
    WizardForm.FinishedHeadingLabel.Caption := 'DOTr HRIS Client update is complete';
    WizardForm.FinishedLabel.Caption :=
      'DOTr HRIS Client {#AppVersion} is installed.' + #13#10#13#10 +
      'To finish the update, keep "Launch DOTr HRIS Client" checked below and click Finish.';
  end;
end;
