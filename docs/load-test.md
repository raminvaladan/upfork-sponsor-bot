# Load test

How much Sponsor Bot handles, how it was measured, and what had to change to get there (phase 12, 2026-10-10).

## Result

**200 updates a second, sustained, with the answer sent within 0.7 s for 95% of people**, on a 4-core laptop that
also ran PostgreSQL and the load generator. The default install (an api and one worker, `deploy/docker-compose.yml`)
is enough for that. Past about 150 updates a second, or when Telegram is far away (80 ms or more), add a second
worker.

| Setup (10 bots, 2 gate channels each) | Offered | Handled | Answer sent: p50 / p95 / p99 | CPU: Sponsor Bot + PostgreSQL |
| --- | --- | --- | --- | --- |
| api + 1 worker, Telegram 40 ms away | 200/s | 200/s | 0.25 s / 0.68 s / 1.2 s | 2.3 + 2.0 cores |
| api + 2 workers, Telegram 40 ms away | 200/s | 200/s | 0.43 s / 1.1 s / 1.5 s | 2.5 + 2.7 cores |
| api + 2 workers, Telegram 80 ms away | 200/s | 200/s | 1.0 s / 2.5 s / 4.0 s | 3.1 + 2.3 cores |
| api + 1 worker, Telegram 80 ms away | 200/s | 200/s, falling behind | 0.35 s / 17 s / 22 s | 2.3 + 2.4 cores |
| api + 2 workers, Telegram 40 ms away | 300/s | 240/s, falling behind | 16 s / 36 s / 41 s | 2.4 + 2.9 cores |

At 300 updates a second over 10 bots each bot has 30 answers a second to send, more than Telegram allows one bot
(about 30, and Sponsor Bot keeps to 25): the answers queue by design. The busiest second of any one bot was 26 to 29
messages in every run, counted when each message *finished* sending, so the limit held with one sender per bot
across all the workers.

The machine: an Intel Core i7-1065G7 laptop (4 cores, 8 threads, 1.3 GHz base) with 7.7 GB of memory, Windows 11,
PostgreSQL 18 on the same machine, and the load generator too. A 4-core Linux server, without the load generator and
with faster disk flushes, has more room.

## What a test does

`scripts/load-test.ps1` runs it, with the tool in `backend/tools/SponsorBot.LoadTest`:

```powershell
pwsh scripts/dev-db.ps1                     # the development PostgreSQL (it allows 200 connections)
pwsh scripts/load-test.ps1 -Workers 1 -Rate 200 -Seconds 60 -LatencyMs 40 -Fresh
```

1. Builds the host and the tool in Release, makes a fresh database `sponsorbot_load` (`-Fresh`), and starts one host
   as `--role api` and `-Workers` hosts as `--role worker`, all on the fake Telegram with every call taking
   `-LatencyMs` (the round trip from a server in Europe to Telegram is tens of milliseconds).
2. Sets up, through the panel's API and the bots' webhooks, the way an owner would: 10 bots in webhook mode, two gate
   channels each, and a video per bot uploaded through an uploader invite.
3. Warms up for 30 s at half the rate (.NET compiles hot code again with what it learned in the first minute; counted
   in the run, that compilation cost about 0.8 cores per process).
4. Sends made-up people through the webhooks at a steady rate (open loop: the rate doesn't slow down when the bot
   does): each opens a content link, `/start <code>`; 20% are people who came before. Every one is shown the gate,
   which means two membership checks with Telegram and a gate message.
5. Waits until everything is handled and sent, then reads from the database: when each update arrived, when it was
   handled, when its answer was sent, and how many messages each bot sent each second. CPU is measured per process
   while sending, PostgreSQL's too.

Results are appended to `artifacts/load-test/results.jsonl`. `-Trace <dotnet-trace or dotnet-counters>` records 20 s of
the first worker.

## What had to change

The first run fell behind at 100 updates a second. Each fix below was measured on its own.

1. **Statements prepared once** (Npgsql `Max Auto Prepare`): PostgreSQL was parsing and planning the same few dozen
   statements over and over. PostgreSQL's CPU went from 2.2 to 1.4 cores at 100/s. The host now adds this to the
   connection string, with at most 50 connections a process (`DatabaseConnection`), and docker compose lets
   PostgreSQL take 200.
2. **Updates handled continuously, 32 at a time** (`Worker:Concurrency`, was 8 in batches): a worker took a batch,
   handled it, and only then took the next, so one slow update held up the rest; and most of an update's time is
   spent waiting on Telegram, so 8 at a time was the ceiling (8 ÷ ~80 ms ≈ 100 a second).
3. **The claim query reads in order and stops** (`InboxProcessor`, partial indexes `ix_inbox_pending` and
   `ix_inbox_in_hand`): it used to sort every waiting update on each claim, and checked "is this person's previous
   update still in hand?" by scanning every unfinished row once per candidate. With 3,000 waiting it took 113 ms; now
   2 ms, however long the queue.
4. **No update handled twice**: when two workers' claims overlapped, the second could take a row the first had just
   claimed (the lock step didn't check the status again). Under load, 24% more messages went out than people came in;
   now exactly one per update.
5. **Wake-ups gathered** (`Notifier`): each update sent two pg_notify, and PostgreSQL commits notifying transactions
   one at a time while their commit reaches the disk. They now go out together every 5 ms.
6. **Foreign keys checked at commit** (migration `LoadTuning`): each update's transaction lasts as long as its calls
   to Telegram, and every row it writes (the person, the gate, the outbox, a delivery) locked its parent rows, the bot
   and the content, until then. With dozens of people opening the same content at once PostgreSQL spent its time
   sharing those locks (half a million multixact buffer reads in a run). Checked at commit, the locks last
   milliseconds. This step took 2 workers from 157 to 200 handled a second.
7. **Each bot sends to 4 chats at once** (`Telegram:SendConcurrency`): one message at a time, the round trip set the
   pace (40 ms is 25 a second at best, 80 ms only 12). Messages to the same chat still go one after another, and the
   per-bot limit is shared by all four.

Tried and left out: workstation garbage collection (no difference), and `synchronous_commit = off` (PostgreSQL 13%
less CPU and answers twice as fast, but a crash could lose updates Telegram was told were received).

## Sizing

- **Up to ~150 updates a second, Telegram close by**: the default, an api and one worker, on 2 to 4 cores.
- **More, or Telegram 80 ms or more away**: a second worker (`docker compose up -d --scale worker=2`). Each worker
  keeps up to 50 database connections and PostgreSQL allows 200, so the api and up to two workers fit as they are;
  for more, raise `max_connections` in `docker-compose.yml`.
- **Many bots**: each bot sends at most 25 messages a second (Telegram's limit), whatever the server. A bot whose
  people arrive faster than that answers them in turn.
- **Memory**: about 200 MB a host process under load, plus PostgreSQL.

## Still to learn on a real server

The fake Telegram answers from the same process; real calls cost TLS and network time on both sides, and the real
Telegram may slow a bot down (429) before 25 a second. The live test (handoff) and the first owners' installs will
tell. The numbers here are for gate traffic; deliveries of large albums and broadcasts weigh differently.
