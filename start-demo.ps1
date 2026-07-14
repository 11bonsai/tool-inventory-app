$ErrorActionPreference = "Stop"

$projectDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$bundledNode = Join-Path $env:USERPROFILE ".cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"

if (Test-Path $bundledNode) {
  $node = $bundledNode
} else {
  $node = "node"
}

Set-Location $projectDir
Write-Host "Starting demo app..."
Write-Host "Open http://127.0.0.1:3000"
& $node demo-server.js
