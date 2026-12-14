# Локальное npm-зеркало: HttpListener 127.0.0.1:8322 -> registry.npmjs.org через корпоративный NTLM-прокси.
# Пути кэшируются на диск. npm install --registry=http://127.0.0.1:8322
$ErrorActionPreference = "Stop"
$prefix = "http://127.0.0.1:8322/"
$cacheDir = Join-Path $PSScriptRoot "npm-cache"
New-Item -ItemType Directory -Force $cacheDir | Out-Null
$upstream = "https://registry.npmjs.org"

# NTLM через HttpClientHandler
$handler = [System.Net.Http.HttpClientHandler]::new()
$handler.Proxy = [System.Net.WebProxy]::new("http://kwts.corp.tander.ru:3128")
$handler.UseProxy = $true
$handler.DefaultProxyCredentials = [System.Net.CredentialCache]::DefaultCredentials
$handler.AutomaticDecompression = [System.Net.DecompressionMethods]::None

$client = [System.Net.Http.HttpClient]::new($handler)
$client.Timeout = [TimeSpan]::FromSeconds(300)

$listener = [System.Net.HttpListener]::new()
$listener.Prefixes.Add($prefix)
$listener.Start()
Write-Host "npm-mirror on $prefix (cache: $cacheDir)"

function Get-CachePath([string]$key) {
  $safe = ($key -replace '[^a-zA-Z0-9._-]', '_')
  if ($safe.Length -gt 180) { $safe = $safe.Substring($safe.Length - 180) }
  return Join-Path $cacheDir $safe
}

function Invoke-Upstream([string]$path, [string]$accept) {
  $req = [System.Net.Http.HttpRequestMessage]::new([System.Net.Http.HttpMethod]::Get, "$upstream$path")
  $req.Headers.TryAddWithoutValidation("Accept", $accept) | Out-Null
  $req.Headers.TryAddWithoutValidation("Accept-Encoding", "identity") | Out-Null
  return $client.SendAsync($req, [System.Net.Http.HttpCompletionOption]::ResponseHeadersRead).GetAwaiter().GetResult()
}

while ($true) {
  $ctx = $listener.GetContext()
  try {
    $path = $ctx.Request.Url.PathAndQuery
    $log = "$(Get-Date -Format HH:mm:ss) $($ctx.Request.HttpMethod) $path"
    $cachePath = Get-CachePath $path
    $accept = $ctx.Request.Headers["Accept"]
    if (-not $accept) { $accept = "*/*" }

    $resp = $null
    if (Test-Path $cachePath) {
      $resp = [System.Net.Http.HttpResponseMessage]::new([System.Net.HttpStatusCode]::OK)
      $bytes = [IO.File]::ReadAllBytes($cachePath)
      $resp.Content = [System.Net.Http.ByteArrayContent]::new($bytes)
      $resp.Content.Headers.ContentType = [System.Net.Http.Headers.MediaTypeHeaderValue]::Parse("application/octet-stream")
      Write-Host "$log -> cache ($($bytes.Length) b)"
    }
    else {
      $up = Invoke-Upstream $path $accept
      if ($up.StatusCode -ne [System.Net.HttpStatusCode]::OK) {
        Write-Host "$log -> UPSTREAM $($up.StatusCode)"
        $ctx.Response.StatusCode = [int]$up.StatusCode
        $ctx.Response.Close()
        continue
      }
      if ($path -match '\.tgz$') {
        # tarболы кэшируем на диск
        $ms = [IO.MemoryStream]::new()
        $up.Content.CopyToAsync($ms).GetAwaiter().GetResult()
        $bytes = $ms.ToArray()
        [IO.File]::WriteAllBytes($cachePath, $bytes)
        $resp = [System.Net.Http.HttpResponseMessage]::new([System.Net.HttpStatusCode]::OK)
        $resp.Content = [System.Net.Http.ByteArrayContent]::new($bytes)
        $resp.Content.Headers.ContentType = [System.Net.Http.Headers.MediaTypeHeaderValue]::Parse("application/octet-stream")
        Write-Host "$log -> UPSTREAM ok, cached ($($bytes.Length) b)"
      }
      else {
        # метаданные: стримим как есть (и кэшируем)
        $bytes = $up.Content.ReadAsByteArrayAsync().GetAwaiter().GetResult()
        [IO.File]::WriteAllBytes($cachePath, $bytes)
        $resp = [System.Net.Http.HttpResponseMessage]::new([System.Net.HttpStatusCode]::OK)
        $resp.Content = [System.Net.Http.ByteArrayContent]::new($bytes)
        $ct = $up.Content.Headers.ContentType
        if ($ct) { $resp.Content.Headers.ContentType = [System.Net.Http.Headers.MediaTypeHeaderValue]::Parse($ct.ToString()) }
        Write-Host "$log -> UPSTREAM ok ($($bytes.Length) b)"
      }
      $up.Dispose()
    }
    $ctx.Response.StatusCode = 200
    $ctx.Response.SendChunked = $false
    $stream = $resp.Content.ReadAsStreamAsync().GetAwaiter().GetResult()
    $ctx.Response.ContentLength64 = $stream.Length
    $stream.CopyTo($ctx.Response.OutputStream)
    $ctx.Response.OutputStream.Close()
  }
  catch {
    Write-Host "$(Get-Date -Format HH:mm:ss) ERROR $($_.Exception.Message)"
    try { $ctx.Response.StatusCode = 502; $ctx.Response.Close() } catch {}
  }
}
