using SponsorBot.Core.Accounts;
using SponsorBot.Core.Workspace;
using SponsorBot.Data;
using SponsorBot.Host.Infrastructure;

namespace SponsorBot.Tests.Unit;

public class SignInPolicyTests
{
    private static readonly DateTimeOffset Now = new(2026, 10, 9, 12, 0, 0, TimeSpan.Zero);

    private static PanelUser NewUser() => new()
    {
        Email = "a@b.co", NormalizedEmail = "A@B.CO", Name = "A", PasswordHash = "x",
    };

    [Fact]
    public void Locks_after_the_maximum_number_of_failures()
    {
        var user = NewUser();
        for (var i = 1; i < SignInPolicy.MaxFailures; i++)
            SignInPolicy.RegisterFailure(user, Now).ShouldBeFalse();

        SignInPolicy.RegisterFailure(user, Now).ShouldBeTrue();
        SignInPolicy.IsLocked(user, Now).ShouldBeTrue();
        SignInPolicy.IsLocked(user, Now + SignInPolicy.LockoutDuration).ShouldBeFalse();
    }

    [Fact]
    public void An_expired_lockout_starts_the_count_again()
    {
        var user = NewUser();
        for (var i = 0; i < SignInPolicy.MaxFailures; i++) SignInPolicy.RegisterFailure(user, Now);

        var later = Now + SignInPolicy.LockoutDuration + TimeSpan.FromSeconds(1);
        SignInPolicy.RegisterFailure(user, later).ShouldBeFalse();
        user.FailedSignIns.ShouldBe(1);
        SignInPolicy.IsLocked(user, later).ShouldBeFalse();
    }

    [Fact]
    public void Success_clears_failures_and_stamps_the_time()
    {
        var user = NewUser();
        SignInPolicy.RegisterFailure(user, Now);
        SignInPolicy.RegisterSuccess(user, Now);
        user.FailedSignIns.ShouldBe(0);
        user.LastSignInAt.ShouldBe(Now);
    }
}

public class PasswordRulesTests
{
    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("short")]
    [InlineData("aaaaaaaaaaaa")]
    public void Refuses_weak_passwords(string? password) => PasswordRules.Check(password).ShouldNotBeNull();

    [Fact]
    public void Refuses_the_email_as_password() =>
        PasswordRules.Check("owner@example.com", "Owner@Example.com").ShouldNotBeNull();

    [Fact]
    public void Accepts_a_reasonable_password() => PasswordRules.Check("correct horse battery").ShouldBeNull();
}

public class EmailRulesTests
{
    [Theory]
    [InlineData("owner@example.com")]
    [InlineData("  first.last+tag@sub.example.org ")]
    public void Accepts_addresses(string email) => EmailRules.Check(email).ShouldBeNull();

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("not an address")]
    [InlineData("Name <owner@example.com>")]
    [InlineData("owner@localhost")]
    public void Refuses_non_addresses(string? email) => EmailRules.Check(email).ShouldNotBeNull();
}

public class TimeZonesTests
{
    [Theory]
    [InlineData("UTC")]
    [InlineData("Asia/Tehran")]
    [InlineData("Europe/London")]
    [InlineData("America/New_York")]
    public void Accepts_iana_ids(string id) => TimeZones.IsValid(id).ShouldBeTrue();

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("Mars/Olympus")]
    [InlineData("Iran Standard Time")]
    public void Refuses_others(string? id) => TimeZones.IsValid(id).ShouldBeFalse();
}

public class NamingTests
{
    [Theory]
    [InlineData("Id", "id")]
    [InlineData("NormalizedEmail", "normalized_email")]
    [InlineData("FailedSignIns", "failed_sign_ins")]
    [InlineData("PK_PanelUsers", "pk_panel_users")]
    [InlineData("IX_AuditLog_UserId_At", "ix_audit_log_user_id_at")]
    [InlineData("TronTxId", "tron_tx_id")]
    public void Converts_to_snake_case(string input, string expected) => SnakeCase.Convert(input).ShouldBe(expected);

    [Theory]
    [InlineData(null, HostRole.All)]
    [InlineData("all", HostRole.All)]
    [InlineData("API", HostRole.Api)]
    [InlineData(" worker ", HostRole.Worker)]
    public void Parses_host_roles(string? value, HostRole expected) => HostRoles.Parse(value).ShouldBe(expected);

    [Fact]
    public void Refuses_unknown_roles() => Should.Throw<InvalidOperationException>(() => HostRoles.Parse("web"));
}
