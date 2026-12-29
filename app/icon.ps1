param([string]$Exe, [string]$Png)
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
if (-not [Res]::EndUpdateResource($h, $false)) { throw 'Icono no guardado' }
