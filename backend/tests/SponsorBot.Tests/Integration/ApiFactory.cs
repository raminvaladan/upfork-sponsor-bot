using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Time.Testing;
using Npgsql;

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

    private readonly string _database = $"sponsorbot_test_{Guid.NewGuid():N}";

    public FakeTimeProvider Clock { get; } = new(new DateTimeOffset(2026, 10, 9, 12, 0, 0, TimeSpan.Zero));

    private string Connection => new NpgsqlConnectionStringBuilder(AdminConnection) { Database = _database }.ToString();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.UseSetting("ConnectionStrings:Postgres", Connection);
        builder.UseSetting("RateLimits:SignInPerMinute", "1000");
        builder.ConfigureTestServices(services =>
        {
            services.RemoveAll<TimeProvider>();
            services.AddSingleton<TimeProvider>(Clock);
        });
    }

    public async Task InitializeAsync()
    {
        await using var connection = new NpgsqlConnection(AdminConnection);
        await connection.OpenAsync();
        await using var command = new NpgsqlCommand($"CREATE DATABASE \"{_database}\"", connection);
        await command.ExecuteNonQueryAsync();
    }

    async Task IAsyncLifetime.DisposeAsync()
    {
        await DisposeAsync();
        NpgsqlConnection.ClearAllPools();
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

    public async Task<HttpResponseMessage> SignInAsync(HttpClient client, string password = OwnerPassword,
        string email = OwnerEmail) =>
        await client.PostAsJsonAsync("/api/auth/sign-in", new { email, password, remember = true });
}
