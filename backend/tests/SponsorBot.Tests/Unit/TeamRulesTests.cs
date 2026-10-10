using System.Text;
using SponsorBot.Core.Accounts;

namespace SponsorBot.Tests.Unit;

/// <summary>Phase 11: authenticator codes (RFC 6238), recovery codes, and who may manage whom.</summary>
public class TotpTests
{
    // RFC 6238's SHA-1 test key, "12345678901234567890".
    private static readonly byte[] Key = Encoding.ASCII.GetBytes("12345678901234567890");

    [Theory]
    [InlineData(59, "287082")]
    [InlineData(1111111109, "081804")]
    [InlineData(1234567890, "005924")]
    [InlineData(2000000000, "279037")]
    public void Codes_match_the_rfc_test_vectors(long unixSeconds, string code) =>
        Totp.CodeAt(Key, Totp.StepAt(DateTimeOffset.FromUnixTimeSeconds(unixSeconds))).ShouldBe(code);

    [Fact]
    public void The_key_reads_as_rfc_4648_base32() =>
        Totp.Base32(Key).ShouldBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");

    [Fact]
    public void A_code_from_one_step_either_side_counts_but_not_two()
    {
        var now = DateTimeOffset.FromUnixTimeSeconds(1111111109);
        var step = Totp.StepAt(now);
        Totp.Match(Key, Totp.CodeAt(Key, step - 1), now, null).ShouldBe(step - 1);
        Totp.Match(Key, Totp.CodeAt(Key, step + 1), now, null).ShouldBe(step + 1);
        Totp.Match(Key, Totp.CodeAt(Key, step - 2), now, null).ShouldBeNull();
    }

    [Fact]
    public void A_used_step_and_the_ones_before_it_dont_count_again()
    {
        var now = DateTimeOffset.FromUnixTimeSeconds(1111111109);
        var step = Totp.StepAt(now);
        Totp.Match(Key, Totp.CodeAt(Key, step), now, step).ShouldBeNull();
        Totp.Match(Key, Totp.CodeAt(Key, step - 1), now, step - 1).ShouldBeNull();
        Totp.Match(Key, Totp.CodeAt(Key, step + 1), now, step).ShouldBe(step + 1);
    }

    [Theory]
    [InlineData("081804", "081804")]
    [InlineData(" 081 804 ", "081804")]
    [InlineData("081-804", "081804")]
    [InlineData("۰۸۱۸۰۴", "081804")]
    [InlineData("٠٨١٨٠٤", "081804")]
    [InlineData("08180", null)]
    [InlineData("0818045", null)]
    [InlineData("08180a", null)]
    [InlineData(null, null)]
    public void Typed_codes_are_read_in_any_digits(string? typed, string? digits) =>
        Totp.Normalize(typed).ShouldBe(digits);
}

public class RecoveryCodeTests
{
    [Fact]
    public void New_codes_are_ten_characters_in_two_halves_without_look_alikes()
    {
        for (var i = 0; i < 200; i++)
        {
            var code = RecoveryCodes.New();
            code.Length.ShouldBe(11);
            code[5].ShouldBe('-');
            code.Replace("-", "").ShouldNotContain('0');
            code.Replace("-", "").ShouldNotContain('1');
            code.Replace("-", "").ShouldNotContain('l');
            code.Replace("-", "").ShouldNotContain('o');
            RecoveryCodes.Normalize(code).ShouldBe(code.Replace("-", ""));
        }
    }

    [Theory]
    [InlineData("abcde-23456", "abcde23456")]
    [InlineData("ABCDE 23456", "abcde23456")]
    [InlineData("abcde-۲۳۴۵۶", "abcde23456")]
    [InlineData("abcde-2345", null)]
    [InlineData("abcde-1234o", null)]
    public void Typed_codes_are_read_loosely(string typed, string? normalized) =>
        RecoveryCodes.Normalize(typed).ShouldBe(normalized);
}

public class AccessTests
{
    [Theory]
    [InlineData(PanelRole.Owner, PanelRole.Owner, false)]
    [InlineData(PanelRole.Owner, PanelRole.Admin, true)]
    [InlineData(PanelRole.Owner, PanelRole.Operator, true)]
    [InlineData(PanelRole.Owner, PanelRole.Viewer, true)]
    [InlineData(PanelRole.Admin, PanelRole.Owner, false)]
    [InlineData(PanelRole.Admin, PanelRole.Admin, false)]
    [InlineData(PanelRole.Admin, PanelRole.Operator, true)]
    [InlineData(PanelRole.Admin, PanelRole.Viewer, true)]
    [InlineData(PanelRole.Operator, PanelRole.Viewer, false)]
    [InlineData(PanelRole.Viewer, PanelRole.Viewer, false)]
    public void Owners_manage_everyone_else_and_admins_manage_operators_and_viewers(PanelRole actor, PanelRole role, bool can) =>
        Access.CanManageMember(actor, role).ShouldBe(can);

    [Fact]
    public void Roles_open_what_they_should()
    {
        Access.CanManage(PanelRole.Admin).ShouldBeTrue();
        Access.CanManage(PanelRole.Operator).ShouldBeFalse();
        Access.CanOperate(PanelRole.Operator).ShouldBeTrue();
        Access.CanOperate(PanelRole.Viewer).ShouldBeFalse();
        Access.IsStaff(PanelRole.Operator).ShouldBeTrue();
        Access.IsStaff(PanelRole.Viewer).ShouldBeFalse();
    }
}
