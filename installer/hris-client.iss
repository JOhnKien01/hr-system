; DOTr HRIS Client setup.
;
; The client is a thin Electron shell: it has no backend, no database and no
; local UI. It finds the admin server on the LAN/hotspot by UDP broadcast or
; connects to the address typed at first run, then loads the UI from that
; server. The server setup is installer\hris.iss.

#define AppName "DOTr HRIS Client"
#define AppVersion "1.6.12"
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
OutputDir=output\client
OutputBaseFilename=DOTr-HRIS-Client-Setup-{#AppVersion}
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

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep <> ssPostInstall then Exit;
  EnsureClientFirewallRule();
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
