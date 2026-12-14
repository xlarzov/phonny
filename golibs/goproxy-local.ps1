# Локальный GOPROXY: отдаёт модули Go, качая тарболлы с codeload.github.com
param(
    [int]$Port = 8321,
    [string]$Proxy = "http://kwts.corp.tander.ru:3128",
    [string]$CacheRoot = "$env:USERPROFILE\go\pkg\mod"
)
$ErrorActionPreference = "Continue"
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://127.0.0.1:$Port/")
$listener.Start()
Write-Host "GOPROXY on http://127.0.0.1:$Port/"

function Unescape-Module([string]$s) {
    # !a! -> A (заглавные экранируются в протоколе прокси)
    return [regex]::Replace($s, "!(\w)", { param($m) $m.Groups[1].Value.ToUpper() })
}

function Get-ModuleVersionFiles([string]$mod, [string]$ver) {
    $dlDir = Join-Path $CacheRoot ("cache/download/" + $mod + "/@v")
    $zipPath = Join-Path $dlDir "$ver.zip"
    if (Test-Path $zipPath) { return $true }
    New-Item -ItemType Directory -Path $dlDir -Force | Out-Null

    $tag = $ver -replace '\+incompatible$', ''
    $repo = $mod
    if ($repo.StartsWith("github.com/")) { $repo = $repo.Substring("github.com/".Length) }
    if ($repo -match '/v\d+$') { $repo = $repo -replace '/v\d+$', '' }
    $sub = ""
    if ($mod -eq "github.com/wailsapp/wails/v2") { $sub = "v2" }

    $url = "https://codeload.github.com/$repo/tar.gz/refs/tags/$tag"
    $tmp = Join-Path $env:TEMP ("gpx_" + (($mod + $ver) -replace '[/.@]', '_') + ".tgz")
    try {
        Invoke-WebRequest -Uri $url -OutFile $tmp -TimeoutSec 240 -UseBasicParsing -Proxy $Proxy -ProxyUseDefaultCredentials
    } catch {
        Write-Host "DL FAIL $mod@$tag : $($_.Exception.Message)"
        return $false
    }
    $work = Join-Path $env:TEMP ("gpxw_" + (($mod + $ver) -replace '[/.@]', '_'))
    if (Test-Path $work) { Remove-Item $work -Recurse -Force }
    New-Item -ItemType Directory -Path $work | Out-Null
    tar -xzf $tmp -C $work
    $inner = (Get-Item (Get-ChildItem $work | Select-Object -First 1).FullName).FullName
    $src = if ($sub -ne "") { Join-Path $inner $sub } else { $inner }
    if (-not (Test-Path "$src\go.mod")) { Write-Host "NO GO.MOD $mod ($src)"; return $false }

    $prefix = "$mod@$ver/"
    $zipTmp = Join-Path $dlDir "tmp.zip"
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
        Copy-Item "$src\go.mod" (Join-Path $dlDir "$ver.mod") -Force
        [IO.File]::WriteAllText((Join-Path $dlDir "$ver.info"), '{"Version":"' + $ver + '","Time":"2024-01-01T00:00:00Z"}')
    } finally { $archive.Dispose(); $fs.Dispose() }
    Move-Item $zipTmp $zipPath -Force
    Write-Host "OK $mod@$ver"
    return $true
}

function Send-Bytes($ctx, [byte[]]$bytes, [int]$code) {
    $ctx.Response.StatusCode = $code
    $ctx.Response.ContentType = "application/octet-stream"
    $ctx.Response.ContentLength64 = $bytes.Length
    $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
    $ctx.Response.OutputStream.Close()
}

while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    $path = $ctx.Request.Url.AbsolutePath.TrimStart('/')
    try {
        if ($path -eq "" -or $path -eq "@latest") {
            Send-Bytes $ctx ([Text.Encoding]::UTF8.GetBytes('{"Version":"v0.0.0","Time":"2024-01-01T00:00:00Z"}')) 200
            continue
        }
        if ($path -match '^(.+)/@v/list$') {
            $mod = Unescape-Module $Matches[1]
            $dir = Join-Path $CacheRoot ("cache/download/" + $mod + "/@v")
            $vers = @()
            if (Test-Path $dir) { $vers = Get-ChildItem $dir -Filter "*.info" | ForEach-Object { $_.BaseName } }
            Send-Bytes $ctx ([Text.Encoding]::UTF8.GetBytes(($vers -join "`n"))) 200
            continue
        }
        if ($path -match '^(.+)/@v/([^/]+)\.(info|mod|zip)$') {
            $mod = Unescape-Module $Matches[1]
            $ver = $Matches[2]
            $ext = $Matches[3]
            if ($ext -eq "zip") {
                $zipPath = Join-Path $CacheRoot ("cache/download/" + $mod + "/@v/$ver.zip")
                if (-not (Test-Path $zipPath)) {
                    $okr = Get-ModuleVersionFiles $mod $ver
                    if (-not $okr) { $ctx.Response.StatusCode = 404; $ctx.Response.OutputStream.Close(); continue }
                }
                Send-Bytes $ctx ([IO.File]::ReadAllBytes($zipPath)) 200
                continue
            }
            $p2 = Join-Path $CacheRoot ("cache/download/" + $mod + "/@v/$ver.$ext")
            if (-not (Test-Path $p2)) {
                $okr = Get-ModuleVersionFiles $mod $ver
                if (-not $okr) { $ctx.Response.StatusCode = 404; $ctx.Response.OutputStream.Close(); continue }
            }
            Send-Bytes $ctx ([IO.File]::ReadAllBytes($p2)) 200
            continue
        }
        $ctx.Response.StatusCode = 404
        $ctx.Response.OutputStream.Close()
    } catch {
        Write-Host "ERR $path : $($_.Exception.Message)"
        try { $ctx.Response.StatusCode = 500; $ctx.Response.OutputStream.Close() } catch {}
    }
}
