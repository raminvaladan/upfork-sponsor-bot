using System.Collections.Concurrent;
using SponsorBot.Core.Gating;
using SponsorBot.Telegram;

namespace SponsorBot.Host.Features.Gate;

public enum MemberState
{
    Joined,
    Missing,

    /// <summary>The bot couldn't tell (it isn't an admin there any more, say). The gate lets the visitor through.</summary>
    Unknown,
}

public sealed record MemberCheck(Channel Channel, MemberState State, string? Problem = null);

/// <summary>
/// Asks Telegram whether someone is in a gate's channels, all at once. "Joined" answers are remembered for a few
/// minutes in this worker's memory, and dropped as soon as a chat_member update says the person left; "not joined" is
/// never remembered, so "I've joined" always asks again.
/// </summary>
public sealed class Membership(TelegramApi api, TimeProvider clock, IConfiguration config)
{
    private readonly ConcurrentDictionary<(long Chat, long User), long> _joined = new();
    private int _sinceSweep;

    public TimeSpan CacheFor => TimeSpan.FromSeconds(Math.Clamp(config.GetValue("Gate:MemberCacheSeconds", 300), 0, 3600));

    /// <summary>
    /// Checks every channel at once. Telegram being unreachable (or busy) throws, so the update is tried again later
    /// rather than letting everyone through.
    /// </summary>
    public async Task<IReadOnlyList<MemberCheck>> CheckAsync(string token, IReadOnlyList<Channel> channels, long userId,
        CancellationToken ct) =>
        await Task.WhenAll(channels.Select(channel => CheckOneAsync(token, channel, userId, ct)));

    private async Task<MemberCheck> CheckOneAsync(string token, Channel channel, long userId, CancellationToken ct)
    {
        var now = clock.GetUtcNow().ToUnixTimeMilliseconds();
        if (_joined.TryGetValue((channel.ChatId, userId), out var until) && until > now)
            return new MemberCheck(channel, MemberState.Joined);

        try
        {
            var member = await api.GetChatMemberAsync(token, channel.ChatId, userId, ct);
            if (!GateRules.IsMember(member.Status, member.IsMember)) return new MemberCheck(channel, MemberState.Missing);
            Remember(channel.ChatId, userId);
            return new MemberCheck(channel, MemberState.Joined);
        }
        catch (TelegramException e) when (IsUnknownUser(e))
        {
            // Someone Telegram has never seen in that chat: not a member.
            return new MemberCheck(channel, MemberState.Missing);
        }
        catch (TelegramException e) when (!e.IsTransient && !e.IsUnauthorized)
        {
            return new MemberCheck(channel, MemberState.Unknown, e.Description);
        }
    }

    public void Remember(long chatId, long userId)
    {
        if (CacheFor <= TimeSpan.Zero) return;
        var now = clock.GetUtcNow().ToUnixTimeMilliseconds();
        _joined[(chatId, userId)] = now + (long)CacheFor.TotalMilliseconds;
        if (Interlocked.Increment(ref _sinceSweep) < 10_000) return;
        Interlocked.Exchange(ref _sinceSweep, 0);
        foreach (var (key, expires) in _joined)
            if (expires <= now) _joined.TryRemove(key, out _);
    }

    public void Forget(long chatId, long userId) => _joined.TryRemove((chatId, userId), out _);

    private static bool IsUnknownUser(TelegramException e) =>
        e.ErrorCode == 400 && (e.Description.Contains("user not found", StringComparison.OrdinalIgnoreCase) ||
                               e.Description.Contains("PARTICIPANT_ID_INVALID", StringComparison.OrdinalIgnoreCase));

    /// <summary>What a failed check says about the channel itself: the bot was removed, or lost its admin rights.</summary>
    public static ChannelHealth HealthAfter(string problem) =>
        problem.Contains("chat not found", StringComparison.OrdinalIgnoreCase) ||
        problem.Contains("kicked", StringComparison.OrdinalIgnoreCase) ||
        problem.Contains("not a member", StringComparison.OrdinalIgnoreCase)
            ? ChannelHealth.Gone
            : ChannelHealth.NotAdmin;
}
