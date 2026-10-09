namespace SponsorBot.Core.Workspace;

/// <summary>A JSON value stored under a key: workspace settings, worker heartbeat, and later the payment settings.</summary>
public sealed class AppSetting
{
    public required string Key { get; set; }

    public required string Value { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }
}
