# Локальный GOMODCACHE-зеркало-сборщик: качает тарболлы codeload.github.com и укладывает
# их в канонический вид кэша Go (cache/download/<mod>/@v/<ver>.{info,mod,zip}).
param(
    [string]$GoSumPath,
    [string]$CacheRoot,
    [string]$Proxy = "http://kwts.corp.tander.ru:3128"
)

$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$lines = Get-Content $GoSumPath
$mods = @{}
foreach ($l in $lines) {
    $p = $l -split ' '
    if ($p.Count -ge 2 -and $p[1] -notlike "*/go.mod") { $mods[$p[0] + "@" + $p[1]] = $true }
}

$done = @{}
foreach ($key in ($mods.Keys | Sort-Object)) {
    $at = $key.LastIndexOf("@")
    $mod = $key.Substring(0, $at)
    $ver = $key.Substring($at + 1)
    if ($ver -like "*+incompatible*") { $tag = $ver.Replace("+incompatible", "") } else { $tag = $ver }
    if ($done.ContainsKey($mod)) { continue }
    $done[$mod] = $true

    $dlDir = Join-Path $CacheRoot ("cache/download/" + $mod.Replace('/', '/') + "/@v")
    $zipPath = Join-Path $dlDir "$ver.zip"
    if (Test-Path $zipPath) { Write-Host "skip (есть): $mod@$ver"; continue }
    New-Item -ItemType Directory -Path $dlDir -Force | Out-Null

    # прямые github-модули качаем с их тегов; не-github должны быть уже закрыты replace'ами
    if (-not $mod.StartsWith("github.com/")) { Write-Host "ПРОПУСК не-github: $mod@$ver"; continue }
    $repo = $mod.Substring("github.com/".Length)
    if ($repo -match '/v\d+$') { $repo = $repo -replace '/v\d+$', '' }
    $url = "https://codeload.github.com/$repo/tar.gz/refs/tags/$tag"
    $tmp = Join-Path $env:TEMP ("gomod_" + ($mod -replace '[/.]', '_') + ".tgz")
    try {
        Invoke-WebRequest -Uri $url -OutFile $tmp -TimeoutSec 120 -UseBasicParsing -Proxy $Proxy -ProxyUseDefaultCredentials
    } catch {
        Write-Host "FAIL $mod@$ver : $($_.Exception.Message)"
        continue
    }

    # распаковка и пересборка zip в каноническом виде
    $work = Join-Path $env:TEMP ("gomodw_" + ($mod -replace '[/.]', '_'))
    if (Test-Path $work) { Remove-Item $work -Recurse -Force }
    New-Item -ItemType Directory -Path $work | Out-Null
    tar -xzf $tmp -C $work
    $inner = Get-ChildItem $work | Select-Object -First 1
    $src = $inner.FullName

    # исключаем вложенные модули (каталоги с собственным go.mod)
    $nested = Get-ChildItem $src -Recurse -Filter go.mod | ForEach-Object {
        $rel = $_.DirectoryName.Substring($src.Length).TrimStart('\', '/')
        if ($rel -ne "") { $rel -replace '\\', '/' }
    }
    $prefix = "$mod@$ver/"
    $zipTmp = Join-Path $dlDir "tmp_$ver.zip"
    if (Test-Path $zipTmp) { Remove-Item $zipTmp -Force }
    $fs = [IO.File]::Create($zipTmp)
    $archive = New-Object IO.Compression.ZipArchive($fs, [IO.Compression.ZipArchiveMode]::Create)
    try {
        $files = Get-ChildItem $src -Recurse -File
        foreach ($f in $files) {
            $rel = $f.FullName.Substring($src.Length).TrimStart('\').Replace('\', '/')
            $skip = $false
            foreach ($n in $nested) {
                if ($n -and ($rel -eq "$n/go.mod" -or $rel.StartsWith("$n/"))) { $skip = $true; break }
            }
            if ($skip) { continue }
            if ($rel -eq "go.mod") { continue }
            $entry = $archive.CreateEntry($prefix + $rel)
            $es = $entry.Open()
            $bytes = [IO.File]::ReadAllBytes($f.FullName)
            $es.Write($bytes, 0, $bytes.Length)
            $es.Close()
        }
        # go.mod отдельно (корневой)
        $gm = Join-Path $src "go.mod"
        if (Test-Path $gm) {
            $entry = $archive.CreateEntry($prefix + "go.mod")
            $es = $entry.Open()
            $bytes = [IO.File]::ReadAllBytes($gm)
            $es.Write($bytes, 0, $bytes.Length)
            $es.Close()
            Copy-Item $gm (Join-Path $dlDir "$ver.mod") -Force
        } else {
            $entry = $archive.CreateEntry($prefix + "go.mod")
            $es = $entry.Open()
            $b = [Text.Encoding]::UTF8.GetBytes("module $mod`n")
            $es.Write($b, 0, $b.Length)
            $es.Close()
            [IO.File]::WriteAllText((Join-Path $dlDir "$ver.mod"), "module $mod`n")
        }
        [IO.File]::WriteAllText((Join-Path $dlDir "$ver.info"), '{"Version":"' + $ver + '","Time":"2024-01-01T00:00:00Z"}')
    } finally {
        $archive.Dispose()
        $fs.Dispose()
    }
    Move-Item $zipTmp $zipPath -Force
    Write-Host "OK: $mod@$ver"
}
Write-Host "ГОТОВО"
