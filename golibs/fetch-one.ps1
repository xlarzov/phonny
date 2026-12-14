# Fetch-One: качает один модуль (zip + .mod) в кэш Go из codeload.github.com
param(
    [string]$Module,
    [string]$Version,
    [string]$CacheRoot = "$env:USERPROFILE\go\pkg\mod",
    [string]$Proxy = "http://kwts.corp.tander.ru:3128",
    [string]$SubDir = ""
)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$mod = $Module
$ver = $Version
$tag = $ver -replace '\+incompatible$', ''
$repo = $mod
if ($repo.StartsWith("github.com/")) { $repo = $repo.Substring("github.com/".Length) }
if ($repo -match '/v\d+$') { $repo = $repo -replace '/v\d+$', '' }

$dlDir = Join-Path $CacheRoot ("cache/download/" + $mod + "/@v")
New-Item -ItemType Directory -Path $dlDir -Force | Out-Null
$zipPath = Join-Path $dlDir ("$ver.zip")
$modPath = Join-Path $dlDir ("$ver.mod")
$infoPath = Join-Path $dlDir ("$ver.info")
if ((Test-Path $zipPath) -and (Test-Path $modPath)) { Write-Host "SKIP $mod@$ver"; exit 0 }

$url = "https://codeload.github.com/$repo/tar.gz/refs/tags/$tag"
$tmp = Join-Path $env:TEMP ("gomod_" + (($mod + $ver) -replace '[/.@]', '_') + ".tgz")
Invoke-WebRequest -Uri $url -OutFile $tmp -TimeoutSec 180 -UseBasicParsing -Proxy $Proxy -ProxyUseDefaultCredentials

$work = Join-Path $env:TEMP ("gomodw_" + (($mod + $ver) -replace '[/.@]', '_'))
if (Test-Path $work) { Remove-Item $work -Recurse -Force }
New-Item -ItemType Directory -Path $work | Out-Null
tar -xzf $tmp -C $work
$inner = (Get-ChildItem $work | Select-Object -First 1).FullName
$inner = (Get-Item $inner).FullName
$src = if ($SubDir -ne "") { Join-Path $inner $SubDir } else { $inner }
if (-not (Test-Path "$src\go.mod")) { throw "go.mod не найден в $src" }

$prefix = "$mod@$ver/"
$zipTmp = Join-Path $dlDir "tmp_$ver.zip"
if (Test-Path $zipTmp) { Remove-Item $zipTmp -Force }
$fs = [IO.File]::Create($zipTmp)
$archive = New-Object IO.Compression.ZipArchive($fs, [IO.Compression.ZipArchiveMode]::Create)
try {
    $nested = Get-ChildItem $src -Recurse -Filter go.mod | ForEach-Object {
        $r = $_.DirectoryName.Substring($src.Length).TrimStart('\').Replace('\', '/')
        if ($r -ne "go.mod" -and $r -ne "") { $r -replace '/go\.mod$', '' }
    }
    foreach ($f in (Get-ChildItem $src -Recurse -File)) {
        $rel = $f.FullName.Substring($src.Length).TrimStart('\').Replace('\', '/')
        if ($rel -eq "go.mod") { continue }
        $skip = $false
        foreach ($n in $nested) { if ($n -and $rel.StartsWith("$n/")) { $skip = $true; break } }
        if ($skip) { continue }
        $entry = $archive.CreateEntry($prefix + $rel)
        $es = $entry.Open(); $b = [IO.File]::ReadAllBytes($f.FullName); $es.Write($b, 0, $b.Length); $es.Close()
    }
    $entry = $archive.CreateEntry($prefix + "go.mod")
    $es = $entry.Open(); $b = [IO.File]::ReadAllBytes("$src\go.mod"); $es.Write($b, 0, $b.Length); $es.Close()
    Copy-Item "$src\go.mod" $modPath -Force
    [IO.File]::WriteAllText($infoPath, '{"Version":"' + $ver + '","Time":"2024-01-01T00:00:00Z"}')
} finally { $archive.Dispose(); $fs.Dispose() }
Move-Item $zipTmp $zipPath -Force
Write-Host "OK $mod@$ver"
