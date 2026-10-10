using Npgsql;

namespace SponsorBot.Host.Infrastructure;

/// <summary>
/// What the host adds to the connection string unless it says otherwise (measured in docs/load-test.md):
/// <list type="bullet">
/// <item>at most 50 connections a process, so an api and a worker stay well inside PostgreSQL's limit (docker compose
/// raises it to 200);</item>
/// <item>statements prepared once they repeat, which spares PostgreSQL parsing and planning the same queries all day
/// (about a third of its CPU under load).</item>
/// </list>
/// </summary>
public static class DatabaseConnection
{
    public const int MaxPoolSize = 50;
    public const int MaxAutoPrepare = 64;

    public static string WithDefaults(string connectionString)
    {
        var given = new NpgsqlConnectionStringBuilder(connectionString);
        var builder = new NpgsqlConnectionStringBuilder(connectionString);
        if (!Mentions(connectionString, "Pool Size")) builder.MaxPoolSize = MaxPoolSize;
        if (!Mentions(connectionString, "Auto Prepare")) builder.MaxAutoPrepare = MaxAutoPrepare;
        return given.ConnectionString == builder.ConnectionString ? connectionString : builder.ConnectionString;
    }

    private static bool Mentions(string connectionString, string setting) =>
        connectionString.Replace(" ", "", StringComparison.Ordinal)
            .Contains(setting.Replace(" ", "", StringComparison.Ordinal), StringComparison.OrdinalIgnoreCase);
}
