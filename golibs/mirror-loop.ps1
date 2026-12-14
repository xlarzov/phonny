# Цикл: go mod download -> парсим недостающий модуль -> fetch-one -> повторяем
$ErrorActionPreference = "Continue"
$appDir = "$env:TEMP\opencode\phonny-fork\apps\phonny-desktop"
$fetcher = "$env:TEMP\opencode\golibs\fetch-one.ps1"
$env:GOPROXY = "direct"
$env:GOSUMDB = "off"
$env:GOTOOLCHAIN = "local"
$env:GOFLAGS = "-mod=mod"
Set-Location $appDir

for ($i = 0; $i -lt 120; $i++) {
    $out = go mod download all 2>&1
    if ($LASTEXITCODE -eq 0) { Write-Host "ГОТОВО за $i итераций"; break }
    $text = ($out | Out-String)
    # паттерн: module@version в ошибке
    $m = [regex]::Match($text, '([a-zA-Z0-9._~/-]+@[a-zA-Z0-9._+\-]+)')
    if (-not $m.Success) { Write-Host "НЕ РАСПАРСИТЬ:"; $out | Select-Object -First 5; break }
    $pair = $m.Groups[1].Value
    $at = $pair.LastIndexOf("@")
    $mod = $pair.Substring(0, $at)
    $ver = $pair.Substring($at + 1)
    Write-Host "[$i] фетчу $mod@$ver"
    $sub = ""
    # wails: модуль в подпапке v2
    if ($mod -eq "github.com/wailsapp/wails/v2") { $sub = "v2" }
    try {
        & powershell -NoProfile -ExecutionPolicy Bypass -File $fetcher -Module $mod -Version $ver -SubDir $sub
    } catch {
        Write-Host "FETCH FAIL $mod@$ver : $($_.Exception.Message)"
        break
    }
}
