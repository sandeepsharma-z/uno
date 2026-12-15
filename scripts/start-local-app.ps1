$ErrorActionPreference = "Stop"

$workspace = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $workspace ".env"
$serverEntry = Join-Path $workspace "apps\server\dist\server.js"

if (-not (Test-Path -LiteralPath $envFile)) {
  throw "Missing .env. Copy .env.example to .env and set local credentials first."
}

& (Join-Path $PSScriptRoot "start-local-mysql.ps1")

Push-Location $workspace
try {
  & npm.cmd run db:migrate:deploy
  if ($LASTEXITCODE -ne 0) { throw "Database migration failed." }

  & npm.cmd run build
  if ($LASTEXITCODE -ne 0) { throw "Application build failed." }

  Write-Output "UnoBash is starting at http://localhost:3000"
  & node --env-file=.env $serverEntry
} finally {
  Pop-Location
}
