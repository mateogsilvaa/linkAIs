param([string]$Exe, [string]$Png, [string]$Version)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class Res {
  [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)] public static extern IntPtr BeginUpdateResource(string f, bool del);
  [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool UpdateResource(IntPtr h, IntPtr type, IntPtr name, ushort lang, byte[] data, int size);
  [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool EndUpdateResource(IntPtr h, bool discard);
}
'@
Add-Type -AssemblyName System.Drawing
$src = [Drawing.Image]::FromFile($Png)
$sizes = 16, 20, 24, 32, 48, 64, 256
$h = [Res]::BeginUpdateResource($Exe, $false)
if ($h -eq [IntPtr]::Zero) { throw 'No se puede abrir el programa para ponerle el icono' }
$group = New-Object IO.MemoryStream
$w = New-Object IO.BinaryWriter $group
$w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]$sizes.Count)
$id = 1
foreach ($s in $sizes) {
  $bmp = New-Object Drawing.Bitmap $s, $s
  $g = [Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = 'HighQualityBicubic'; $g.PixelOffsetMode = 'HighQuality'
  $g.DrawImage($src, 0, 0, $s, $s); $g.Dispose()
  $m = New-Object IO.MemoryStream
  $bmp.Save($m, [Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose()
  $data = $m.ToArray()
  if (-not [Res]::UpdateResource($h, [IntPtr]3, [IntPtr]$id, 0, $data, $data.Length)) { throw 'Icono no escrito' }
  $b = [byte]($s % 256)
  $w.Write($b); $w.Write($b); $w.Write([byte]0); $w.Write([byte]0); $w.Write([uint16]1); $w.Write([uint16]32); $w.Write([uint32]$data.Length); $w.Write([uint16]$id)
  $id++
}
$src.Dispose()
$d = $group.ToArray()
if (-not [Res]::UpdateResource($h, [IntPtr]14, [IntPtr]1, 0, $d, $d.Length)) { throw 'Icono no escrito' }
# Ficha del programa: lo que Windows enseña en Propiedades > Detalles.
function New-Block([string]$Key, [byte[]]$Value, [int]$Count, [int]$Type, [byte[][]]$Children) {
  $m = New-Object IO.MemoryStream; $b = New-Object IO.BinaryWriter $m
  $b.Write([uint16]0); $b.Write([uint16]$Count); $b.Write([uint16]$Type)
  $b.Write([Text.Encoding]::Unicode.GetBytes($Key + [char]0))
  while ($m.Length % 4) { $b.Write([byte]0) }
  if ($Value) { $b.Write($Value) }
  foreach ($c in $Children) { while ($m.Length % 4) { $b.Write([byte]0) }; $b.Write($c) }
  $r = $m.ToArray(); [BitConverter]::GetBytes([uint16]$r.Length).CopyTo($r, 0)
  return ,$r
}
$n = [int[]]($Version.Split('.')) + 0
$hi = [uint32]($n[0] * 65536 + $n[1]); $lo = [uint32]($n[2] * 65536)
$fixed = New-Object IO.MemoryStream; $fw = New-Object IO.BinaryWriter $fixed
foreach ($v in 4277077181, 65536, $hi, $lo, $hi, $lo, 63, 0, 262148, 1, 0, 0, 0) { $fw.Write([uint32]$v) }
$texts = [ordered]@{ CompanyName = 'mateogsilvaa'; FileDescription = 'LinkAIs'; FileVersion = $Version; InternalName = 'LinkAIs'
  LegalCopyright = 'MIT License'; OriginalFilename = 'LinkAIs.exe'; ProductName = 'LinkAIs'; ProductVersion = $Version }
$strings = [byte[][]]@($texts.GetEnumerator() | ForEach-Object { ,(New-Block $_.Key ([Text.Encoding]::Unicode.GetBytes($_.Value + [char]0)) ($_.Value.Length + 1) 1 $null) })
$table = New-Block '040904B0' $null 0 1 $strings
$info = New-Block 'StringFileInfo' $null 0 1 (,$table)
$var = New-Block 'VarFileInfo' $null 0 1 (,(New-Block 'Translation' ([byte[]](9, 4, 176, 4)) 4 0 $null))
$ver = New-Block 'VS_VERSION_INFO' $fixed.ToArray() 52 0 ([byte[][]]($info, $var))
if (-not [Res]::UpdateResource($h, [IntPtr]16, [IntPtr]1, 0, $ver, $ver.Length)) { throw 'Ficha no escrita' }
if (-not [Res]::EndUpdateResource($h, $false)) { throw 'Icono no guardado' }
