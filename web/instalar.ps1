# Instala LinkAIs para tu usuario, sin permisos de administrador:
#   irm https://mateogsilvaa.github.io/linkAIs/instalar.ps1 | iex
& {
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue'
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  $base = if ($env:LINKAIS_URL) { $env:LINKAIS_URL } else { 'https://mateogsilvaa.github.io/linkAIs' }
  $dir = Join-Path ([IO.Path]::GetTempPath()) "linkais-$PID"
  New-Item -ItemType Directory -Force $dir | Out-Null
  try {
    $setup = Join-Path $dir 'LinkAIs-instalar.exe'
    Write-Host 'Descargando LinkAIs...'
    Invoke-WebRequest "$base/descargas/LinkAIs-instalar.exe" -OutFile $setup -UseBasicParsing
    Invoke-WebRequest "$base/descargas/LinkAIs-instalar.exe.sha256" -OutFile "$setup.sha256" -UseBasicParsing
    $want = ((Get-Content "$setup.sha256" -Raw) -split '\s+')[0]
    if ((Get-FileHash $setup -Algorithm SHA256).Hash -ne $want) { throw 'La descarga no coincide con su firma SHA-256. No se instala nada.' }
    Write-Host 'Instalando...'
    $extra = if ($env:LINKAIS_ARGS) { $env:LINKAIS_ARGS -split ' ' } else { @('/SILENT') }
    $p = Start-Process $setup -ArgumentList $extra -Wait -PassThru
    if ($p.ExitCode) { throw "El instalador ha terminado con el codigo $($p.ExitCode)." }
    Write-Host 'Listo. Abre LinkAIs desde el menu Inicio, o escribe linkais en una terminal nueva.'
  } finally { Remove-Item -Recurse -Force $dir -ErrorAction SilentlyContinue }
}
