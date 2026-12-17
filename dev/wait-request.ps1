# Waits until a request without an answer appears in dev/queue, then prints its full path.
# Prints NONE if nothing shows up within MaxSec seconds. (ASCII-only on purpose.)
param([int]$MaxSec = 100)
$queue = Join-Path $PSScriptRoot 'queue'
$end = (Get-Date).AddSeconds($MaxSec)
while ((Get-Date) -lt $end) {
  if (Test-Path (Join-Path $queue 'STOP')) { 'STOP'; exit 0 }
  $f = Get-ChildItem $queue -Filter '*.request.json' -ErrorAction SilentlyContinue |
       Sort-Object LastWriteTime |
       Where-Object { -not (Test-Path ($_.FullName -replace '\.request\.json$', '.response.json')) } |
       Select-Object -First 1
  if ($f) { $f.FullName; exit 0 }
  Start-Sleep -Seconds 1
}
'NONE'
