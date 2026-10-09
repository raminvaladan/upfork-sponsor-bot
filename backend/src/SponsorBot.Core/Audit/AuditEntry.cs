namespace SponsorBot.Core.Audit;

/// <summary>One change someone made in the panel. Phase 11 adds the page that lists them.</summary>
public sealed class AuditEntry
{
    public long Id { get; set; }

    public DateTimeOffset At { get; set; }

    public Guid? UserId { get; set; }

    /// <summary>Dotted verb, e.g. "auth.sign-in" or "workspace.update".</summary>
    public required string Action { get; set; }

    public string? Target { get; set; }

    /// <summary>JSON with whatever details help later; never secrets.</summary>
    public string? Data { get; set; }

    public string? Ip { get; set; }
}
