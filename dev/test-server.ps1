# Local test server for the AI recommendation screen (development only).
#  - Serves the project files over http://localhost:<Port>/
#  - Serves a test version of /config.js (AI enabled, pointing at /api/recommend)
#    so the real config.js in the project can stay at "enabled: false".
#  - POST /api/recommend writes the request to dev/queue/<id>.request.json and waits
#    until a helper (the test sub-agent) writes dev/queue/<id>.response.json.
# NOTE: keep this file ASCII-only (Windows PowerShell 5.1 reads BOM-less files as ANSI).
param([int]$Port = 8765, [int]$WaitSec = 170)

$ErrorActionPreference = 'Stop'
$root  = Split-Path -Parent $PSScriptRoot
$queue = Join-Path $PSScriptRoot 'queue'
New-Item -ItemType Directory -Force $queue | Out-Null
Get-ChildItem $queue -File -ErrorAction SilentlyContinue | Remove-Item -Force

$mime = @{
  '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'; '.md' = 'text/markdown; charset=utf-8'
  '.css' = 'text/css; charset=utf-8'; '.txt' = 'text/plain; charset=utf-8'
  '.png' = 'image/png'
}
$utf8 = New-Object System.Text.UTF8Encoding($false)

# What the browser gets when it asks for /config.js through this server.
$testConfig = @"
window.OREUM_CONFIG = { ai: { enabled: true, endpoint: "/api/recommend", model: "test-subagent", timeoutMs: $(($WaitSec + 10) * 1000), systemPromptPath: "prompts/system-prompt.md" }, chat: { enabled: true, endpoint: "/api/chat", timeoutMs: $(($WaitSec + 10) * 1000) } };
"@

function Send($res, [int]$code, [byte[]]$bytes, [string]$type) {
  $res.StatusCode = $code
  $res.ContentType = $type
  $res.Headers.Add('Cache-Control', 'no-store')
  $res.ContentLength64 = $bytes.Length
  $res.OutputStream.Write($bytes, 0, $bytes.Length)
}
function SendText($res, [int]$code, [string]$text, [string]$type = 'text/plain; charset=utf-8') {
  Send $res $code ($utf8.GetBytes($text)) $type
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
$listener.Start()
Write-Host "Test server ready: http://localhost:$Port/   (root: $root)"
Write-Host "Queue folder: $queue"

while ($listener.IsListening) {
  $ctx = $listener.GetContext()
  $req = $ctx.Request; $res = $ctx.Response
  try {
    $path = [Uri]::UnescapeDataString($req.Url.AbsolutePath)
    Write-Host ("{0} {1} {2}" -f (Get-Date -Format 'HH:mm:ss'), $req.HttpMethod, $path)

    if ($req.HttpMethod -eq 'POST' -and ($path -eq '/api/recommend' -or $path -eq '/api/chat')) {
      $reader = New-Object System.IO.StreamReader($req.InputStream, $utf8)
      $body = $reader.ReadToEnd()
      try { $parsed = $body | ConvertFrom-Json } catch { SendText $res 400 '{"error":"request is not JSON"}' 'application/json; charset=utf-8'; continue }
      if ($path -eq '/api/chat') {
        # Chat: the helper answers ONLY from the oreums.json stored next to this server.
        $oreums = [System.IO.File]::ReadAllText((Join-Path $root 'oreums.json'), $utf8) | ConvertFrom-Json
        $q = [string]$parsed.question
        if ($q.Length -gt 200) { $q = $q.Substring(0, 200) }
        $body = [ordered]@{ kind = 'chat'; question = $q; history = @($parsed.history); oreums = @($oreums) } | ConvertTo-Json -Depth 10
      }
      $id = (Get-Date -Format 'yyyyMMdd-HHmmss') + '-' + ([guid]::NewGuid().ToString('N').Substring(0, 6))
      $tmp = Join-Path $queue "$id.tmp"
      $reqFile = Join-Path $queue "$id.request.json"
      $resFile = Join-Path $queue "$id.response.json"
      [System.IO.File]::WriteAllText($tmp, $body, $utf8)
      Move-Item $tmp $reqFile
      Write-Host "  waiting for answer: $id"
      $deadline = (Get-Date).AddSeconds($WaitSec)
      while (-not (Test-Path $resFile) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 500 }
      if (Test-Path $resFile) {
        Start-Sleep -Milliseconds 200   # let the writer finish
        SendText $res 200 ([System.IO.File]::ReadAllText($resFile, $utf8)) 'application/json; charset=utf-8'
        Write-Host '  answered'
      } else {
        Remove-Item $reqFile -Force -ErrorAction SilentlyContinue
        SendText $res 504 '{"error":"no answer in time"}' 'application/json; charset=utf-8'
        Write-Host '  timed out'
      }
    }
    elseif ($req.HttpMethod -eq 'GET' -and $path -eq '/config.js') {
      SendText $res 200 $testConfig $mime['.js']
    }
    elseif ($req.HttpMethod -eq 'GET' -or $req.HttpMethod -eq 'HEAD') {
      if ($path -eq '/') { $path = '/index.html' }
      $full = [System.IO.Path]::GetFullPath((Join-Path $root $path.TrimStart('/').Replace('/', '\')))
      $rel = $full.Substring([Math]::Min($full.Length, $root.Length)).TrimStart('\')
      $ext = [System.IO.Path]::GetExtension($full).ToLower()
      $blocked = (-not $full.StartsWith($root)) -or $rel -match '^(dev|\.git)(\\|$)' -or (-not $mime.ContainsKey($ext))
      if ($blocked -or -not (Test-Path $full -PathType Leaf)) { SendText $res 404 'not found' }
      else { Send $res 200 ([System.IO.File]::ReadAllBytes($full)) $mime[$ext] }
    }
    else { SendText $res 405 'method not allowed' }
  }
  catch { try { SendText $res 500 ("server error: " + $_.Exception.Message) } catch {} }
  finally { try { $res.Close() } catch {} }
}
