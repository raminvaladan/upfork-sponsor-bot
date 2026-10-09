namespace SponsorBot.Host.Infrastructure;

/// <summary>
/// What this process does. <c>api</c> serves the panel's API and the Telegram webhooks, <c>worker</c> runs the bots and
/// the background jobs, <c>all</c> does both (small installs and development).
/// </summary>
public enum HostRole
{
    All,
    Api,
    Worker,
}

public static class HostRoles
{
    public static HostRole Parse(string? value) => value?.Trim().ToLowerInvariant() switch
    {
        null or "" or "all" => HostRole.All,
        "api" => HostRole.Api,
        "worker" => HostRole.Worker,
        _ => throw new InvalidOperationException($"Unknown role '{value}'. Use api, worker or all."),
    };

    public static bool ServesApi(this HostRole role) => role is HostRole.All or HostRole.Api;

    public static bool RunsWorker(this HostRole role) => role is HostRole.All or HostRole.Worker;
}
