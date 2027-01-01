; Instalador de Windows. Lo compila app/zip.mjs (npm run app:zip) sobre los mismos archivos que el ZIP.
#ifndef Source
  #error Falta /DSource=carpeta: se compila con npm run app:zip
#endif

[Setup]
AppId={{7B1E3C4A-5D2F-4B7C-9A31-4C9F0E6D2A58}
AppName=LinkAIs
AppVersion={#Version}
VersionInfoVersion={#Version}
AppPublisher=LinkAIs
AppPublisherURL=https://github.com/mateogsilvaa/linkAIs
; Solo para ti: no pide permisos de administrador.
PrivilegesRequired=lowest
DefaultDirName={localappdata}\Programs\LinkAIs
DisableProgramGroupPage=yes
DisableDirPage=auto
OutputDir={#Out}
OutputBaseFilename=LinkAIs-instalar
SetupIconFile={#Icon}
UninstallDisplayIcon={app}\LinkAIs.exe
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
ChangesEnvironment=yes
CloseApplications=force

[Languages]
Name: "es"; MessagesFile: "compiler:Languages\Spanish.isl"
Name: "en"; MessagesFile: "compiler:Default.isl"

[CustomMessages]
es.Terminal=Poder escribir «linkais» en cualquier terminal
en.Terminal=Make "linkais" available in any terminal

[Tasks]
Name: "escritorio"; Description: "{cm:CreateDesktopIcon}"
Name: "terminal"; Description: "{cm:Terminal}"

[InstallDelete]
; Al actualizar, que no quede código viejo.
Type: filesandordirs; Name: "{app}\src"
Type: filesandordirs; Name: "{app}\public"
; Lo que pone el comando de la web, si se instalo antes con el.
Type: files; Name: "{app}\quitar.ps1"
Type: files; Name: "{app}\linkais.ico"

[UninstallDelete]
; El comando de la web tambien actualiza estas dos carpetas.
Type: filesandordirs; Name: "{app}\src"
Type: filesandordirs; Name: "{app}\public"

[Files]
Source: "{#Source}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{userprograms}\LinkAIs"; Filename: "{app}\LinkAIs.exe"
Name: "{userdesktop}\LinkAIs"; Filename: "{app}\LinkAIs.exe"; Tasks: escritorio

[Run]
Filename: "{app}\LinkAIs.exe"; Description: "{cm:LaunchProgram,LinkAIs}"; Flags: nowait postinstall skipifsilent

[Registry]
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Uninstall\LinkAIs"; ValueType: none; Flags: dontcreatekey deletekey
; Lo que LinkAIs apunta al usarlo: fuera también al desinstalar.
Root: HKCU; Subkey: "Software\Classes\linkais"; Flags: dontcreatekey uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\AppUserModelId\LinkAIs"; Flags: dontcreatekey uninsdeletekey
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueName: "LinkAIs"; ValueType: none; Flags: dontcreatekey uninsdeletevalue

[UninstallRun]
; El motor puede seguir abierto: sin cerrarlo, se quedarían archivos.
Filename: "powershell.exe"; Parameters: "-NoProfile -Command ""Get-Process | Where-Object {{ $_.Path -like '{app}\*' } | Stop-Process -Force"""; Flags: runhidden; RunOnceId: "cerrar"

[Code]
function UserPath: string;
begin
  if not RegQueryStringValue(HKCU, 'Environment', 'Path', Result) then Result := '';
end;

procedure SetPath(Add: Boolean);
var P, Dir: string; I: Integer;
begin
  Dir := ExpandConstant('{app}\bin');
  P := ';' + UserPath + ';';
  I := Pos(';' + Lowercase(Dir) + ';', Lowercase(P));
  if I > 0 then Delete(P, I, Length(Dir) + 1);
  if Add then P := P + Dir + ';';
  while (Length(P) > 0) and (P[1] = ';') do Delete(P, 1, 1);
  while (Length(P) > 0) and (P[Length(P)] = ';') do Delete(P, Length(P), 1);
  RegWriteExpandStringValue(HKCU, 'Environment', 'Path', P);
end;

procedure CurStepChanged(Step: TSetupStep);
begin
  if (Step = ssPostInstall) and WizardIsTaskSelected('terminal') then SetPath(True);
end;

procedure CurUninstallStepChanged(Step: TUninstallStep);
begin
  if Step = usUninstall then SetPath(False);
end;
