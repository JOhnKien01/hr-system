#if !FileExists("tools\nssm.exe")
  #error "installer/tools/nssm.exe is missing. Copy it from another checkout (see docs/DEPLOYMENT_GUIDE.md section 3.0) before compiling."
#endif

; Shipped to {app}\tools and installed by setup-database.ps1 before the MySQL
; step: MySQL 8.4 aborts with 1603 on a Windows machine that has no Visual C++
; 2015-2022 x64 runtime.
#if !FileExists("tools\vc_redist.x64.exe")
  #error "installer/tools/vc_redist.x64.exe is missing. Download https://aka.ms/vs/17/release/vc_redist.x64.exe into installer/tools/ before compiling."
#endif

; Tailscale MSI ships to {app}\tailscale and is installed by setup-tailscale.ps1.
#if !FileExists("tailscale\tailscale-setup-1.106.6-amd64.msi")
  #error "installer/tailscale/tailscale-setup-1.106.6-amd64.msi is missing. Download the Tailscale MSI (see docs/TAILSCALE_GUIDE.md) into installer/tailscale/ before compiling."
#endif

; The shipped env template is generated so the fixed deployment settings
; (Google sign-in, SMTP) travel with the setup instead of being typed into
; C:\ProgramData\HRIS\config\.env on every machine. See
; installer/build-env-template.js.
#if !FileExists("config\.env.bundle")
  #error "installer/config/.env.bundle is missing. Run 'node installer/build-env-template.js' (npm run installer:build does it) before compiling."
#endif

; Public certificate that matches the code-signing key. Setup installs it into
; Trusted Root and Trusted Publishers so Windows shows the publisher name.
#if !FileExists("certs-public\dotr-hris-codesign.cer")
  #error "installer/certs-public/dotr-hris-codesign.cer is missing. Copy it from installer/certs/ before compiling."
#endif

; The install check is one of the five log files setup must leave in
; ProgramData\HRIS\Logs. Refuse to compile a setup that cannot run it.
#if !FileExists("scripts\check-install.ps1")
  #error "installer/scripts/check-install.ps1 is missing. The install check would be skipped."
#endif
#if !FileExists("scripts\check-install.cmd")
  #error "installer/scripts/check-install.cmd is missing. The Start Menu check shortcut would be broken."
#endif

#define AppName "DOTr HRIS"
#define AppVersion "1.6.15"
#define AppPublisher "Department of Transportation"
#define AppExeName "DOTr HRIS.exe"

[Setup]
AppId={{B8F3A2C1-4D5E-6F70-8A9B-0C1D2E3F4A5B}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher={#AppPublisher}
DefaultDirName={commonpf}\DOTr HRIS
DefaultGroupName={#AppName}
OutputDir=output\server
OutputBaseFilename=DOTr-HRIS-Setup-Server-{#AppVersion}
Compression=lzma2
SolidCompression=yes
PrivilegesRequired=admin
; MySQL 8.4 and the bundled Electron runtime both need Windows 10 1809 or
; newer. Refusing older Windows here is clearer than an MSI that fails later.
MinVersion=10.0.17763
ArchitecturesInstallIn64BitMode=x64
SetupIconFile=..\desktop\assets\app-icon.ico
; The app and the HRIS-Backend service are stopped explicitly in
; PrepareToInstall. Inno's Restart Manager only sends WM_CLOSE, which the app
; answers with a confirmation dialog, and the service restarts itself — that
; combination made upgrades over an existing install hang.
CloseApplications=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Files]
Source: "..\release\win-unpacked\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "tools\nssm.exe"; DestDir: "{app}\tools"; Flags: ignoreversion
; MySQL 8.4 needs the Microsoft Visual C++ 2015-2022 x64 runtime. It ships here
; so setup can install it before the database, which otherwise fails with 1603
; on a clean Windows.
Source: "tools\vc_redist.x64.exe"; DestDir: "{app}\tools"; Flags: ignoreversion
Source: "scripts\*.ps1"; DestDir: "{app}\scripts"; Flags: ignoreversion
Source: "scripts\*.js"; DestDir: "{app}\scripts"; Flags: ignoreversion
Source: "scripts\*.cmd"; DestDir: "{app}\scripts"; Flags: ignoreversion
Source: "certs-public\dotr-hris-codesign.cer"; DestDir: "{app}\certs"; Flags: ignoreversion
Source: "config\.env.bundle"; DestDir: "{app}\config"; DestName: ".env.template"; Flags: ignoreversion
; Extracted to {tmp} for the "MySQL database" wizard page, which runs before
; any file reaches {app}.
Source: "scripts\set-db-settings.ps1"; Flags: dontcopy
Source: "mysql\mysql-8.4.13.1-winx64.msi"; DestDir: "{app}\mysql"; Flags: ignoreversion
Source: "mysql\schema.sql"; DestDir: "{app}\mysql"; Flags: ignoreversion
Source: "mysql\seed.sql"; DestDir: "{app}\mysql"; Flags: ignoreversion
Source: "tailscale\tailscale-setup-1.106.6-amd64.msi"; DestDir: "{app}\tailscale"; Flags: ignoreversion
; The server setup ships no Tailscale auth key. The operator signs in on the
; server once from the Tailscale tray icon; setup keeps Tailscale in Unattended
; Mode and starts the service at boot so the server stays on the tailnet with
; no Windows user signed in.

[Dirs]
Name: "{commonappdata}\HRIS\config"
Name: "{commonappdata}\HRIS\Logs"
Name: "{commonappdata}\HRIS\Backups"

; Replace generated application folders instead of merging, so files removed
; between releases (Electron locales, backend modules) do not linger.
[InstallDelete]
Type: filesandordirs; Name: "{app}\resources"
Type: filesandordirs; Name: "{app}\locales"

; The database, config, service and check steps are run from Pascal script
; (RunSetupStep) instead of [Run] entries: a static StatusMsg looked frozen
; during the multi-minute database step, while RunSetupStep counts the elapsed
; time on the status line so the operator can see setup is still working.
[Run]
; Never start the app when the installation check failed: it would open on a
; missing or unreachable database and hide the real problem.
Filename: "{app}\{#AppExeName}"; Description: "Launch {#AppName}"; Flags: nowait postinstall skipifsilent; Check: InstallCheckPassed

[UninstallRun]
Filename: "powershell.exe"; Parameters: "-ExecutionPolicy Bypass -File ""{app}\scripts\uninstall-service.ps1"" -NssmPath ""{app}\tools\nssm.exe"""; Flags: runhidden waituntilterminated; RunOnceId: "UninstallHRISBackendService"
; Remove the MySQL84 service and MySQL Server 8.4 program that the setup
; installed, so a reinstall starts with no leftover MySQL service. A MySQL
; server that was already on the computer is left alone; the data directory
; under ProgramData\HRIS is kept.
Filename: "powershell.exe"; Parameters: "-ExecutionPolicy Bypass -File ""{app}\scripts\uninstall-database.ps1"" -ConfigDir ""{commonappdata}\HRIS\config"" -DataDir ""{commonappdata}\HRIS\MySQL\Data"" -LogsDir ""{commonappdata}\HRIS\Logs"""; Flags: runhidden waituntilterminated; RunOnceId: "UninstallHRISDatabase"
; Remove Tailscale only when this setup installed it; a Tailscale that was
; already on the computer is kept.
Filename: "powershell.exe"; Parameters: "-ExecutionPolicy Bypass -File ""{app}\scripts\uninstall-tailscale.ps1"" -ConfigDir ""{commonappdata}\HRIS\config"" -LogsDir ""{commonappdata}\HRIS\Logs"""; Flags: runhidden waituntilterminated; RunOnceId: "UninstallHRISTailscale"
; Remove the publisher certificate that setup added to the machine stores.
Filename: "certutil.exe"; Parameters: "-delstore Root 6427EBF809F0C84F7D5CDC7ED01DCC8740945F0D"; Flags: runhidden waituntilterminated; RunOnceId: "RemoveHRISPublisherCertRoot"
Filename: "certutil.exe"; Parameters: "-delstore TrustedPublisher 6427EBF809F0C84F7D5CDC7ED01DCC8740945F0D"; Flags: runhidden waituntilterminated; RunOnceId: "RemoveHRISPublisherCertPublisher"
; Remove the LAN/hotspot firewall rules added by setup.
Filename: "netsh.exe"; Parameters: "advfirewall firewall delete rule name=""DOTr HRIS Server (TCP 5000)"""; Flags: runhidden waituntilterminated; RunOnceId: "RemoveHRISFirewallTCP"
Filename: "netsh.exe"; Parameters: "advfirewall firewall delete rule name=""DOTr HRIS Server discovery (UDP 41234)"""; Flags: runhidden waituntilterminated; RunOnceId: "RemoveHRISFirewallUDP"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"
Name: "taskbaricon"; Description: "Pin {#AppName} to the taskbar"; GroupDescription: "{cm:AdditionalIcons}"
[Icons]
Name: "{group}\{#AppName}"; Filename: "{app}\{#AppExeName}"
Name: "{group}\{#AppName} (Check installation)"; Filename: "{app}\scripts\check-install.cmd"
Name: "{group}\{#AppName} (Backend service logs)"; Filename: "{commonappdata}\HRIS\Logs"
; Desktop shortcut and taskbar pin are for a fresh install only. Update mode
; hides the task page but Inno still applies the default checked tasks, so
; without this check an update created both icons again (seen in the 1.6.2
; update setup log).
Name: "{commondesktop}\{#AppName}"; Filename: "{app}\{#AppExeName}"; Tasks: desktopicon; Check: FreshInstallOnly
Name: "{userappdata}\Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar\{#AppName}"; Filename: "{app}\{#AppExeName}"; Tasks: taskbaricon; WorkingDir: "{app}"; Check: FreshInstallOnly

[Code]
const
  BackendService = 'HRIS-Backend';
  ServerPort = '5000';
  DiscoveryPort = '41234';

var
  InstallCheckFailed: Boolean;
  // Set when the app starts setup with /update over an existing install. Setup
  // then skips the question pages and shows only progress and the finish page.
  IsUpdateMode: Boolean;
  DbPage: TWizardPage;
  DbPortEdit: TNewEdit;
  DbPasswordEdit: TNewEdit;
  DbNoPasswordCheck: TNewCheckBox;
  DbServerFound: Boolean;
  DbDetectedPort: String;
  DbServiceName: String;

// --- MySQL database page ---------------------------------------------------
// A machine that already has a MySQL* service is reused as it is, and setup
// cannot know that server's root password. Without this page the install
// carried on with an empty password and the only symptom was "access denied"
// in the backend log. The page therefore asks for the port and the root
// password, tests them, and records them in db-settings.json (which
// setup-database.ps1 and init-config.ps1 read for DB_PORT / DB_PASSWORD).

function RunDbScript(const ExtraParams: String; var ResultCode: Integer): Boolean;
var
  Params: String;
begin
  Params :=
    '-NoProfile -ExecutionPolicy Bypass -File "' + ExpandConstant('{tmp}\set-db-settings.ps1') + '" ' +
    ExtraParams;
  Result := Exec('powershell.exe', Params, '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
end;

function ReadDbResult(const FileName, Key: String): String;
var
  Lines: TArrayOfString;
  I: Integer;
  Prefix: String;
begin
  Result := '';
  if not FileExists(FileName) then Exit;
  if not LoadStringsFromFile(FileName, Lines) then Exit;
  Prefix := Key + '=';
  for I := 0 to GetArrayLength(Lines) - 1 do
    if Pos(Prefix, Lines[I]) = 1 then
    begin
      Result := Trim(Copy(Lines[I], Length(Prefix) + 1, Length(Lines[I])));
      Exit;
    end;
end;

function DetectMySqlService(): Boolean;
var
  ResultCode: Integer;
  OutFile, Params: String;
begin
  Result := False;
  // Not used as a function: this Inno version does not allow the call in an
  // expression ("Type mismatch"), so the extracted file is checked instead.
  ExtractTemporaryFile('set-db-settings.ps1');
  if not FileExists(ExpandConstant('{tmp}\set-db-settings.ps1')) then Exit;
  OutFile := ExpandConstant('{tmp}\db-detect.txt');
  DeleteFile(OutFile);
  Params := '-Detect -ResultFile "' + OutFile + '"';
  if not RunDbScript(Params, ResultCode) then Exit;
  if ResultCode <> 0 then Exit;
  DbDetectedPort := ReadDbResult(OutFile, 'PORT');
  DbServiceName := ReadDbResult(OutFile, 'SERVICE');
  if DbDetectedPort = '' then DbDetectedPort := '3306';
  if DbServiceName = '' then DbServiceName := 'MySQL';
  Result := True;
end;

// Reads the install folder saved by the previous setup. Never expand {app} in
// InitializeSetup: Inno Setup has not initialized that constant yet, and doing
// so showed a runtime error on every in-app update (only the /update=1 path
// reached the check because the parameter test comes first).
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
    'Software\Microsoft\Windows\CurrentVersion\Uninstall\{B8F3A2C1-4D5E-6F70-8A9B-0C1D2E3F4A5B}_is1',
    'InstallLocation', InstallDir) then
    Result := InstallDir
  else if RegQueryStringValue(HKLM,
    'Software\Microsoft\Windows\CurrentVersion\Uninstall\{B8F3A2C1-4D5E-6F70-8A9B-0C1D2E3F4A5B}_is1',
    'Inno Setup: App Path', InstallDir) then
    Result := InstallDir;
  if Result = '' then
  begin
    if RegQueryStringValue(HKLM32,
      'Software\Microsoft\Windows\CurrentVersion\Uninstall\{B8F3A2C1-4D5E-6F70-8A9B-0C1D2E3F4A5B}_is1',
      'InstallLocation', InstallDir) then
      Result := InstallDir
    else if RegQueryStringValue(HKLM32,
      'Software\Microsoft\Windows\CurrentVersion\Uninstall\{B8F3A2C1-4D5E-6F70-8A9B-0C1D2E3F4A5B}_is1',
      'Inno Setup: App Path', InstallDir) then
      Result := InstallDir;
  end;
end;

// Used as the Check: parameter of the desktop and taskbar shortcuts so an
// in-app update never creates them again.
function FreshInstallOnly(): Boolean;
begin
  Result := not IsUpdateMode;
end;

function InitializeSetup(): Boolean;
var
  UpdateParam, InstalledDir: String;
begin
  DbServerFound := False;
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
  if (not WizardSilent) and (not IsUpdateMode) then
    DbServerFound := DetectMySqlService();
  Result := True;
end;

procedure InitializeWizard();
var
  Label1, Label2, HintLabel: TNewStaticText;
begin
  if IsUpdateMode then
  begin
    // Update mode: no folder, database or task questions. The existing
    // installation folder, database and .env stay as they are.
    WizardForm.WelcomePage.Visible := False;
    WizardForm.SelectDirPage.Visible := False;
    WizardForm.SelectComponentsPage.Visible := False;
    WizardForm.SelectProgramGroupPage.Visible := False;
    WizardForm.SelectTasksPage.Visible := False;
    WizardForm.ReadyPage.Visible := False;
  end;
  if not DbServerFound then Exit;

  DbPage := CreateCustomPage(wpSelectDir, 'MySQL database',
    'Setup found the MySQL service ' + DbServiceName + ' on this computer.');

  Label1 := TNewStaticText.Create(WizardForm);
  Label1.Parent := DbPage.Surface;
  Label1.Left := 0;
  Label1.Top := ScaleY(8);
  Label1.Caption := '&MySQL port:  (read from that service; change it only if it listens elsewhere)';

  DbPortEdit := TNewEdit.Create(WizardForm);
  DbPortEdit.Parent := DbPage.Surface;
  DbPortEdit.Left := 0;
  DbPortEdit.Top := Label1.Top + Label1.Height + ScaleY(3);
  DbPortEdit.Width := ScaleX(110);
  DbPortEdit.Text := DbDetectedPort;
  DbPortEdit.MaxLength := 5;

  Label2 := TNewStaticText.Create(WizardForm);
  Label2.Parent := DbPage.Surface;
  Label2.Left := 0;
  Label2.Top := DbPortEdit.Top + DbPortEdit.Height + ScaleY(14);
  Label2.Caption := 'MySQL root &password:  (checked when you click Next)';

  DbPasswordEdit := TNewEdit.Create(WizardForm);
  DbPasswordEdit.Parent := DbPage.Surface;
  DbPasswordEdit.Left := 0;
  DbPasswordEdit.Top := Label2.Top + Label2.Height + ScaleY(3);
  DbPasswordEdit.Width := ScaleX(260);
  DbPasswordEdit.PasswordChar := '*';

  DbNoPasswordCheck := TNewCheckBox.Create(WizardForm);
  DbNoPasswordCheck.Parent := DbPage.Surface;
  DbNoPasswordCheck.Left := 0;
  DbNoPasswordCheck.Top := DbPasswordEdit.Top + DbPasswordEdit.Height + ScaleY(8);
  DbNoPasswordCheck.Width := DbPage.SurfaceWidth;
  DbNoPasswordCheck.Caption := 'The MySQL root account has no password';

  HintLabel := TNewStaticText.Create(WizardForm);
  HintLabel.Parent := DbPage.Surface;
  HintLabel.Left := 0;
  HintLabel.Top := DbNoPasswordCheck.Top + DbNoPasswordCheck.Height + ScaleY(14);
  HintLabel.Width := DbPage.SurfaceWidth;
  HintLabel.AutoSize := False;
  HintLabel.WordWrap := True;
  HintLabel.Height := ScaleY(60);
  HintLabel.Caption :=
    'HRIS keeps its data in the database named "hris" on this server as user root. ' +
    'Leave the password empty to keep the one a previous setup saved. ' +
    'If the password is wrong, setup stays on this page so you can correct it; ' +
    'nothing is changed in MySQL.';
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var
  PortValue, ResultCode: Integer;
  Params, OutFile, Message, PasswordFile: String;
begin
  Result := True;
  if (DbPage = nil) or (CurPageID <> DbPage.ID) then Exit;

  PortValue := StrToIntDef(Trim(DbPortEdit.Text), 0);
  if (PortValue < 1) or (PortValue > 65535) then
  begin
    MsgBox('Enter the MySQL port as a number from 1 to 65535.', mbError, MB_OK);
    Result := False;
    Exit;
  end;

  OutFile := ExpandConstant('{tmp}\db-save.txt');
  PasswordFile := ExpandConstant('{tmp}\db-password.txt');
  DeleteFile(OutFile);
  Params :=
    '-ConfigDir "' + ExpandConstant('{commonappdata}\HRIS\config') + '"' +
    ' -Port ' + IntToStr(PortValue) +
    ' -ResultFile "' + OutFile + '"';

  if DbNoPasswordCheck.Checked then
    Params := Params + ' -ClearPassword'
  else
  begin
    // A file is used instead of an argument, so quotes and shell characters in
    // the password cannot break the command line.
    if not SaveStringToFile(PasswordFile, DbPasswordEdit.Text, False) then
    begin
      MsgBox('Setup could not write a temporary file. Run setup again.', mbError, MB_OK);
      Result := False;
      Exit;
    end;
    Params := Params + ' -PasswordFile "' + PasswordFile + '"';
  end;

  if not RunDbScript(Params, ResultCode) then
  begin
    MsgBox('The MySQL settings could not be saved. Run setup again.', mbError, MB_OK);
    Result := False;
    Exit;
  end;
  DeleteFile(PasswordFile);

  Message := ReadDbResult(OutFile, 'MESSAGE');
  if ResultCode <> 0 then
  begin
    if Message = '' then
      Message := 'MySQL did not accept those details (exit code ' + IntToStr(ResultCode) + ').';
    MsgBox(Message, mbError, MB_OK);
    Result := False;
    Exit;
  end;
  // Not an error: the settings were saved but the login could not be tested
  // (no mysql.exe on this machine), so do not let setup look verified.
  if Message <> '' then
    MsgBox(Message, mbInformation, MB_OK);
end;

function ServiceRegistered(): Boolean;
var
  ResultCode: Integer;
begin
  Result := Exec('sc.exe', 'query ' + BackendService, '', SW_HIDE, ewWaitUntilTerminated, ResultCode)
    and (ResultCode = 0);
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

// Compares dotted versions numerically; <0 when A is older than B.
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

// The database keeps whatever schema the newest install migrated it to, so
// running an older setup over a newer install is not a safe rollback.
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

function StopPreviousInstall(): Boolean;
var
  ResultCode: Integer;
  ScriptPath, NssmPath: String;
begin
  ScriptPath := ExpandConstant('{app}\scripts\uninstall-service.ps1');
  NssmPath := ExpandConstant('{app}\tools\nssm.exe');

  if FileExists(ScriptPath) then
    Exec('powershell.exe',
      '-NoProfile -ExecutionPolicy Bypass -File "' + ScriptPath + '" -NssmPath "' + NssmPath + '"',
      '', SW_HIDE, ewWaitUntilTerminated, ResultCode)
  else if ServiceRegistered() then
  begin
    // Upgrade from a build that did not ship the helper script.
    Exec('sc.exe', 'stop ' + BackendService, '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
    Sleep(3000);
    Exec('sc.exe', 'delete ' + BackendService, '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
    Sleep(2000);
  end;

  // The window and the service share one executable; stop the window last so
  // the service cannot restart it while setup replaces files.
  Exec('taskkill.exe', '/F /T /IM "{#AppExeName}"', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  Result := not ServiceRegistered();
end;

// Runs one long setup step in the background and keeps the status line moving
// with the elapsed time, so the window never looks frozen while a hidden
// PowerShell/MSI step runs for minutes. The step runs from a small .cmd file
// that writes its exit code to a marker file; this function polls for that
// marker and can still repaint the window. Returns the step's exit code, or
// -1 when it could not start, or -2 on timeout.
function RunSetupStep(const Title, StepName, Body: String; TimeoutSec: Integer): Integer;
var
  BatchPath, DonePath, WorkingDir: String;
  ResultCode, Elapsed, Code: Integer;
  DoneLines: TArrayOfString;
begin
  Result := -1;
  try
    DonePath := ExpandConstant('{tmp}\') + StepName + '.exit';
    BatchPath := ExpandConstant('{tmp}\') + StepName + '.cmd';
    WorkingDir := ExpandConstant('{app}');
    DeleteFile(DonePath);
    // Parentheses keep a digit exit code from being read as a file handle
    // (echo 1>file redirects stdout and writes "ECHO is on."; echo 0>file
    // writes an empty file), which made every step report exit code -1.
    if not SaveStringToFile(BatchPath,
      '@echo off' + #13#10 +
      Body + #13#10 +
      '(echo %errorlevel%)>"' + DonePath + '"' + #13#10, False) then
    begin
      Log(Title + ': could not write the temporary step file.');
      Exit;
    end;
    if not Exec(BatchPath, '', WorkingDir, SW_HIDE, ewNoWait, ResultCode) then
    begin
      Log(Title + ': could not start the step.');
      Exit;
    end;
    Elapsed := 0;
    while (not FileExists(DonePath)) and (Elapsed < TimeoutSec) do
    begin
      try
        if not WizardSilent then
        begin
          WizardForm.StatusLabel.Caption := Format(
            '%s  Still working... %d s elapsed.', [Title, Elapsed]);
          WizardForm.StatusLabel.Update;
        end;
      except
      end;
      Sleep(1000);
      Elapsed := Elapsed + 1;
    end;
    if not FileExists(DonePath) then
    begin
      Log(Title + ': timed out after ' + IntToStr(TimeoutSec) + ' s.');
      Result := -2;
      if not WizardSilent then
        MsgBox('Setup has waited ' + IntToStr(TimeoutSec div 60) + ' minutes for this step:' + #13#10#13#10 +
          Title + #13#10#13#10 +
          'It may still be running, or it may be stuck. Check the logs in ' +
          ExpandConstant('{commonappdata}\HRIS\Logs') + ' and ' + ExpandConstant('{commonappdata}\HRIS\config') + '\setup-database.log.',
          mbError, MB_OK);
      Exit;
    end;
    if LoadStringsFromFile(DonePath, DoneLines) and (GetArrayLength(DoneLines) > 0) then
      Code := StrToIntDef(Trim(DoneLines[0]), -1)
    else
      Code := -1;
    Log(Title + ': exit code ' + IntToStr(Code));
    Result := Code;
  except
    Log(Title + ': unexpected error while running the step.');
  end;
end;

// Writes a minimal FAIL report when the check script cannot run or never
// writes install-check.txt. ProgramData\HRIS\Logs must always get that fifth
// log file; its absence used to hide that the install check never ran.
procedure WriteFallbackCheckReport(const Reason: String);
var
  ReportPath, Text: String;
begin
  ReportPath := ExpandConstant('{commonappdata}\HRIS\Logs\install-check.txt');
  Text :=
    'DOTr HRIS - installation check' + #13#10 +
    '  App dir: ' + ExpandConstant('{app}') + #13#10 +
    '[FAIL] ' + Reason + #13#10 +
    'RESULT: FAIL - the installation check did not produce its normal report.' + #13#10;
  if SaveStringToFile(ReportPath, Text, False) then
    Log('Wrote fallback install-check.txt: ' + Reason)
  else
    Log('Could not write fallback install-check.txt: ' + Reason);
end;

// Verifies the whole install once the setup steps are done. Inno ignores the
// exit code of a [Run] entry, so a failed install-service.ps1 used to end in a
// silent "Finish" with no HRIS-Backend service; this check is the only place
// that failure can reach the operator.
function RunInstallCheck(): Integer;
var
  Body, AppDir, ConfigDir, ReportPath, CheckScript: String;
begin
  AppDir := ExpandConstant('{app}');
  ConfigDir := ExpandConstant('{commonappdata}\HRIS\config');
  ReportPath := ExpandConstant('{commonappdata}\HRIS\Logs\install-check.txt');
  CheckScript := AppDir + '\scripts\check-install.ps1';
  if not FileExists(CheckScript) then
  begin
    Log('Install check script is missing: ' + CheckScript);
    WriteFallbackCheckReport('The install check script is missing: ' + CheckScript + '. Re-run the setup file.');
    Result := -1;
    Exit;
  end;
  DeleteFile(ReportPath);
  Body :=
    'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "' + CheckScript + '"' +
    ' -AppDir "' + AppDir + '"' +
    ' -ConfigDir "' + ConfigDir + '"' +
    ' -LogsDir "' + ExpandConstant('{commonappdata}\HRIS\Logs') + '"' +
    ' -Repair';
  Result := RunSetupStep('Verifying the installation...', 'hris-check', Body, 600);
end;

// Returns the [FAIL] lines of install-check.txt so the message box shows the
// cause instead of only a log path.
function FailedCheckLines(const FileName: String): String;
var
  Lines: TArrayOfString;
  I: Integer;
begin
  Result := '';
  if not FileExists(FileName) then Exit;
  if not LoadStringsFromFile(FileName, Lines) then Exit;
  for I := 0 to GetArrayLength(Lines) - 1 do
    if Pos('[FAIL]', Lines[I]) > 0 then
      Result := Result + Trim(Lines[I]) + #13#10;
end;

// True only when the freshest install-check report says PASS. This keeps a
// stale report from turning a failed install into a successful one.
function LatestCheckPassed(): Boolean;
var
  Lines: TArrayOfString;
  I: Integer;
begin
  Result := False;
  if not FileExists(ExpandConstant('{commonappdata}\HRIS\Logs\install-check.txt')) then Exit;
  if not LoadStringsFromFile(ExpandConstant('{commonappdata}\HRIS\Logs\install-check.txt'), Lines) then Exit;
  for I := 0 to GetArrayLength(Lines) - 1 do
    if Pos('RESULT: PASS', Trim(Lines[I])) = 1 then
    begin
      Result := True;
      Exit;
    end;
end;

// Used as the Check: parameter of the "Launch" entry, so a failed check never
// opens the app on a broken backend.
function InstallCheckPassed: Boolean;
begin
  Result := not InstallCheckFailed;
end;

// Allows other PCs on the same LAN or Windows mobile hotspot to reach the
// backend (TCP 5000) and to hear the server discovery broadcast (UDP 41234).
// Without these rules Windows Firewall drops client connections silently.
procedure EnsureFirewallRules();
var
  ResultCode: Integer;
  RuleName: String;
begin
  RuleName := 'DOTr HRIS Server (TCP ' + ServerPort + ')';
  Exec('netsh.exe', 'advfirewall firewall delete rule name="' + RuleName + '"', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  if Exec('netsh.exe', 'advfirewall firewall add rule name="' + RuleName + '" dir=in action=allow protocol=TCP localport=' + ServerPort + ' profile=any', '', SW_HIDE, ewWaitUntilTerminated, ResultCode) and (ResultCode = 0) then
    Log('Firewall rule added: ' + RuleName)
  else
    Log('Could not add firewall rule ' + RuleName + ' (exit code ' + IntToStr(ResultCode) + ').');
  RuleName := 'DOTr HRIS Server discovery (UDP ' + DiscoveryPort + ')';
  Exec('netsh.exe', 'advfirewall firewall delete rule name="' + RuleName + '"', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  if Exec('netsh.exe', 'advfirewall firewall add rule name="' + RuleName + '" dir=in action=allow protocol=UDP localport=' + DiscoveryPort + ' profile=any', '', SW_HIDE, ewWaitUntilTerminated, ResultCode) and (ResultCode = 0) then
    Log('Firewall rule added: ' + RuleName)
  else
    Log('Could not add firewall rule ' + RuleName + ' (exit code ' + IntToStr(ResultCode) + ').');
end;

// Adds the shipped public certificate to the machine's Trusted Root and Trusted
// Publishers stores. Setup runs elevated, so no extra prompt is needed. A
// failure here is logged and does not stop setup.
procedure TrustPublisherCertificate();
var
  CertPath: String;
  ResultCode: Integer;
begin
  CertPath := ExpandConstant('{app}\certs\dotr-hris-codesign.cer');
  if not FileExists(CertPath) then
  begin
    Log('Publisher certificate not found: ' + CertPath);
    Exit;
  end;
  if Exec('certutil.exe', '-addstore -f Root "' + CertPath + '"', '', SW_HIDE, ewWaitUntilTerminated, ResultCode) and (ResultCode = 0) then
    Log('Publisher certificate added to Trusted Root.')
  else
    Log('Could not add the publisher certificate to Trusted Root (exit code ' + IntToStr(ResultCode) + ').');
  if Exec('certutil.exe', '-addstore -f TrustedPublisher "' + CertPath + '"', '', SW_HIDE, ewWaitUntilTerminated, ResultCode) and (ResultCode = 0) then
    Log('Publisher certificate added to Trusted Publishers.')
  else
    Log('Could not add the publisher certificate to Trusted Publishers (exit code ' + IntToStr(ResultCode) + ').');
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  CheckCode, StepCode: Integer;
  ReportPath, Problems, AppDir, ConfigDir, DataDir, LogsDir: String;
  Body: String;
begin
  if CurStep <> ssPostInstall then Exit;

  AppDir := ExpandConstant('{app}');
  Log('Post-install steps starting. App dir: ' + AppDir + '; update mode: ' + YesNo(IsUpdateMode));
  EnsureFirewallRules();
  TrustPublisherCertificate();
  ConfigDir := ExpandConstant('{commonappdata}\HRIS\config');
  DataDir := ExpandConstant('{commonappdata}\HRIS\MySQL\Data');
  LogsDir := ExpandConstant('{commonappdata}\HRIS\Logs');
  ReportPath := LogsDir + '\install-check.txt';

  // Database: the longest step (MySQL MSI, service start, schema import).
  Body :=
    'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "' + AppDir + '\scripts\setup-database.ps1"' +
    ' -MsiPath "' + AppDir + '\mysql\mysql-8.4.13.1-winx64.msi"' +
    ' -DataDir "' + DataDir + '"' +
    ' -ConfigDir "' + ConfigDir + '"';
  StepCode := RunSetupStep('Preparing the database (MySQL is installed only if this machine has none)...',
    'hris-db', Body, 1800);
  Log('setup-database.ps1 exit code: ' + IntToStr(StepCode));

  Body :=
    'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "' + AppDir + '\scripts\init-config.ps1"' +
    ' -AppDir "' + AppDir + '"' +
    ' -ConfigDir "' + ConfigDir + '"' +
    ' -LogsDir "' + LogsDir + '"' +
    ' -BackupsDir "' + ExpandConstant('{commonappdata}\HRIS\Backups') + '"' +
    ' -TemplatePath "' + AppDir + '\config\.env.template"';
  StepCode := RunSetupStep('Generating configuration...', 'hris-config', Body, 300);
  Log('init-config.ps1 exit code: ' + IntToStr(StepCode));

  Body :=
    'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "' + AppDir + '\scripts\install-service.ps1"' +
    ' -AppDir "' + AppDir + '"' +
    ' -NssmPath "' + AppDir + '\tools\nssm.exe"' +
    ' -EnvFile "' + ConfigDir + '\.env"' +
    ' -LogsDir "' + LogsDir + '"';
  StepCode := RunSetupStep('Starting the backend service...', 'hris-service', Body, 600);
  Log('install-service.ps1 exit code: ' + IntToStr(StepCode));

  // Tailscale: installs the shipped MSI and keeps it connected after logout and
  // reboot (Unattended Mode policy). No auth key is shipped; the operator signs
  // in once from the tray icon. A failure here does not stop the install, and
  // the install check reports the state as a warning.
  Body :=
    'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "' + AppDir + '\scripts\setup-tailscale.ps1"' +
    ' -MsiPath "' + AppDir + '\tailscale\tailscale-setup-1.106.6-amd64.msi"' +
    ' -ConfigDir "' + ConfigDir + '"' +
    ' -LogsDir "' + LogsDir + '"' +
    ' -AppDir "' + AppDir + '"' +
    ' -ForceUnattended';
  StepCode := RunSetupStep('Setting up the Tailscale private network...', 'hris-tailscale', Body, 600);
  Log('setup-tailscale.ps1 exit code: ' + IntToStr(StepCode));

  CheckCode := RunInstallCheck();
  if not FileExists(ReportPath) then
    WriteFallbackCheckReport('The installation check did not write install-check.txt (exit code ' + IntToStr(CheckCode) + ').');
  if (CheckCode = 0) and LatestCheckPassed() then
  begin
    Log('Installation check passed.');
    if (not WizardSilent) and (not IsUpdateMode) then
      MsgBox('Installation successful.' + #13#10#13#10 +
        'DOTr HRIS {#AppVersion} is installed and the backend is healthy.' + #13#10#13#10 +
        'Installed to: ' + AppDir + #13#10 +
        'Backend health check: http://127.0.0.1:5000/api/health' + #13#10 +
        'Check report: ' + ReportPath + #13#10#13#10 +
        'Use the checkbox below to launch it now, or open it later from the Start Menu.',
        mbInformation, MB_OK);
    Exit;
  end;

  InstallCheckFailed := True;

  Problems := FailedCheckLines(ReportPath);
  if Problems = '' then
    Problems := 'The latest installation check did not report PASS (exit code ' + IntToStr(CheckCode) + '). Open ' + ReportPath + ' for details.';
  Log('Installation check failed: ' + Problems);

  if not WizardSilent then
    MsgBox('Installation finished, but the health check failed.' + #13#10#13#10 +
      Trim(Problems) + #13#10#13#10 +
      'The backend is not available until this is fixed.' + #13#10#13#10 +
      'Full report: ' + ReportPath + #13#10 +
      'To fix it: Start Menu > DOTr HRIS > Check installation (it retries and repairs).',
      mbError, MB_OK);
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  if not IsUpdateMode then Exit;
  if CurPageID = wpInstalling then
    // No cancel in the middle of an update: half-replaced files and a stopped
    // service would leave the app broken.
    WizardForm.CancelButton.Enabled := False
  else if CurPageID = wpFinished then
  begin
    WizardForm.FinishedHeadingLabel.Caption := 'DOTr HRIS update is complete';
    WizardForm.FinishedLabel.Caption :=
      'DOTr HRIS {#AppVersion} is installed.' + #13#10#13#10 +
      'To finish the update, keep "Launch DOTr HRIS" checked below and click Finish. ' +
      'DOTr HRIS opens on the new version.';
  end;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  NeedsRestart := False;
  Result := '';
  Log('PrepareToInstall: update mode ' + YesNo(IsUpdateMode));
  if InstalledVersionIsNewer() then
  begin
    Result := 'A newer version of {#AppName} is already installed. This setup (' + '{#AppVersion}' +
      ') is older, and its database may already use the newer schema, so it will not run over it. ' +
      'Use the newer setup file, or uninstall first if you really need this version.';
    Log('PrepareToInstall refused: installed version is newer. ' + Result);
    Exit;
  end;
  if FileExists(ExpandConstant('{app}\{#AppExeName}')) or ServiceRegistered() then
  begin
    if not StopPreviousInstall() then
    begin
      Result := 'The previous DOTr HRIS backend service could not be stopped. ' +
        'Restart Windows (or stop the HRIS-Backend service in Services) and run this setup again.';
      Log('PrepareToInstall failed: ' + Result);
    end
    else
      Log('PrepareToInstall: previous app and service stopped.');
  end;
end;