; Inno Setup Script for WhatsApp Business Cloud API Standalone Station
; Builds a complete standalone Windows installer (.exe) with embedded Node.js runtime and SQLite.

#define MyAppName "WhatsApp Business SMS & ERP Station"
#define MyAppVersion "1.0.0"
#define MyAppPublisher "Logic First Technologies"
#define MyAppURL "https://whatsapp-bulk-sms-project-rt6m.vercel.app"
#define MyAppExeName "WhatsAppBusiness.bat"

[Setup]
AppId={{D4E76A32-9F31-4B18-A785-392F86D58E91}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppURL}
AppUpdatesURL={#MyAppURL}
DefaultDirName={autopf}\WhatsAppBusinessStation
DisableDirPage=no
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
OutputDir=..\dist_installer
OutputBaseFilename=WhatsAppBusiness_Setup
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=admin

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"
Name: "startupicon"; Description: "Start automatically with Windows (Recommended for 24/7 ERP background connectivity)"; GroupDescription: "System Integration"; Flags: unchecked

[Dirs]
Name: "{app}\data"; Permissions: users-full
Name: "{app}\backend"; Permissions: users-full

[Files]
; Main Launcher
Source: "..\\WhatsAppBusiness.bat"; DestDir: "{app}"; Flags: ignoreversion

; Embedded Portable Node.js Runtime (Zero-Install Requirement for Client)
Source: "..\\runtime\\node.exe"; DestDir: "{app}\\runtime"; Flags: ignoreversion

; Backend Compiled Application & Config
Source: "..\\backend\\package.json"; DestDir: "{app}\\backend"; Flags: ignoreversion
Source: "..\\backend\\app-config.json"; DestDir: "{app}\\backend"; Flags: ignoreversion onlyifdoesntexist
Source: "..\\backend\\dist\\*"; DestDir: "{app}\\backend\\dist"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\\backend\\node_modules\\*"; DestDir: "{app}\\backend\\node_modules"; Flags: ignoreversion recursesubdirs createallsubdirs

; Bundled Single-Port React Frontend
Source: "..\\frontend\\dist\\*"; DestDir: "{app}\\frontend\\dist"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"
Name: "{group}\Uninstall {#MyAppName}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Tasks: desktopicon
Name: "{commonstartup}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Tasks: startupicon

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#StringChange(MyAppName, '&', '&&')}}"; Flags: shellexec postinstall nowait skipifsilent
