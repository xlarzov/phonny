# Генератор логотипа Phonny: 9-sided cookie (M3) + телефон, PNG + ICO
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$accent = [System.Drawing.Color]::FromArgb(0xFF, 0x4F, 0x8C, 0xFF)
$base = 512
$outDir = $PSScriptRoot

function New-LogoBitmap([int]$size) {
  $bmp = New-Object System.Drawing.Bitmap($size, $size)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $k = $size / 512.0
  $cx = $size / 2.0; $cy = $size / 2.0

  # 9-стороннее «печенье»: заливка + широкая обводка с Round join = скруглённые углы
  $pts = @()
  $R = 225.0 * $k
  for ($i = 0; $i -lt 9; $i++) {
    $a = [Math]::PI / 9 + $i * 2 * [Math]::PI / 9
    $pts += (New-Object System.Drawing.PointF([float]($cx + $R * [Math]::Cos($a)), [float]($cy + $R * [Math]::Sin($a))))
  }
  $penW = 225.0 * 0.26 * $k
  $pen = New-Object System.Drawing.Pen($accent, [float]$penW)
  $pen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
  $brush = New-Object System.Drawing.SolidBrush($accent)
  $g.FillPolygon($brush, [System.Drawing.PointF[]]$pts)
  $g.DrawPolygon($pen, [System.Drawing.PointF[]]$pts)

  # Корпус телефона (белый скруглённый прямоугольник)
  $bw = 118 * $k; $bh = 196 * $k
  $bx = $cx - $bw / 2; $by = $cy - $bh / 2 - 6 * $k
  $body = New-RoundRect $bx $by $bw $bh (30 * $k)
  $white = [System.Drawing.Brushes]::White
  $g.FillPath($white, $body)

  # Экран (акцентная вставка)
  $m = 16 * $k
  $scr = New-RoundRect ($bx + $m) ($by + $m) ($bw - 2 * $m) ($bh - 2 * $m - 26 * $k) (18 * $k)
  $g.FillPath($brush, $scr)

  # Полоса-кнопка внизу
  $bar = New-RoundRect ($cx - 16 * $k) ($by + $bh - 20 * $k) (32 * $k) (7 * $k) (3.5 * $k)
  $g.FillPath($white, $bar)

  $g.Dispose()
  return $bmp
}

function New-RoundRect([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = 2 * $r
  $p.AddArc($x, $y, $d, $d, 180, 90)
  $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $p.CloseFigure()
  return $p
}

function Get-PngBytes([System.Drawing.Bitmap]$bmp) {
  $ms = New-Object System.IO.MemoryStream
  $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  return [byte[]]$ms.ToArray()
}

# PNG 512 — исходник
$big = New-LogoBitmap 512
$big.Save((Join-Path $outDir 'logo-512.png'), [System.Drawing.Imaging.ImageFormat]::Png)

# ICO (PNG-фреймы 256/48/32/16)
$sizes = @(256, 48, 32, 16)
$frames = @{}
foreach ($s in $sizes) {
  $b = New-LogoBitmap $s
  $frames[$s] = Get-PngBytes $b
  $b.Dispose()
}
$ms = New-Object System.IO.MemoryStream
$bw = New-Object System.IO.BinaryWriter($ms)
$bw.Write([uint16]0); $bw.Write([uint16]1); $bw.Write([uint16]$sizes.Count)
$offset = 6 + 16 * $sizes.Count
foreach ($s in $sizes) {
  $byte = if ($s -eq 256) { 0 } else { $s }
  $bw.Write([byte]$byte); $bw.Write([byte]$byte); $bw.Write([byte]0); $bw.Write([byte]0)
  $bw.Write([uint16]1); $bw.Write([uint16]32)
  $bw.Write([uint32]$frames[$s].Length); $bw.Write([uint32]$offset)
  $offset += $frames[$s].Length
}
foreach ($s in $sizes) { $bw.Write([byte[]]$frames[$s]) }
$bw.Flush()
Write-Host ("frames: " + (($sizes | ForEach-Object { "$_=$($frames[$_].Length)" }) -join ' '))
[IO.File]::WriteAllBytes((Join-Path $outDir 'phonny.ico'), $ms.ToArray())
$big.Dispose()
Write-Host "ok: logo-512.png, phonny.ico"
