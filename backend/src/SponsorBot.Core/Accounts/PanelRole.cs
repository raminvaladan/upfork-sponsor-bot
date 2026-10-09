namespace SponsorBot.Core.Accounts;

/// <summary>What a panel user may do. Phase 11 adds per-bot limits; until then everyone signed in is the owner or an admin.</summary>
public enum PanelRole
{
    Owner,
    Admin,
    Operator,
    Viewer,
}
