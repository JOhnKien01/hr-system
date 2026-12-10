#if !FileExists("tools\nssm.exe")
  #error "installer/tools/nssm.exe is missing. Copy it from another checkout (see docs/DEPLOYMENT_GUIDE.md section 3.0) before compiling."
#endif

#define AppName "DOTr HRIS"
#define AppVersion "1.1.2"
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
Source: "config\.env.template"; DestDir: "{app}\config"; Flags: ignoreversion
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

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  NeedsRestart := False;
  Result := '';
  if FileExists(ExpandConstant('{app}\{#AppExeName}')) or ServiceRegistered() then
  begin
    if not StopPreviousInstall() then
      Result := 'The previous DOTr HRIS backend service could not be stopped. ' +
        'Restart Windows (or stop the HRIS-Backend service in Services) and run this setup again.';
  end;
end;