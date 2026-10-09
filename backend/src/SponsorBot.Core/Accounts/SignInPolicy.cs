namespace SponsorBot.Core.Accounts;

/// <summary>Locks an account for a while after repeated wrong passwords.</summary>
public static class SignInPolicy
{
    public const int MaxFailures = 8;

    public static readonly TimeSpan LockoutDuration = TimeSpan.FromMinutes(15);

    public static bool IsLocked(PanelUser user, DateTimeOffset now) =>
        user.LockedUntil is { } until && until > now;

    /// <summary>Counts a wrong password. Returns true when this failure locked the account.</summary>
    public static bool RegisterFailure(PanelUser user, DateTimeOffset now)
    {
        if (user.LockedUntil is { } until && until <= now)
        {
            // The last lockout ran out: start counting again.
            user.LockedUntil = null;
            user.FailedSignIns = 0;
        }

        user.FailedSignIns++;
        if (user.FailedSignIns < MaxFailures) return false;

        user.LockedUntil = now + LockoutDuration;
        user.FailedSignIns = 0;
        return true;
    }

    public static void RegisterSuccess(PanelUser user, DateTimeOffset now)
    {
        user.FailedSignIns = 0;
        user.LockedUntil = null;
        user.LastSignInAt = now;
    }
}
