# Instala LinkAIs para tu usuario, sin permisos de administrador:
#   irm https://mateogsilvaa.github.io/linkAIs/instalar.ps1 | iex
# Trae el codigo de LinkAIs y Node, de nodejs.org y firmado por su fundacion. No usa ningun programa sin firmar.
# Se quita desde Configuracion > Aplicaciones. Tus proyectos y tu historial se quedan.
& {
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue'
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  $base = if ($env:LINKAIS_URL) { $env:LINKAIS_URL } else { 'https://mateogsilvaa.github.io/linkAIs' }
  $dir = if ($env:LINKAIS_DIR) { $env:LINKAIS_DIR } else { Join-Path $env:LOCALAPPDATA 'Programs\LinkAIs' }
  $tar = Join-Path $env:SystemRoot 'System32\tar.exe'
  if (-not (Test-Path $tar)) { throw 'Hace falta Windows 10 (version 1803) o posterior.' }
  $tmp = Join-Path ([IO.Path]::GetTempPath()) "linkais-$PID"
  New-Item -ItemType Directory -Force $tmp, "$tmp\app" | Out-Null

  function Get-Checked($url, $file, $want) {
    Invoke-WebRequest $url -OutFile $file -UseBasicParsing
    if ((Get-FileHash $file -Algorithm SHA256).Hash -ne $want) { throw 'La descarga no coincide con su firma SHA-256. No se instala nada.' }
  }
  function Get-Lines($url, $file) { Invoke-WebRequest $url -OutFile $file -UseBasicParsing; Get-Content $file }

  try {
    Write-Host 'Descargando LinkAIs...'
    $want = (@(Get-Lines "$base/descargas/LinkAIs-unix.tar.gz.sha256" "$tmp\app.sha256")[0] -split '\s+')[0]
    Get-Checked "$base/descargas/LinkAIs-unix.tar.gz" "$tmp\app.tar.gz" $want
    & $tar -xzf "$tmp\app.tar.gz" -C "$tmp\app"
    if ($LASTEXITCODE) { throw 'No he podido abrir la descarga.' }

    $node = Join-Path $dir 'runtime\node.exe'
    $major = if (Test-Path $node) { & $node -p 'process.versions.node.split(String.fromCharCode(46))[0]' } else { 0 }
    if ([int]$major -lt 24) {
      Write-Host 'Descargando Node desde nodejs.org...'
      $arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64' -or $env:PROCESSOR_ARCHITEW6432 -eq 'ARM64') { 'arm64' } else { 'x64' }
      $dist = 'https://nodejs.org/dist/latest-v26.x'
      $row = Get-Lines "$dist/SHASUMS256.txt" "$tmp\sums" | Where-Object { $_ -match "^(\w{64})\s+(node-v[\d.]+-win-$arch)\.zip$" } | Select-Object -First 1
      if (-not $row) { throw "No encuentro Node para Windows $arch." }
      $sum, $zip = $row -split '\s+'
      Get-Checked "$dist/$zip" "$tmp\node.zip" $sum
      & $tar -xf "$tmp\node.zip" -C $tmp
      if ($LASTEXITCODE) { throw 'No he podido abrir la descarga de Node.' }
      $from = Join-Path $tmp ($zip -replace '\.zip$', '')
      if ((Get-AuthenticodeSignature "$from\node.exe").Status -ne 'Valid') { throw 'La firma de Node no es valida. No se instala nada.' }
      New-Item -ItemType Directory -Force "$dir\runtime" | Out-Null
      Copy-Item "$from\node.exe" $node -Force
      Copy-Item "$from\LICENSE" "$dir\runtime\LICENSE-node.txt" -Force
    }

    # Si LinkAIs esta abierto, el motor ve el codigo nuevo y se reinicia solo cuando no este trabajando.
    Write-Host 'Instalando...'
    New-Item -ItemType Directory -Force "$dir\bin" | Out-Null
    foreach ($d in 'src', 'public') {
      if (Test-Path "$dir\$d") { Remove-Item -Recurse -Force "$dir\$d" }
      Copy-Item -Recurse "$tmp\app\$d" "$dir\$d"
    }
    Copy-Item "$tmp\app\package.json", "$tmp\app\LICENSE" $dir -Force
    Set-Content "$dir\bin\linkais.cmd" '@"%~dp0..\runtime\node.exe" "%~dp0..\src\cli.js" %*' -Encoding Ascii

    # Con el instalador de siempre ya hay ventana, accesos y desinstalador: basta con el codigo nuevo.
    if (Test-Path "$dir\unins000.exe") { Write-Host 'Listo. LinkAIs esta actualizado.'; return }
    if ($env:LINKAIS_SUELTO) { Write-Host "Listo, solo la carpeta: $dir"; return }

    # El icono, el mismo PNG metido en un .ico.
    $png = [IO.File]::ReadAllBytes("$dir\public\icon-192.png")
    $ico = [byte[]](0, 0, 1, 0, 1, 0, 192, 192, 0, 0, 1, 0, 32, 0) + [BitConverter]::GetBytes([int]$png.Length) + [BitConverter]::GetBytes([int]22) + $png
    [IO.File]::WriteAllBytes("$dir\linkais.ico", [byte[]]$ico)
    $shell = New-Object -ComObject WScript.Shell
    foreach ($place in 'Programs', 'Desktop') {
      $s = $shell.CreateShortcut((Join-Path ([Environment]::GetFolderPath($place)) 'LinkAIs.lnk'))
      $s.TargetPath = $node; $s.Arguments = "`"$dir\src\cli.js`" --abrir"; $s.WorkingDirectory = $dir
      $s.IconLocation = "$dir\linkais.ico"; $s.WindowStyle = 7; $s.Description = 'LinkAIs'; $s.Save()
    }

    # Poder escribir linkais. Se lee sin expandir, para no estropear lo que ya tengas.
    $key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Environment')
    $path = [string]$key.GetValue('Path', '', 'DoNotExpandEnvironmentNames')
    if (($path -split ';') -notcontains "$dir\bin") { $key.SetValue('Path', (@($path.TrimEnd(';'), "$dir\bin") -ne '' -join ';'), 'ExpandString') }
    $key.Close()
    [Environment]::SetEnvironmentVariable('LINKAIS_AVISO', $null, 'User') # avisa a Windows del cambio
    if (($env:Path -split ';') -notcontains "$dir\bin") { $env:Path += ";$dir\bin" }

    Set-Content "$dir\quitar.ps1" -Encoding Ascii @'
# Quita LinkAIs. Tus proyectos y tu historial (.aiplatform) se quedan.
$dir = $PSScriptRoot
Set-Location $env:TEMP
Get-Process | Where-Object { $_.Path -like "$dir\*" } | Stop-Process -Force
Start-Sleep 1
foreach ($place in 'Programs', 'Desktop') {
  $f = Join-Path ([Environment]::GetFolderPath($place)) 'LinkAIs.lnk'
  if ((Test-Path $f) -and (New-Object -ComObject WScript.Shell).CreateShortcut($f).TargetPath -like "$dir\*") { Remove-Item $f }
}
$key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Environment')
$path = [string]$key.GetValue('Path', '', 'DoNotExpandEnvironmentNames')
$key.SetValue('Path', ((($path -split ';') -ne "$dir\bin") -join ';'), 'ExpandString')
$key.Close()
[Environment]::SetEnvironmentVariable('LINKAIS_AVISO', $null, 'User')
foreach ($k in 'Classes\AppUserModelId\LinkAIs', 'Microsoft\Windows\CurrentVersion\Uninstall\LinkAIs') { Remove-Item -Recurse "HKCU:\Software\$k" -ErrorAction SilentlyContinue }
foreach ($f in 'src', 'public', 'bin', 'runtime', 'package.json', 'LICENSE', 'linkais.ico', 'quitar.ps1') { Remove-Item -Recurse -Force "$dir\$f" -ErrorAction SilentlyContinue }
if (-not (Get-ChildItem $dir -Force)) { Remove-Item $dir }
'@
    $un = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\LinkAIs'
    New-Item $un -Force | Out-Null
    $info = @{ DisplayName = 'LinkAIs'; DisplayVersion = (Get-Content "$dir\package.json" -Raw | ConvertFrom-Json).version; Publisher = 'LinkAIs'; DisplayIcon = "$dir\linkais.ico"
      InstallLocation = $dir; URLInfoAbout = 'https://github.com/mateogsilvaa/linkAIs'; UninstallString = "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$dir\quitar.ps1`"" }
    foreach ($n in $info.Keys) { Set-ItemProperty $un $n $info[$n] }
    foreach ($n in 'NoModify', 'NoRepair') { Set-ItemProperty $un $n 1 -Type DWord }

    Write-Host 'Listo. Abre LinkAIs desde el menu Inicio, o escribe: linkais'
  } finally { Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue }
}
