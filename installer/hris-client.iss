#define AppName "DOTr HRIS Client"
#define AppVersion "1.3.16"
#define AppPublisher "Department of Transportation"
#define AppExeName "DOTr HRIS Client.exe"

; Note: electron-builder.client.json sets productName to "DOTr HRIS Client",
; so the built exe is "DOTr HRIS Client.exe". Adjust AppExeName if you change productName.

[Setup]
AppId={{C9E4B3A2-5D6F-7A8B-9C0D-1E2F3A4B5C6D}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher={#AppPublisher}
DefaultDirName={commonpf}\DOTr HRIS Client
DefaultGroupName={#AppName}
OutputDir=output
OutputBaseFilename=DOTr-HRIS-Client-Setup-{#AppVersion}
Compression=lzma2
SolidCompression=yes
PrivilegesRequired=admin
MinVersion=10.0.17763
ArchitecturesInstallIn64BitMode=x64
SetupIconFile=..\\desktop\\assets\\app-icon.ico
CloseApplications=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Files]
Source: "..\\release-client\\win-unpacked\\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Dirs]
Name: "{commonappdata}\\HRIS Client\\config"

[Icons]
Name: "{group}\\{#AppName}"; Filename: "{app}\\{#AppExeName}"
Name: "{commondesktop}\\{#AppName}"; Filename: "{app}\\{#AppExeName}"

[Run]
Filename: "{app}\\{#AppExeName}"; Description: "Launch {#AppName}"; Flags: nowait postinstall skipifsilent