using System.Collections.Concurrent;
using System.Text;
using Npgsql;

namespace SponsorBot.Host.Features.Queue;

/// <summary>
/// Sends the pg_notify wake-ups for the queues, gathered: every notification asked for within a few milliseconds goes
/// out in one statement, once each. PostgreSQL commits notifying transactions one at a time (they hold a lock on the
/// notification queue while their commit reaches the disk), so a notification per update capped the whole install at
/// a few hundred updates a second (docs/load-test.md). Waiters in this process are woken at once; other processes
/// hear it through their LISTEN connection (<see cref="Signals"/>). Ask only after the rows are committed.
/// </summary>
public sealed class Notifier(NpgsqlDataSource dataSource, Signals signals, ILogger<Notifier> logger) : BackgroundService
{
    /// <summary>How long notifications are gathered before they go out together.</summary>
    public static readonly TimeSpan Window = TimeSpan.FromMilliseconds(5);

    private readonly ConcurrentDictionary<(string Channel, string Payload), byte> _pending = new();
    private readonly SemaphoreSlim _wake = new(0, 1);

    /// <summary>Wakes whoever waits on <paramref name="channel"/> (and <paramref name="payload"/>, a bot's outbox).</summary>
    public void Notify(string channel, string payload = "")
    {
        signals.Pulse(payload.Length == 0 ? channel : $"{channel}:{payload}");
        _pending.TryAdd((channel, payload), 0);
        if (_wake.CurrentCount != 0) return;
        try
        {
            _wake.Release();
        }
        catch (SemaphoreFullException)
        {
        }
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await _wake.WaitAsync(stoppingToken);
                await Task.Delay(Window, stoppingToken);
                await SendAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                await SendAsync(CancellationToken.None);
                return;
            }
            catch (Exception ex)
            {
                // The waiters look on their own every second or two anyway.
                logger.LogWarning(ex, "Couldn't send queue notifications; they'll be noticed by polling");
            }
        }
    }

    private async Task SendAsync(CancellationToken ct)
    {
        var batch = new List<(string Channel, string Payload)>();
        foreach (var key in _pending.Keys)
            if (_pending.TryRemove(key, out _)) batch.Add(key);
        if (batch.Count == 0) return;

        var sql = new StringBuilder("SELECT ");
        await using var command = dataSource.CreateCommand();
        for (var i = 0; i < batch.Count; i++)
        {
            if (i > 0) sql.Append(", ");
            sql.Append($"pg_notify(@c{i}, @p{i})");
            command.Parameters.AddWithValue($"c{i}", batch[i].Channel);
            command.Parameters.AddWithValue($"p{i}", batch[i].Payload);
        }
        command.CommandText = sql.ToString();
        await command.ExecuteNonQueryAsync(ct);
    }
}
