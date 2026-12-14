# Цикл сборки: go build -> парсим недостающий модуль -> fetch-one -> повторяем
$ErrorActionPreference = "Continue"
$appDir = "$env:TEMP\opencode\phonny-fork\apps\phonny-desktop"
$fetcher = "$env:TEMP\opencode\golibs\fetch-one.ps1"
$env:GOPROXY = "direct"
$env:GOSUMDB = "off"
$env:GOTOOLCHAIN = "local"
$env:GOFLAGS = "-mod=mod"
Set-Location $appDir

$ok = $false
for ($i = 0; $i -lt 150; $i++) {
    $out = go build -tags desktop,production -ldflags "-w -s -H windowsgui" -o phonny.exe . 2>&1 | Out-String
    if ($LASTEXITCODE -eq 0) { Write-Host "BUILD OK (итераций: $i)"; $ok = $true; break }
    $m = [regex]::Match($out, '([a-zA-Z0-9._/~\-]+)@v([a-zA-Z0-9._+\-]+)')
    if ($m.Success) {
        $mod = $m.Groups[1].Value
        $ver = "v" + $m.Groups[2].Value
        Write-Host "[$i] фетчу $mod@$ver"
        try {
            & powershell -NoProfile -ExecutionPolicy Bypass -File $fetcher -Module $mod -Version $ver | Out-Null
        } catch {
            Write-Host "FETCH FAIL $mod@$ver"
            Write-Host $out.Substring(0, [Math]::Min(600, $out.Length))
            break
        }
    } else {
        Write-Host "ОШИБКА СБОРКИ (не модуль):"
        Write-Host $out.Substring(0, [Math]::Min(1500, $out.Length))
        break
    }
}
