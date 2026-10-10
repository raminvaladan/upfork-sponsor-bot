# The load test (docs/load-test.md): one host as api and some as workers, all on the fake Telegram, against their own
# database on the development PostgreSQL (scripts/dev-db.ps1). It sets up bots, gate channels and content, then
# sends made-up visitors through the webhooks at a steady rate and prints what happened.
#
#   pwsh scripts/load-test.ps1 -Workers 1 -Rate 200 -Seconds 60 -LatencyMs 40 -Fresh
#
# -LatencyMs is how long each Telegram call takes (the round trip from a server in Europe is tens of milliseconds).
# Results are appended to artifacts/load-test/results.jsonl.

param(
    [int]$Workers = 1,
    [int]$Bots = 10,
    [int]$Rate = 200,
    [int]$Seconds = 60,
    [int]$LatencyMs = 40,
    [int]$Concurrency = 0,
    [double]$Returning = 0.2,
    [string]$Label = "",
    [int]$Cores = 0,
    [string]$Gc = "",
    [string]$Pool = "",
    [string]$Trace = "",
    [int]$Warmup = 30,
    [switch]$Fresh,
    [switch]$NoBuild
)

$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
$work = Join-Path $root "artifacts/load-test"
$database = "sponsorbot_load"
# Each host keeps up to 50 connections unless -Pool says otherwise: the dev cluster allows 200 (scripts/dev-db.ps1).
$conn = "Host=localhost;Port=5434;Database=$database;Username=sponsorbot;Password=sponsorbot_dev;$Pool"
$psql = (Get-Command psql -ErrorAction SilentlyContinue)?.Source
if (-not $psql) { $psql = "C:\Program Files\PostgreSQL\18\bin\psql.exe" }
New-Item -ItemType Directory -Force $work | Out-Null

if (-not $NoBuild) {
    Write-Host "Building (Release)…"
    dotnet publish "$root/backend/src/SponsorBot.Host" -c Release -o "$work/host" --nologo -v quiet
    if ($LASTEXITCODE) { throw "The host didn't build." }
    dotnet build "$root/backend/tools/SponsorBot.LoadTest" -c Release -o "$work/tool" --nologo -v quiet
    if ($LASTEXITCODE) { throw "The load test didn't build." }
}

if ($Fresh) {
    Write-Host "A new database: $database"
    $env:PGPASSWORD = "postgres"
    & $psql -w -h localhost -p 5434 -U postgres -d postgres -q -c "DROP DATABASE IF EXISTS $database WITH (FORCE)" -c "CREATE DATABASE $database OWNER sponsorbot"
    if ($LASTEXITCODE) { throw "Couldn't create the database. Is scripts/dev-db.ps1 running?" }
    Remove-Item -Recurse -Force "$work/keys" -ErrorAction SilentlyContinue
}

# Every process: the fake Telegram with the same latency and gate channels, the same database and key ring.
$env:ASPNETCORE_ENVIRONMENT = "Development"
$env:ConnectionStrings__Postgres = $conn
$env:Telegram__UseFake = "true"
$env:Telegram__FakeTraffic = "false"
$env:Telegram__FakeLatencyMs = "$LatencyMs"
$env:PublicUrl = "https://load.test"
$env:DataProtection__KeysPath = "$work/keys"
if ($Concurrency -gt 0) { $env:Worker__Concurrency = "$Concurrency" }
$env:Logging__LogLevel__Default = "Warning"
$env:Logging__LogLevel__Microsoft = "Warning"
# Experiments: -Gc workstation (DOTNET_gcServer=0) or -Gc server.
if ($Gc -eq "workstation") { $env:DOTNET_gcServer = "0" } elseif ($Gc -eq "server") { $env:DOTNET_gcServer = "1" }
$i = 0
foreach ($n in 1..$Bots) {
    foreach ($which in "a", "b") {
        Set-Item "env:Telegram__FakeChannels__$i" "load_${which}_$n"
        $i++
    }
}

$processes = @()
function Start-Host([string]$role, [int]$port) {
    $log = Join-Path $work "$role-$port.log"
    $p = Start-Process dotnet -ArgumentList "`"$work/host/SponsorBot.Host.dll`" --role $role --urls http://localhost:$port" `
        -WorkingDirectory "$work/host" -RedirectStandardOutput $log -RedirectStandardError "$log.err" -PassThru -NoNewWindow
    if ($Cores -gt 0) { $p.ProcessorAffinity = [IntPtr]((1 -shl $Cores) - 1) }
    return $p
}

try {
    $processes += Start-Host "api" 5490
    foreach ($w in 1..$Workers) { $processes += Start-Host "worker" (5490 + $w) }

    $until = (Get-Date).AddSeconds(90)
    do {
        Start-Sleep -Milliseconds 500
        try { $ok = (Invoke-WebRequest -UseBasicParsing http://localhost:5490/api/health -TimeoutSec 2).StatusCode -eq 200 } catch { $ok = $false }
    } until ($ok -or (Get-Date) -gt $until)
    if (-not $ok) { throw "The api didn't start: see $work/api-5490.log" }

    $tool = "$work/tool/SponsorBot.LoadTest.dll"
    dotnet $tool setup --api http://localhost:5490 --db $conn --keys "$work/keys" --bots $Bots
    if ($LASTEXITCODE) { throw "Setup failed." }

    if (-not $Label) { $Label = "api + $Workers workers, $Bots bots, $LatencyMs ms Telegram" }
    # A warm-up first: .NET compiles hot code again with what it learned in the first minute (tiered compilation), which
    # would otherwise be counted against the run.
    if ($Warmup -gt 0) {
        Write-Host "Warming up for $Warmup s…"
        dotnet $tool run --api http://localhost:5490 --db $conn --keys "$work/keys" --rate ([Math]::Max(1, [int]($Rate / 2))) `
            --seconds $Warmup --returning $Returning --label warmup | Select-String "Handled" | ForEach-Object { Write-Host "  warm-up $_" }
    }

    # CPU time over the sending part of the run (the drain after it is quieter), per process and for PostgreSQL.
    function Cpu([Diagnostics.Process[]]$list) { ($list | ForEach-Object { $_.Refresh(); $_.TotalProcessorTime.TotalSeconds } | Measure-Object -Sum).Sum }
    function Pg { (Get-Process postgres -ErrorAction SilentlyContinue | ForEach-Object { $_.TotalProcessorTime.TotalSeconds } | Measure-Object -Sum).Sum }
    $before = @($processes | ForEach-Object { Cpu @($_) }); $pgBefore = Pg
    $run = Start-Process dotnet -ArgumentList "`"$tool`" run --api http://localhost:5490 --db `"$conn`" --keys `"$work/keys`" --rate $Rate --seconds $Seconds --returning $Returning --label `"$Label`" --out `"$work/results.jsonl`"" `
        -RedirectStandardOutput "$work/run.out" -RedirectStandardError "$work/run.err" -PassThru -NoNewWindow
    if ($Trace) {
        # -Trace <path to dotnet-trace>: 20 s of the first worker's stacks, from 10 s in, into worker.nettrace.
        Start-Sleep -Seconds 10
        if ($Trace -like "*counters*") {
            & $Trace collect -p $processes[1].Id --duration 00:00:00:20 --refresh-interval 5 --format csv -o "$work/worker-counters.csv" `
                --counters "System.Runtime,Microsoft.EntityFrameworkCore,Npgsql" | Out-Null
        } else {
            & $Trace collect -p $processes[1].Id --duration 00:00:00:20 -o "$work/worker.nettrace" | Out-Null
        }
        Start-Sleep -Seconds ([Math]::Max(0, $Seconds - 31))
    } else {
        Start-Sleep -Seconds $Seconds
    }
    $after = @($processes | ForEach-Object { Cpu @($_) }); $pgAfter = Pg
    $run.WaitForExit()
    Get-Content "$work/run.out", "$work/run.err"
    if ($run.ExitCode) { throw "The run failed." }
    $names = @("api") + @(1..$Workers | ForEach-Object { "worker $_" })
    $parts = for ($k = 0; $k -lt $processes.Count; $k++) { "{0} {1:N2}" -f $names[$k], (($after[$k] - $before[$k]) / $Seconds) }
    $hostCores = (($after | Measure-Object -Sum).Sum - ($before | Measure-Object -Sum).Sum) / $Seconds
    Write-Host ("CPU while sending, in cores: Sponsor Bot {0:N2} ({1}), PostgreSQL {2:N2}." -f $hostCores, ($parts -join ", "), (($pgAfter - $pgBefore) / $Seconds))
    foreach ($p in $processes) {
        $p.Refresh()
        Write-Host ("  pid {0}: {1:N0} MB" -f $p.Id, ($p.WorkingSet64 / 1MB))
    }
}
finally {
    foreach ($p in $processes) { if (-not $p.HasExited) { Stop-Process -Id $p.Id -Force } }
    $errors = Get-ChildItem $work -Filter "*.log*" | Select-String -Pattern "fail:|crit:|Exception" -SimpleMatch:$false | Select-Object -First 5
    if ($errors) { Write-Host "First errors in the logs:"; $errors | ForEach-Object { Write-Host "  $_" } }
}
