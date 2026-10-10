# Starts a development PostgreSQL for Sponsor Bot on Windows, without Docker: port 5434, data next to the repo.
# The first run creates the cluster, the app role and the database. It is safe to run when it's already running.
#
#   pwsh scripts/dev-db.ps1            start (and create on first run)
#   pwsh scripts/dev-db.ps1 -Stop      stop
#
# Dev-only credentials:
#   superuser  postgres   / postgres         (the integration tests create and drop their own databases with it)
#   app role   sponsorbot / sponsorbot_dev   (owns the database "sponsorbot"; matches appsettings.Development.json)
#
# Production uses the postgres container from deploy/docker-compose.yml instead.

param(
    [switch]$Stop,
    [int]$Port = 5434,
    [string]$DataDir = (Join-Path $PSScriptRoot '..\..\dev-db'),
    [string]$PgBin = ''
)

$ErrorActionPreference = 'Stop'

if (-not $PgBin) {
    $PgBin = Get-ChildItem 'C:\Program Files\PostgreSQL' -Directory -ErrorAction SilentlyContinue |
        Sort-Object { [int]($_.Name -replace '\D', '') } -Descending |
        ForEach-Object { Join-Path $_.FullName 'bin' } |
        Where-Object { Test-Path (Join-Path $_ 'pg_ctl.exe') } |
        Select-Object -First 1
    if (-not $PgBin) { throw 'PostgreSQL was not found under C:\Program Files\PostgreSQL. Pass -PgBin.' }
}

$DataDir = [System.IO.Path]::GetFullPath($DataDir)
$cluster = Join-Path $DataDir 'data'
$log = Join-Path $DataDir 'postgres.log'
$pgCtl = Join-Path $PgBin 'pg_ctl.exe'
$psql = Join-Path $PgBin 'psql.exe'

if ($Stop) {
    & $pgCtl -D $cluster stop
    return
}

$env:PGPASSWORD = 'postgres'

if (-not (Test-Path (Join-Path $cluster 'PG_VERSION'))) {
    Write-Host "Creating a new cluster in $cluster"
    New-Item -ItemType Directory -Force $DataDir | Out-Null
    $pwFile = Join-Path $DataDir 'pw.tmp'
    Set-Content -Path $pwFile -Value 'postgres' -NoNewline
    try {
        & (Join-Path $PgBin 'initdb.exe') -D $cluster -U postgres --pwfile=$pwFile -E UTF8 --locale=C -A scram-sha-256 | Out-Null
    }
    finally {
        Remove-Item $pwFile -ErrorAction SilentlyContinue
    }
    Add-Content (Join-Path $cluster 'postgresql.conf') "`nport = $Port`nlisten_addresses = 'localhost'`n"
    $created = $true
}

# The api and a few workers keep up to 50 connections each (the load test runs several): allow 200. A cluster that's
# already running picks this up when it next starts.
$conf = Join-Path $cluster 'postgresql.conf'
if (-not (Select-String -Path $conf -Pattern '^max_connections = 200' -Quiet)) {
    Add-Content $conf "max_connections = 200"
}

& $pgCtl -D $cluster status *> $null
if ($LASTEXITCODE -ne 0) {
    Start-Process -FilePath $pgCtl -ArgumentList @('-D', "`"$cluster`"", '-l', "`"$log`"", 'start') -WindowStyle Hidden
    for ($i = 0; $i -lt 30; $i++) {
        & (Join-Path $PgBin 'pg_isready.exe') -h localhost -p $Port -U postgres -q
        if ($LASTEXITCODE -eq 0) { break }
        Start-Sleep -Seconds 1
    }
    if ($LASTEXITCODE -ne 0) { throw "The database did not start; see $log" }
}

$hasRole = & $psql -h localhost -p $Port -U postgres -tAc "SELECT 1 FROM pg_roles WHERE rolname = 'sponsorbot'"
if (-not $hasRole) {
    & $psql -h localhost -p $Port -U postgres -q -c "CREATE ROLE sponsorbot LOGIN PASSWORD 'sponsorbot_dev'"
}
$hasDb = & $psql -h localhost -p $Port -U postgres -tAc "SELECT 1 FROM pg_database WHERE datname = 'sponsorbot'"
if (-not $hasDb) {
    & $psql -h localhost -p $Port -U postgres -q -c "CREATE DATABASE sponsorbot OWNER sponsorbot"
}

if ($created) { Write-Host "Sponsor Bot dev database created and started on port $Port." }
else { Write-Host "Sponsor Bot dev database is running on port $Port." }
