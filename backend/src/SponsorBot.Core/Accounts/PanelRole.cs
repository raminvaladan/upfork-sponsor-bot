namespace SponsorBot.Core.Accounts;

/// <summary>What a panel user may do (see <see cref="Access"/>), each optionally limited to some bots.</summary>
public enum PanelRole
{
    Owner,
    Admin,
    Operator,
    Viewer,
}
