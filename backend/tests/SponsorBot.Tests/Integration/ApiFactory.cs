using System.Collections.Concurrent;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Time.Testing;
using Npgsql;
using SponsorBot.Data;
using SponsorBot.Telegram;
using SponsorBot.Telegram.Fake;
using SponsorBot.Tron;
using SponsorBot.Tron.Fake;

namespace SponsorBot.Tests.Integration;

/// <summary>
/// Runs the real host against a brand-new database on the development PostgreSQL (scripts/dev-db.ps1), dropped again
/// afterwards. Set SPONSORBOT_TEST_ADMIN_DB to point the tests at another server.
/// </summary>
public sealed class ApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    public static readonly string AdminConnection =
        Environment.GetEnvironmentVariable("SPONSORBOT_TEST_ADMIN_DB")
        ?? "Host=localhost;Port=5434;Username=postgres;Password=postgres;Database=postgres";

    private readonly string _database;
    private readonly bool _keep;

    public ApiFactory() : this(null, null, keep: false)
    {
    }

    /// <summary>
    /// A host on a database of this name, its clock starting at <paramref name="start"/>; with <paramref name="keep"/>
    /// the database outlives it (the public demo's data, DemoSeed).
    /// </summary>
    public ApiFactory(string? database, DateTimeOffset? start, bool keep)
    {
        _database = database ?? $"sponsorbot_test_{Guid.NewGuid():N}";
        _keep = keep;
        Clock = new FakeTimeProvider(start ?? new DateTimeOffset(2026, 10, 9, 12, 0, 0, TimeSpan.Zero));
    }

    public FakeTimeProvider Clock { get; }

    /// <summary>The Telegram this host talks to. Register bots on it, queue updates, read what was sent.</summary>
    public FakeTelegram Telegram { get; } = new();

    /// <summary>The TRON this host checks payments on. Make transfers on it; the host finds them as it would on TronGrid.</summary>
    public FakeTronGrid Tron { get; } = new();

    public const string PublicUrl = "https://panel.test";

    /// <summary>Settings of one test class's host, applied last.</summary>
    public Dictionary<string, string> Settings { get; } = [];

    /// <summary>Every log line the host writes, at every level, for checks such as "no secret is ever logged".</summary>
    public ConcurrentQueue<string> Logs { get; } = new();

    private string Connection => new NpgsqlConnectionStringBuilder(AdminConnection) { Database = _database }.ToString();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.UseSetting("ConnectionStrings:Postgres", Connection);
        builder.UseSetting("RateLimits:SignInPerMinute", "1000");
        // Tests run fast and from one address; RateLimitTests turns these down again where it checks them.
        builder.UseSetting("RateLimits:ApiPerMinute", "100000");
        builder.UseSetting("RateLimits:SensitivePerMinute", "1000");
        builder.UseSetting("RateLimits:JoinPerMinute", "1000");
        // The tests were written for one message at a time per bot; SendingTests turns parallel sending on.
        builder.UseSetting("Telegram:SendConcurrency", "1");
        foreach (var (key, value) in Settings) builder.UseSetting(key, value);
        builder.UseSetting("PublicUrl", PublicUrl);
        builder.UseSetting("Campaigns:Clock", "false");
        builder.UseSetting("AdShop:Clock", "false");
        builder.UseSetting("Statistics:Rollup", "false");
        builder.UseSetting("Broadcasts:Runner", "false");
        builder.ConfigureLogging(logging =>
        {
            logging.SetMinimumLevel(LogLevel.Trace);
            logging.AddFilter<SinkLoggerProvider>(null, LogLevel.Trace); // the sink sees everything, whatever appsettings says
            logging.AddProvider(new SinkLoggerProvider(Logs));
        });
        builder.ConfigureTestServices(services =>
        {
            services.RemoveAll<TimeProvider>();
            services.AddSingleton<TimeProvider>(Clock);
            services.AddHttpClient<TelegramApi>().ConfigurePrimaryHttpMessageHandler(() => Telegram);
            services.AddHttpClient<TronGridClient>().ConfigurePrimaryHttpMessageHandler(() => Tron);
            services.AddHttpClient<TrxPriceClient>().ConfigurePrimaryHttpMessageHandler(() => Tron);
        });
    }

    public async Task InitializeAsync()
    {
        await using var connection = new NpgsqlConnection(AdminConnection);
        await connection.OpenAsync();
        if (_keep)
        {
            await using var drop = new NpgsqlCommand($"DROP DATABASE IF EXISTS \"{_database}\" WITH (FORCE)", connection);
            await drop.ExecuteNonQueryAsync();
        }
        await using var command = new NpgsqlCommand($"CREATE DATABASE \"{_database}\"", connection);
        await command.ExecuteNonQueryAsync();
    }

    async Task IAsyncLifetime.DisposeAsync()
    {
        await DisposeAsync();
        NpgsqlConnection.ClearAllPools();
        if (_keep) return;
        await using var connection = new NpgsqlConnection(AdminConnection);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand($"DROP DATABASE IF EXISTS \"{_database}\" WITH (FORCE)", connection);
        await command.ExecuteNonQueryAsync();
    }

    public const string OwnerEmail = "owner@example.com";
    public const string OwnerPassword = "correct horse battery";

    /// <summary>Completes first-run setup and returns a client signed in as the owner.</summary>
    public async Task<HttpClient> SetUpAsync()
    {
        var client = CreateClient();
        var response = await client.PostAsJsonAsync("/api/setup", new
        {
            workspaceName = "Night Owl Media",
            timeZone = "Asia/Tehran",
            name = "Ramin",
            email = OwnerEmail,
            password = OwnerPassword,
        });
        response.EnsureSuccessStatusCode();
        return client;
    }

    /// <summary>Runs something against the database with a fresh context.</summary>
    public async Task<T> DbAsync<T>(Func<SponsorBotDbContext, Task<T>> query)
    {
        await using var scope = Services.CreateAsyncScope();
        return await query(scope.ServiceProvider.GetRequiredService<SponsorBotDbContext>());
    }

    /// <summary>Waits for background work (the workers run inside the test host) to make something true.</summary>
    public static async Task Eventually(Func<Task<bool>> condition, string what, int seconds = 15)
    {
        var until = DateTime.UtcNow.AddSeconds(seconds);
        while (DateTime.UtcNow < until)
        {
            if (await condition()) return;
            await Task.Delay(100);
        }
        throw new TimeoutException($"Waited {seconds}s for: {what}");
    }

    public async Task<HttpResponseMessage> SignInAsync(HttpClient client, string password = OwnerPassword,
        string email = OwnerEmail) =>
        await client.PostAsJsonAsync("/api/auth/sign-in", new { email, password, remember = true });
}

/// <summary>Collects formatted log lines (with exceptions) into a queue.</summary>
public sealed class SinkLoggerProvider(ConcurrentQueue<string> sink) : ILoggerProvider
{
    public ILogger CreateLogger(string categoryName) => new SinkLogger(categoryName, sink);

    public void Dispose()
    {
    }

    private sealed class SinkLogger(string category, ConcurrentQueue<string> sink) : ILogger
    {
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception,
            Func<TState, Exception?, string> formatter) =>
            sink.Enqueue($"{logLevel} {category}: {formatter(state, exception)} {exception}");
    }
}
