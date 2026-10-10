using System.Collections.Concurrent;
using Npgsql;

namespace SponsorBot.Host.Features.Queue;

/// <summary>
/// Wakes workers the moment there is work, instead of making them poll: whoever writes to a queue calls pg_notify in
/// the same transaction, and every worker LISTENs. Waiters still wake on their own every second or two, so a missed
/// notification only costs a moment.
/// </summary>
public sealed class Signals(NpgsqlDataSource dataSource, ILogger<Signals> logger) : BackgroundService
{
    public const string Inbox = "sb_inbox";
    public const string Outbox = "sb_outbox";

    /// <summary>A payment came in to be checked: wakes this process's payment watcher (others look every few seconds).</summary>
    public const string Payments = "sb_payments";

    private readonly ConcurrentDictionary<string, SemaphoreSlim> _gates = new();

    /// <summary>The outbox channel for one bot: each bot's sender waits on its own.</summary>
    public static string OutboxFor(Guid botId) => $"{Outbox}:{botId:N}";

    /// <summary>Waits until <paramref name="name"/> is signalled or <paramref name="max"/> passes.</summary>
    public async Task WaitAsync(string name, TimeSpan max, CancellationToken ct)
    {
        try
        {
            await Gate(name).WaitAsync(max, ct);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
        }
    }

    public void Pulse(string name)
    {
        var gate = Gate(name);
        if (gate.CurrentCount != 0) return;
        try
        {
            gate.Release();
        }
        catch (SemaphoreFullException)
        {
        }
    }

    private SemaphoreSlim Gate(string name) => _gates.GetOrAdd(name, _ => new SemaphoreSlim(0, 1));

    /// <summary>Queues a notification; PostgreSQL delivers it when the current transaction commits.</summary>
    public static async Task NotifyAsync(NpgsqlConnection connection, string channel, string payload,
        CancellationToken ct, NpgsqlTransaction? transaction = null)
    {
        await using var command = new NpgsqlCommand("SELECT pg_notify(@channel, @payload)", connection, transaction);
        command.Parameters.AddWithValue("channel", channel);
        command.Parameters.AddWithValue("payload", payload);
        await command.ExecuteNonQueryAsync(ct);
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await using var connection = await dataSource.OpenConnectionAsync(stoppingToken);
                connection.Notification += (_, e) =>
                    Pulse(string.IsNullOrEmpty(e.Payload) ? e.Channel : $"{e.Channel}:{e.Payload}");
                await using (var listen = new NpgsqlCommand($"LISTEN {Inbox}; LISTEN {Outbox};", connection))
                    await listen.ExecuteNonQueryAsync(stoppingToken);

                // Anything written while we were connecting: let everyone look once.
                foreach (var name in _gates.Keys) Pulse(name);

                while (!stoppingToken.IsCancellationRequested) await connection.WaitAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Lost the LISTEN connection; reconnecting");
                await Task.Delay(TimeSpan.FromSeconds(2), stoppingToken);
            }
        }
    }
}
