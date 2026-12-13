#if !FileExists("tools\nssm.exe")
  #error "installer/tools/nssm.exe is missing. Copy it from another checkout (see docs/DEPLOYMENT_GUIDE.md section 3.0) before compiling."
#endif

; The shipped env template is generated so the fixed deployment settings
; (Google sign-in, SMTP) travel with the setup instead of being typed into
; C:\ProgramData\HRIS\config\.env on every machine. See
; installer/build-env-template.js.
#if !FileExists("config\.env.bundle")
  #error "installer/config/.env.bundle is missing. Run 'node installer/build-env-template.js' (npm run installer:build does it) before compiling."
#endif

#define AppName "DOTr HRIS"
#define AppVersion "1.1.7"
#define AppPublisher "Department of Transportation"
#define AppExeName "DOTr HRIS.exe"

[Setup]
AppId={{B8F3A2C1-4D5E-6F70-8A9B-0C1D2E3F4A5B}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher={#AppPublisher}
DefaultDirName={commonpf}\DOTr HRIS
DefaultGroupName={#AppName}
OutputDir=output
OutputBaseFilename=DOTr-HRIS-Setup-{#AppVersion}
Compression=lzma2
SolidCompression=yes
PrivilegesRequired=admin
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
Source: "scripts\*.ps1"; DestDir: "{app}\scripts"; Flags: ignoreversion
Source: "scripts\*.cmd"; DestDir: "{app}\scripts"; Flags: ignoreversion
Source: "config\.env.bundle"; DestDir: "{app}\config"; DestName: ".env.template"; Flags: ignoreversion
Source: "mysql\mysql-8.4.13.1-winx64.msi"; DestDir: "{app}\mysql"; Flags: ignoreversion
Source: "mysql\schema.sql"; DestDir: "{app}\mysql"; Flags: ignoreversion
Source: "mysql\seed.sql"; DestDir: "{app}\mysql"; Flags: ignoreversion

[Dirs]
Name: "{commonappdata}\HRIS\config"
Name: "{commonappdata}\HRIS\Logs"
Name: "{commonappdata}\HRIS\Backups"

; Replace generated application folders instead of merging, so files removed
; between releases (Electron locales, backend modules) do not linger.
[InstallDelete]
Type: filesandordirs; Name: "{app}\resources"
Type: filesandordirs; Name: "{app}\locales"

[Run]
Filename: "powershell.exe"; Parameters: "-ExecutionPolicy Bypass -File ""{app}\scripts\setup-database.ps1"" -MsiPath ""{app}\mysql\mysql-8.4.13.1-winx64.msi"" -DataDir ""{commonappdata}\HRIS\MySQL\Data"" -ConfigDir ""{commonappdata}\HRIS\config"""; StatusMsg: "Preparing the database (MySQL is installed only if this machine has none)..."; Flags: runhidden waituntilterminated
Filename: "powershell.exe"; Parameters: "-ExecutionPolicy Bypass -File ""{app}\scripts\init-config.ps1"" -AppDir ""{app}"" -ConfigDir ""{commonappdata}\HRIS\config"" -LogsDir ""{commonappdata}\HRIS\Logs"" -BackupsDir ""{commonappdata}\HRIS\Backups"" -TemplatePath ""{app}\config\.env.template"""; StatusMsg: "Generating configuration..."; Flags: runhidden waituntilterminated
Filename: "powershell.exe"; Parameters: "-ExecutionPolicy Bypass -File ""{app}\scripts\install-service.ps1"" -AppDir ""{app}"" -NssmPath ""{app}\tools\nssm.exe"" -EnvFile ""{commonappdata}\HRIS\config\.env"" -LogsDir ""{commonappdata}\HRIS\Logs"""; StatusMsg: "Starting the backend service..."; Flags: runhidden waituntilterminated
Filename: "{app}\{#AppExeName}"; Description: "Launch {#AppName}"; Flags: nowait postinstall skipifsilent

[UninstallRun]
Filename: "powershell.exe"; Parameters: "-ExecutionPolicy Bypass -File ""{app}\scripts\uninstall-service.ps1"" -NssmPath ""{app}\tools\nssm.exe"""; Flags: runhidden waituntilterminated; RunOnceId: "UninstallHRISBackendService"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"
[Icons]
Name: "{group}\{#AppName}"; Filename: "{app}\{#AppExeName}"
Name: "{group}\{#AppName} (Check installation)"; Filename: "{app}\scripts\check-install.cmd"
Name: "{group}\{#AppName} (Backend service logs)"; Filename: "{commonappdata}\HRIS\Logs"
Name: "{commondesktop}\{#AppName}"; Filename: "{app}\{#AppExeName}"; Tasks: desktopicon

[Code]
const
  BackendService = 'HRIS-Backend';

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

// Verifies the whole install once the [Run] steps are done. Inno ignores the
// exit code of a [Run] entry, so a failed install-service.ps1 used to end in a
// silent "Finish" with no HRIS-Backend service; this check is the only place
// that failure can reach the operator.
function RunInstallCheck(): Integer;
var
  ResultCode: Integer;
  Params: String;
begin
  Params :=
    '-NoProfile -ExecutionPolicy Bypass -File "' + ExpandConstant('{app}\scripts\check-install.ps1') + '"' +
    ' -AppDir "' + ExpandConstant('{app}') + '"' +
    ' -ConfigDir "' + ExpandConstant('{commonappdata}\HRIS\config') + '"' +
    ' -LogsDir "' + ExpandConstant('{commonappdata}\HRIS\Logs') + '"' +
    ' -Repair';
  try
    WizardForm.StatusLabel.Caption := 'Verifying the installation...';
  except
  end;
  if not Exec('powershell.exe', Params, '', SW_HIDE, ewWaitUntilTerminated, ResultCode) then
    Result := -1
  else
    Result := ResultCode;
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

procedure CurStepChanged(CurStep: TSetupStep);
var
  CheckCode: Integer;
  ReportPath, Problems: String;
begin
  if CurStep <> ssPostInstall then Exit;

  CheckCode := RunInstallCheck();
  if CheckCode = 0 then
  begin
    Log('Installation check passed.');
    Exit;
  end;

  ReportPath := ExpandConstant('{commonappdata}\HRIS\Logs\install-check.txt');
  Problems := FailedCheckLines(ReportPath);
  if Problems = '' then
    Problems := 'The check did not finish; open ' + ReportPath + ' for details.';
  Log('Installation check failed: ' + Problems);

  if not WizardSilent then
    MsgBox('Setup finished, but the installation check found a problem:' + #13#10#13#10 +
      Problems + #13#10 +
      'The backend will not be available until this is fixed.' + #13#10#13#10 +
      'Full report: ' + ReportPath + #13#10 +
      'Run Start Menu > DOTr HRIS > Check installation to retry and repair.',
      mbError, MB_OK);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  NeedsRestart := False;
  Result := '';
  if InstalledVersionIsNewer() then
  begin
    Result := 'A newer version of {#AppName} is already installed. This setup (' + '{#AppVersion}' +
      ') is older, and its database may already use the newer schema, so it will not run over it. ' +
      'Use the newer setup file, or uninstall first if you really need this version.';
    Exit;
  end;
  if FileExists(ExpandConstant('{app}\{#AppExeName}')) or ServiceRegistered() then
  begin
    if not StopPreviousInstall() then
      Result := 'The previous DOTr HRIS backend service could not be stopped. ' +
        'Restart Windows (or stop the HRIS-Backend service in Services) and run this setup again.';
  end;
end;