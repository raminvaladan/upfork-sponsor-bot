using Npgsql;

namespace SponsorBot.Host.Features.Queue;

/// <summary>
/// Things exactly one worker may do at a time, such as polling a bot or sending its messages. A lease is held by
/// renewing it before it expires; a worker that dies simply stops renewing and another takes over.
/// </summary>
public sealed class LeaseStore(NpgsqlDataSource dataSource, TimeProvider clock)
{
    /// <summary>This process, as lease owner: the machine, the process and a random part for restarts.</summary>
    public string Owner { get; } = $"{Environment.MachineName}:{Environment.ProcessId}:{Guid.NewGuid().ToString("N")[..8]}";

    public static readonly TimeSpan DefaultTtl = TimeSpan.FromSeconds(30);

    /// <summary>Takes the lease if it's free or expired, or renews it if we already hold it.</summary>
    public async Task<bool> TryAcquireAsync(string name, TimeSpan ttl, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        await using var command = dataSource.CreateCommand("""
            INSERT INTO leases (name, owner, expires_at) VALUES (@name, @owner, @expires)
            ON CONFLICT (name) DO UPDATE SET owner = excluded.owner, expires_at = excluded.expires_at
            WHERE leases.owner = excluded.owner OR leases.expires_at < @now
            RETURNING owner
            """);
        command.Parameters.AddWithValue("name", name);
        command.Parameters.AddWithValue("owner", Owner);
        command.Parameters.AddWithValue("expires", now + ttl);
        command.Parameters.AddWithValue("now", now);
        return await command.ExecuteScalarAsync(ct) is string;
    }

    public async Task ReleaseAsync(string name)
    {
        await using var command = dataSource.CreateCommand("DELETE FROM leases WHERE name = @name AND owner = @owner");
        command.Parameters.AddWithValue("name", name);
        command.Parameters.AddWithValue("owner", Owner);
        await command.ExecuteNonQueryAsync();
    }

    public async Task<(string Owner, DateTimeOffset ExpiresAt)?> PeekAsync(string name, CancellationToken ct)
    {
        await using var command = dataSource.CreateCommand("SELECT owner, expires_at FROM leases WHERE name = @name");
        command.Parameters.AddWithValue("name", name);
        await using var reader = await command.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct)) return null;
        return (reader.GetString(0), reader.GetFieldValue<DateTimeOffset>(1));
    }
}
