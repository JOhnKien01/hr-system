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
DefaultDirName={pf}\DOTr HRIS
DefaultGroupName={#AppName}
OutputDir=output
OutputBaseFilename=DOTr-HRIS-Setup-{#AppVersion}
Compression=lzma2
SolidCompression=yes
PrivilegesRequired=admin
ArchitecturesInstallIn64BitMode=x64
SetupIconFile=..\desktop\assets\app-icon.ico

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

[Run]
Filename: "powershell.exe"; Parameters: "-ExecutionPolicy Bypass -File ""{app}\scripts\uninstall-service.ps1"" -NssmPath ""{app}\tools\nssm.exe"""; StatusMsg: "Removing previous backend service..."; Flags: runhidden waituntilterminated; Check: ServiceExists
Filename: "powershell.exe"; Parameters: "-ExecutionPolicy Bypass -File ""{app}\scripts\setup-database.ps1"" -MsiPath ""{app}\mysql\mysql-8.4.13.1-winx64.msi"" -DataDir ""{commonappdata}\HRIS\MySQL\Data"" -ConfigDir ""{commonappdata}\HRIS\config"""; StatusMsg: "Preparing the database (MySQL is installed only if this machine has none)..."; Flags: runhidden waituntilterminated
Filename: "powershell.exe"; Parameters: "-ExecutionPolicy Bypass -File ""{app}\scripts\init-config.ps1"" -AppDir ""{app}"" -ConfigDir ""{commonappdata}\HRIS\config"" -LogsDir ""{commonappdata}\HRIS\Logs"" -BackupsDir ""{commonappdata}\HRIS\Backups"" -TemplatePath ""{app}\config\.env.template"""; StatusMsg: "Generating configuration..."; Flags: runhidden waituntilterminated
Filename: "powershell.exe"; Parameters: "-ExecutionPolicy Bypass -File ""{app}\scripts\install-service.ps1"" -AppDir ""{app}"" -NssmPath ""{app}\tools\nssm.exe"" -EnvFile ""{commonappdata}\HRIS\config\.env"" -LogsDir ""{commonappdata}\HRIS\Logs"""; StatusMsg: "Starting the backend service..."; Flags: runhidden waituntilterminated

[UninstallRun]
Filename: "powershell.exe"; Parameters: "-ExecutionPolicy Bypass -File ""{app}\scripts\uninstall-service.ps1"" -NssmPath ""{app}\tools\nssm.exe"""; Flags: runhidden waituntilterminated

[Icons]
Name: "{group}\{#AppName}"; Filename: "{app}\{#AppExeName}"
Name: "{commondesktop}\{#AppName}"; Filename: "{app}\{#AppExeName}"

[Code]
function ServiceExists(): Boolean;
begin
  Result := FileExists(ExpandConstant('{app}\tools\nssm.exe'));
end;