using System.Diagnostics;
using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.DataProtection;
using Npgsql;
using SponsorBot.Telegram.Fake;

// The load test (docs/load-test.md). It talks to a running Sponsor Bot the way Telegram and the owner would: the panel's
// API to set up bots, gate channels and content, then each bot's webhook with made-up people opening content links,
// at a steady rate. What happened is read back from the database: how fast updates were taken in and handled, how long
// people waited for the bot's answer, and how many messages each bot sent a second.
//
//   setup  --api URL --db CONNECTION --keys DIR --bots N
//   run    --api URL --db CONNECTION --keys DIR --rate PER_SECOND --seconds S [--returning 0.2] [--label TEXT] [--out FILE]
//
// Only for hosts on the fake Telegram: real bots would try to message people who don't exist.

var options = Options.Parse(args);
try
{
    return options.Command switch
    {
        "setup" => await LoadTest.SetupAsync(options),
        "run" => await LoadTest.RunAsync(options),
        _ => Usage(),
    };
}
catch (Exception ex)
{
    Console.Error.WriteLine($"Load test failed: {ex.Message}");
    return 1;
}

static int Usage()
{
    Console.Error.WriteLine("Usage: SponsorBot.LoadTest setup|run --api URL --db CONNECTION --keys DIR [--bots N] [--rate N] [--seconds N]");
    return 2;
}

internal sealed record Options(string Command, string Api, string Db, string Keys, int Bots, int Rate, int Seconds,
    double Returning, string Label, string? Out, int Drain)
{
    public static Options Parse(string[] args)
    {
        var map = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        for (var i = 1; i + 1 < args.Length; i += 2) map[args[i].TrimStart('-')] = args[i + 1];
        string Get(string key, string fallback) => map.TryGetValue(key, out var value) ? value : fallback;
        return new Options(
            args.Length > 0 ? args[0] : "",
            Get("api", "http://localhost:5490").TrimEnd('/'),
            Get("db", "Host=localhost;Port=5434;Database=sponsorbot_load;Username=sponsorbot;Password=sponsorbot_dev"),
            Get("keys", "keys"),
            int.Parse(Get("bots", "10"), CultureInfo.InvariantCulture),
            int.Parse(Get("rate", "200"), CultureInfo.InvariantCulture),
            int.Parse(Get("seconds", "60"), CultureInfo.InvariantCulture),
            double.Parse(Get("returning", "0.2"), CultureInfo.InvariantCulture),
            Get("label", ""),
            map.GetValueOrDefault("out"),
            int.Parse(Get("drain", "300"), CultureInfo.InvariantCulture));
    }
}

internal sealed record LoadBot(Guid Id, string Username, string Secret, string Code);

internal static class LoadTest
{
    private const string Owner = "load@example.test";
    private const string Password = "load test password";
    private const long Uploader = 6_900_000_001;

    /// <summary>The bots' Telegram ids: the fake takes any well-formed token and names the bot after its id.</summary>
    private static long BotTelegramId(int n) => 7_100_000_000 + n;

    private static string Token(int n) => $"{BotTelegramId(n)}:LoadTestToken{n:D6}xxxxxxxxxxxxxxxxxxxxx";

    public static string ChannelName(int n, char which) => $"load_{which}_{n}";

    public static async Task<int> SetupAsync(Options o)
    {
        using var http = new HttpClient(new HttpClientHandler { UseCookies = true, CookieContainer = new CookieContainer() })
        {
            BaseAddress = new Uri(o.Api),
        };
        var status = await http.GetFromJsonAsync<JsonElement>("/api/setup");
        if (status.GetProperty("needsSetup").GetBoolean())
            await Ok(await http.PostAsJsonAsync("/api/setup",
                new { workspaceName = "Load test", timeZone = "UTC", name = "Load", email = Owner, password = Password }));
        else
            await Ok(await http.PostAsJsonAsync("/api/auth/sign-in", new { email = Owner, password = Password, remember = true }));

        var list = await http.GetFromJsonAsync<JsonElement>("/api/bots");
        if (!list.GetProperty("webhookAvailable").GetBoolean())
            throw new InvalidOperationException("The host has no PublicUrl, so bots can't use webhooks. Start it with PublicUrl set.");
        var known = list.GetProperty("bots").EnumerateArray().Select(b => b.GetProperty("telegramId").GetInt64()).ToHashSet();

        for (var n = 1; n <= o.Bots; n++)
        {
            if (known.Contains(BotTelegramId(n))) continue;
            var bot = await Ok(await http.PostAsJsonAsync("/api/bots", new { token = Token(n), mode = "webhook" }));
            var id = bot.GetProperty("id").GetGuid();
            foreach (var which in new[] { 'a', 'b' })
                await Ok(await http.PostAsJsonAsync("/api/channels", new { query = "@" + ChannelName(n, which), bots = new[] { id } }));
            Console.WriteLine($"bot {n}: {id}");
        }

        // A piece of content per bot, uploaded the way an uploader does it: the invite link, then a video.
        var bots = await BotsAsync(o, withContent: false);
        using var hooks = new HttpClient { BaseAddress = new Uri(o.Api) };
        await using var db = NpgsqlDataSource.Create(o.Db);
        var updateId = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() * 1000;
        foreach (var bot in bots.Where(b => b.Code == ""))
        {
            var invite = await Ok(await http.PostAsync($"/api/bots/{bot.Id}/uploaders/invite", null));
            await PostAsync(hooks, bot, Updates.Start(Uploader, "Uploader", payload: "up_" + invite.GetProperty("code").GetString()), ++updateId);
            await WaitAsync(db, "SELECT count(*) FROM uploaders WHERE bot_id = @bot", bot.Id, "the uploader");
            await PostAsync(hooks, bot, Updates.File(Uploader, "Uploader", "video", $"LOADVID{bot.Username}", "A film", fileName: "film.mp4"), ++updateId);
            await WaitAsync(db, "SELECT count(*) FROM contents WHERE bot_id = @bot", bot.Id, "the content");
        }
        Console.WriteLine($"{(await BotsAsync(o, withContent: true)).Count} bots ready, each with two gate channels and a piece of content.");
        return 0;
    }

    public static async Task<int> RunAsync(Options o)
    {
        var bots = await BotsAsync(o, withContent: true);
        if (bots.Count == 0) throw new InvalidOperationException("No bots: run setup first.");

        var total = o.Rate * o.Seconds;
        var started = new long[total];
        var latency = new double[total];
        var codes = new int[total];
        var handler = new SocketsHttpHandler { MaxConnectionsPerServer = 512, PooledConnectionLifetime = TimeSpan.FromMinutes(10) };
        using var http = new HttpClient(handler) { BaseAddress = new Uri(o.Api), Timeout = TimeSpan.FromSeconds(30) };

        // Unique per run: Telegram never repeats an update id, and new people are new.
        var runId = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        var updateBase = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() * 1000;
        var userBase = 100_000_000_000 + runId % 1_000_000 * 1_000_000;
        var random = new Random(42);
        var people = bots.Select(_ => new List<long>()).ToArray();
        var plan = new (int Bot, long User)[total];
        for (var i = 0; i < total; i++)
        {
            var b = i % bots.Count;
            var returning = people[b].Count > 0 && random.NextDouble() < o.Returning;
            var user = returning ? people[b][random.Next(people[b].Count)] : userBase + i;
            if (!returning) people[b].Add(user);
            plan[i] = (b, user);
        }

        Console.WriteLine($"Sending {total:N0} updates to {bots.Count} bots at {o.Rate}/s for {o.Seconds}s…");
        var from = DateTimeOffset.UtcNow;
        var clock = Stopwatch.StartNew();
        var inFlight = new List<Task>(total);
        for (var i = 0; i < total; i++)
        {
            var due = TimeSpan.FromSeconds((double)i / o.Rate);
            var wait = due - clock.Elapsed;
            if (wait > TimeSpan.FromMilliseconds(1)) await Task.Delay(wait);
            var index = i;
            inFlight.Add(Task.Run(async () =>
            {
                var (b, user) = plan[index];
                var bot = bots[b];
                started[index] = clock.ElapsedTicks;
                var watch = Stopwatch.StartNew();
                try
                {
                    var response = await PostAsync(http, bot, Updates.Start(user, "Visitor", payload: bot.Code), updateBase + index);
                    codes[index] = (int)response;
                }
                catch (Exception)
                {
                    codes[index] = -1;
                }
                latency[index] = watch.Elapsed.TotalMilliseconds;
            }));
        }
        await Task.WhenAll(inFlight);
        var sentFor = clock.Elapsed;
        var to = DateTimeOffset.UtcNow;
        Console.WriteLine($"Sent in {sentFor.TotalSeconds:F1}s. Waiting for the bots to catch up…");

        await using var db = NpgsqlDataSource.Create(o.Db);
        var ids = bots.Select(b => b.Id).ToArray();
        var drained = await DrainAsync(db, ids, from, TimeSpan.FromSeconds(o.Drain));

        var report = await ReportAsync(db, ids, from, to, o, total, codes, latency, sentFor, drained);
        Console.WriteLine();
        Console.WriteLine(report.Markdown);
        if (o.Out is { } path)
            await File.AppendAllTextAsync(path, JsonSerializer.Serialize(report.Numbers) + Environment.NewLine);
        return 0;
    }

    private static async Task<HttpStatusCode> PostAsync(HttpClient http, LoadBot bot, JsonObject update, long updateId)
    {
        update["update_id"] = updateId;
        using var request = new HttpRequestMessage(HttpMethod.Post, $"/tg/{bot.Id:N}")
        {
            Content = new StringContent(update.ToJsonString(), Encoding.UTF8, "application/json"),
        };
        request.Headers.Add("X-Telegram-Bot-Api-Secret-Token", bot.Secret);
        using var response = await http.SendAsync(request);
        return response.StatusCode;
    }

    /// <summary>The load bots with their webhook secrets (decrypted with the host's key ring) and a content code each.</summary>
    private static async Task<List<LoadBot>> BotsAsync(Options o, bool withContent)
    {
        var protector = DataProtectionProvider
            .Create(new DirectoryInfo(o.Keys), b => b.SetApplicationName("SponsorBot"))
            .CreateProtector("SponsorBot.Bots.v1");
        await using var db = NpgsqlDataSource.Create(o.Db);
        await using var command = db.CreateCommand("""
            SELECT b.id, b.username, b.webhook_secret_protected,
                   coalesce((SELECT c.code FROM contents c WHERE c.bot_id = b.id ORDER BY c.created_at LIMIT 1), '')
            FROM bots b WHERE b.telegram_id BETWEEN 7100000001 AND 7100009999 ORDER BY b.telegram_id
            """);
        var bots = new List<LoadBot>();
        await using var reader = await command.ExecuteReaderAsync();
        while (await reader.ReadAsync())
            bots.Add(new LoadBot(reader.GetGuid(0), reader.GetString(1), protector.Unprotect(reader.GetString(2)), reader.GetString(3)));
        return withContent ? bots.Where(b => b.Code != "").ToList() : bots;
    }

    private static async Task WaitAsync(NpgsqlDataSource db, string sql, Guid bot, string what)
    {
        var until = DateTime.UtcNow.AddSeconds(30);
        while (DateTime.UtcNow < until)
        {
            await using var command = db.CreateCommand(sql);
            command.Parameters.AddWithValue("bot", bot);
            if ((long)(await command.ExecuteScalarAsync())! > 0) return;
            await Task.Delay(200);
        }
        throw new TimeoutException($"Waited 30s for {what} of bot {bot}: is a worker running?");
    }

    /// <summary>Waits until every update from the run is handled and every message it queued is sent.</summary>
    private static async Task<TimeSpan?> DrainAsync(NpgsqlDataSource db, Guid[] bots, DateTimeOffset from, TimeSpan max)
    {
        var watch = Stopwatch.StartNew();
        while (watch.Elapsed < max)
        {
            await using var command = db.CreateCommand("""
                SELECT (SELECT count(*) FROM inbox WHERE bot_id = ANY(@bots) AND received_at >= @from AND status IN ('Pending', 'Processing'))
                     + (SELECT count(*) FROM outbox WHERE bot_id = ANY(@bots) AND created_at >= @from AND status = 'Pending')
                """);
            command.Parameters.AddWithValue("bots", bots);
            command.Parameters.AddWithValue("from", from);
            if ((long)(await command.ExecuteScalarAsync())! == 0) return watch.Elapsed;
            await Task.Delay(500);
        }
        return null;
    }

    private sealed record Report(string Markdown, Dictionary<string, object?> Numbers);

    private static async Task<Report> ReportAsync(NpgsqlDataSource db, Guid[] bots, DateTimeOffset from, DateTimeOffset to,
        Options o, int total, int[] codes, double[] latency, TimeSpan sentFor, TimeSpan? drained)
    {
        async Task<T> One<T>(string sql)
        {
            await using var command = db.CreateCommand(sql);
            command.Parameters.AddWithValue("bots", bots);
            command.Parameters.AddWithValue("from", from);
            command.Parameters.AddWithValue("to", to.AddSeconds(5));
            return (T)(await command.ExecuteScalarAsync())!;
        }

        async Task<double[]> Percentiles(string sql)
        {
            await using var command = db.CreateCommand(sql);
            command.Parameters.AddWithValue("bots", bots);
            command.Parameters.AddWithValue("from", from);
            command.Parameters.AddWithValue("to", to.AddSeconds(5));
            var value = await command.ExecuteScalarAsync();
            return value is double[] numbers ? numbers : [double.NaN, double.NaN, double.NaN];
        }

        var accepted = codes.Count(c => c == 200);
        var sorted = latency.Order().ToArray();
        double P(double[] values, double q) => values.Length == 0 ? double.NaN : values[(int)Math.Min(values.Length - 1, q * values.Length)];

        var received = await One<long>("SELECT count(*) FROM inbox WHERE bot_id = ANY(@bots) AND received_at >= @from AND received_at < @to");
        var done = await One<long>("SELECT count(*) FROM inbox WHERE bot_id = ANY(@bots) AND received_at >= @from AND received_at < @to AND status = 'Done'");
        var dead = await One<long>("SELECT count(*) FROM inbox WHERE bot_id = ANY(@bots) AND received_at >= @from AND received_at < @to AND status = 'Dead'");
        var handledPeak = await One<long>("""
            SELECT coalesce(max(n), 0) FROM (SELECT count(*) n FROM inbox WHERE bot_id = ANY(@bots) AND received_at >= @from
            AND received_at < @to AND processed_at IS NOT NULL GROUP BY date_trunc('second', processed_at)) x
            """);
        var handledSpan = await One<double>("""
            SELECT coalesce(extract(epoch FROM max(processed_at) - min(processed_at))::float8, 0) FROM inbox
            WHERE bot_id = ANY(@bots) AND received_at >= @from AND received_at < @to AND processed_at IS NOT NULL
            """);
        var lag = await Percentiles("""
            SELECT percentile_cont(ARRAY[0.5, 0.95, 0.99]) WITHIN GROUP (ORDER BY extract(epoch FROM processed_at - received_at) * 1000)
            FROM inbox WHERE bot_id = ANY(@bots) AND received_at >= @from AND received_at < @to AND processed_at IS NOT NULL
            """);
        var reply = await Percentiles("""
            SELECT percentile_cont(ARRAY[0.5, 0.95, 0.99]) WITHIN GROUP (ORDER BY extract(epoch FROM r.sent_at - r.received_at) * 1000)
            FROM (
                SELECT DISTINCT ON (i.id) i.received_at, o.sent_at
                FROM inbox i
                JOIN outbox o ON o.bot_id = i.bot_id AND o.chat_id = i.chat_key AND o.created_at >= i.received_at
                WHERE i.bot_id = ANY(@bots) AND i.received_at >= @from AND i.received_at < @to AND o.sent_at IS NOT NULL
                ORDER BY i.id, o.id
            ) r
            """);
        var messages = await One<long>("SELECT count(*) FROM outbox WHERE bot_id = ANY(@bots) AND created_at >= @from");
        var failed = await One<long>("SELECT count(*) FROM outbox WHERE bot_id = ANY(@bots) AND created_at >= @from AND status = 'Failed'");
        var perBotPeak = await One<long>("""
            SELECT coalesce(max(n), 0) FROM (SELECT count(*) n FROM outbox WHERE bot_id = ANY(@bots) AND sent_at >= @from
            AND method <> 'answerCallbackQuery' GROUP BY bot_id, date_trunc('second', sent_at)) x
            """);
        var sendSpan = await One<double>("""
            SELECT coalesce(extract(epoch FROM max(sent_at) - min(sent_at))::float8, 0) FROM outbox
            WHERE bot_id = ANY(@bots) AND sent_at >= @from
            """);

        var numbers = new Dictionary<string, object?>
        {
            ["label"] = o.Label, ["at"] = from, ["bots"] = bots.Length, ["rate"] = o.Rate, ["seconds"] = o.Seconds,
            ["sent"] = total, ["accepted"] = accepted, ["sendSeconds"] = Math.Round(sentFor.TotalSeconds, 1),
            ["httpP50"] = Math.Round(P(sorted, 0.5), 1), ["httpP99"] = Math.Round(P(sorted, 0.99), 1),
            ["received"] = received, ["done"] = done, ["dead"] = dead,
            ["handledPerSecond"] = handledSpan > 0 ? Math.Round(done / handledSpan, 1) : null, ["handledPeak"] = handledPeak,
            ["lagP50"] = Math.Round(lag[0]), ["lagP95"] = Math.Round(lag[1]), ["lagP99"] = Math.Round(lag[2]),
            ["replyP50"] = Math.Round(reply[0]), ["replyP95"] = Math.Round(reply[1]), ["replyP99"] = Math.Round(reply[2]),
            ["messages"] = messages, ["messagesFailed"] = failed,
            ["sentPerSecond"] = sendSpan > 0 ? Math.Round(messages / sendSpan, 1) : null, ["perBotPeak"] = perBotPeak,
            ["drainedAfter"] = drained is { } d ? Math.Round(d.TotalSeconds, 1) : null,
        };

        var md = new StringBuilder();
        md.AppendLine($"Load test{(o.Label == "" ? "" : $": {o.Label}")} ({from:yyyy-MM-dd HH:mm} UTC)");
        md.AppendLine();
        md.AppendLine("| | |");
        md.AppendLine("| --- | --- |");
        md.AppendLine($"| Offered | {total:N0} updates to {bots.Length} bots, {o.Rate}/s for {o.Seconds}s (sent in {sentFor.TotalSeconds:F1}s) |");
        md.AppendLine($"| Webhook answers | {accepted:N0} × 200; p50 {P(sorted, 0.5):F1} ms, p99 {P(sorted, 0.99):F1} ms |");
        md.AppendLine($"| Handled | {done:N0} of {received:N0} ({dead} dead); {numbers["handledPerSecond"]}/s on average, peak {handledPeak}/s |");
        md.AppendLine($"| Wait before handling | p50 {lag[0]:F0} ms, p95 {lag[1]:F0} ms, p99 {lag[2]:F0} ms |");
        md.AppendLine($"| Until the bot's answer was sent | p50 {reply[0]:F0} ms, p95 {reply[1]:F0} ms, p99 {reply[2]:F0} ms |");
        md.AppendLine($"| Messages sent | {messages:N0} ({failed} failed), {numbers["sentPerSecond"]}/s; busiest bot-second {perBotPeak} |");
        md.AppendLine($"| All caught up | {(drained is { } x ? $"{x.TotalSeconds:F1}s after the last update" : "NOT within the drain limit")} |");
        return new Report(md.ToString(), numbers);
    }

    private static async Task<JsonElement> Ok(HttpResponseMessage response)
    {
        var body = await response.Content.ReadAsStringAsync();
        if (!response.IsSuccessStatusCode)
            throw new InvalidOperationException($"{response.RequestMessage?.Method} {response.RequestMessage?.RequestUri?.AbsolutePath}: {(int)response.StatusCode} {body}");
        return body.Length == 0 ? default : JsonDocument.Parse(body).RootElement.Clone();
    }
}
