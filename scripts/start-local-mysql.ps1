$ErrorActionPreference = "Stop"

$workspace = Split-Path -Parent $PSScriptRoot
$dataRoot = Join-Path $workspace ".local-mysql-final"
$dataDir = Join-Path $dataRoot "data"
$undoDir = Join-Path $dataRoot "undo"
$mysqlBase = "C:\wamp64\bin\mysql\mysql8.4.7"
$server = Join-Path $mysqlBase "bin\mysqld.exe"

if (-not (Test-Path -LiteralPath $server)) {
  throw "MySQL server binary was not found at $server"
}

$listener = Get-NetTCPConnection -LocalPort 3307 -State Listen -ErrorAction SilentlyContinue
if ($listener) {
  Write-Output "UnoBash MySQL is already listening on 127.0.0.1:3307."
  exit 0
}

if (-not (Test-Path -LiteralPath $dataDir)) {
  New-Item -ItemType Directory -Force -Path $dataDir, $undoDir | Out-Null
  & $server --no-defaults --initialize-insecure --basedir=$mysqlBase --datadir=$dataDir --innodb-undo-directory=$undoDir --console
}

Start-Process -FilePath $server -WindowStyle Hidden -ArgumentList @(
  "--no-defaults",
  "--basedir=$mysqlBase",
  "--datadir=$dataDir",
  "--innodb-undo-directory=$undoDir",
  "--port=3307",
  "--bind-address=127.0.0.1",
  "--mysqlx=OFF"
)

Start-Sleep -Seconds 2
$listener = Get-NetTCPConnection -LocalPort 3307 -State Listen -ErrorAction SilentlyContinue
if (-not $listener) { throw "UnoBash MySQL did not start." }
Write-Output "UnoBash MySQL is running on 127.0.0.1:3307."
