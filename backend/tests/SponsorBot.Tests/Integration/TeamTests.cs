using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SponsorBot.Core.Accounts;
using SponsorBot.Core.Queue;
using SponsorBot.Core.Workspace;
using SponsorBot.Host.Features.Account;
using SponsorBot.Telegram.Fake;

namespace SponsorBot.Tests.Integration;

/// <summary>Helpers the phase 11 tests share: inviting people, joining, codes from the "phone".</summary>
internal static class TeamHelpers
{
    public static async Task<JsonElement> OkAsync(HttpResponseMessage response)
    {
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    public static async Task<string> InviteAsync(HttpClient by, string email, string role, params Guid[] bots)
    {
        var made = await OkAsync(await by.PostAsJsonAsync("/api/team/invites", new { email, role, bots }));
        return made.GetProperty("token").GetString()!;
    }

    /// <summary>A new member who joined through an invite, signed in on their own client.</summary>
    public static async Task<(HttpClient Client, Guid Id)> MemberAsync(ApiFactory api, HttpClient owner, string email, string role,
        params Guid[] bots)
    {
        var token = await InviteAsync(owner, email, role, bots);
        var client = api.CreateClient();
        var me = await OkAsync(await client.PostAsJsonAsync("/api/join", new { token, name = email.Split('@')[0], password = "a long new password" }));
        return (client, me.GetProperty("user").GetProperty("id").GetGuid());
    }

    public static async Task<bool> SignedInAsync(HttpClient client) =>
        (await (await client.GetAsync("/api/auth/me")).Content.ReadFromJsonAsync<JsonElement>()).ValueKind == JsonValueKind.Object;

    public static byte[] FromBase32(string text)
    {
        const string alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
        var bytes = new List<byte>();
        int buffer = 0, bits = 0;
        foreach (var c in text)
        {
            buffer = (buffer << 5) | alphabet.IndexOf(c);
            bits += 5;
            if (bits < 8) continue;
            bits -= 8;
            bytes.Add((byte)(buffer >> bits));
            buffer &= (1 << bits) - 1;
        }
        return [.. bytes];
    }

    public static string CodeNow(ApiFactory api, byte[] key) => Totp.CodeAt(key, Totp.StepAt(api.Clock.GetUtcNow()));
}

public class SessionTests : IAsyncLifetime
{
    private readonly ApiFactory _api = new();

    public Task InitializeAsync() => _api.InitializeAsync();

    public Task DisposeAsync() => ((IAsyncLifetime)_api).DisposeAsync();

    [Fact]
    public async Task Each_browser_is_a_session_that_can_be_ended_alone_or_all_together()
    {
        var first = await _api.SetUpAsync();
        var second = _api.CreateClient();
        var third = _api.CreateClient();
        (await _api.SignInAsync(second)).EnsureSuccessStatusCode();
        (await _api.SignInAsync(third)).EnsureSuccessStatusCode();

        var sessions = (await TeamHelpers.OkAsync(await first.GetAsync("/api/account/sessions"))).EnumerateArray().ToList();
        sessions.Count.ShouldBe(3);
        sessions[0].GetProperty("current").GetBoolean().ShouldBeTrue();
        sessions.Count(s => s.GetProperty("current").GetBoolean()).ShouldBe(1);

        // Ending one: that browser is out, the others stay.
        var mine = sessions[0].GetProperty("id").GetGuid();
        var other = sessions[1].GetProperty("id").GetGuid();
        (await first.DeleteAsync($"/api/account/sessions/{other}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await first.DeleteAsync($"/api/account/sessions/{other}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        var left = new[] { await TeamHelpers.SignedInAsync(second), await TeamHelpers.SignedInAsync(third) };
        left.Count(x => x).ShouldBe(1);

        // Everywhere else: only this one is left.
        (await TeamHelpers.OkAsync(await first.PostAsync("/api/account/sessions/sign-out-others", null)))
            .GetProperty("ended").GetInt32().ShouldBe(1);
        (await TeamHelpers.SignedInAsync(second)).ShouldBeFalse();
        (await TeamHelpers.SignedInAsync(third)).ShouldBeFalse();
        (await TeamHelpers.SignedInAsync(first)).ShouldBeTrue();
        var now = (await TeamHelpers.OkAsync(await first.GetAsync("/api/account/sessions"))).EnumerateArray().ToList();
        now.Single().GetProperty("id").GetGuid().ShouldBe(mine);

        // Signing out ends the session on the server too, not just the cookie.
        (await first.PostAsync("/api/auth/sign-out", null)).EnsureSuccessStatusCode();
        (await _api.DbAsync(db => db.PanelSessions.SingleAsync(s => s.Id == mine))).RevokedAt.ShouldNotBeNull();
    }

    [Fact]
    public async Task A_session_that_isnt_kept_ends_after_twelve_hours_without_use()
    {
        var owner = await _api.SetUpAsync();
        var temporary = _api.CreateClient();
        (await temporary.PostAsJsonAsync("/api/auth/sign-in",
            new { email = ApiFactory.OwnerEmail, password = ApiFactory.OwnerPassword, remember = false })).EnsureSuccessStatusCode();

        var row = (await TeamHelpers.OkAsync(await owner.GetAsync("/api/account/sessions"))).EnumerateArray()
            .Single(s => !s.GetProperty("current").GetBoolean());
        row.GetProperty("persistent").GetBoolean().ShouldBeFalse();

        // A session that isn't kept ends after 12 hours without use; a kept one lasts 30 days.
        _api.Clock.Advance(TimeSpan.FromHours(13));
        (await TeamHelpers.SignedInAsync(temporary)).ShouldBeFalse();
        (await TeamHelpers.SignedInAsync(owner)).ShouldBeTrue();
    }
}

public class TwoStepTests : IAsyncLifetime
{
    private readonly ApiFactory _api = new();
    private HttpClient _owner = null!;

    public async Task InitializeAsync()
    {
        await _api.InitializeAsync();
        _owner = await _api.SetUpAsync();
    }

    public Task DisposeAsync() => ((IAsyncLifetime)_api).DisposeAsync();

    /// <summary>Turns two-step sign-in on for the owner; returns the key and the recovery codes.</summary>
    private async Task<(byte[] Key, List<string> Codes)> TurnOnAsync()
    {
        var setup = await TeamHelpers.OkAsync(await _owner.PostAsJsonAsync("/api/account/two-step/setup", new { password = ApiFactory.OwnerPassword }));
        var key = TeamHelpers.FromBase32(setup.GetProperty("key").GetString()!);
        setup.GetProperty("uri").GetString()!.ShouldStartWith("otpauth://totp/Sponsor%20Bot:owner%40example.com?secret=");
        var on = await TeamHelpers.OkAsync(await _owner.PostAsJsonAsync("/api/account/two-step/enable", new { code = TeamHelpers.CodeNow(_api, key) }));
        var codes = on.GetProperty("codes").EnumerateArray().Select(c => c.GetString()!).ToList();
        _api.Clock.Advance(TimeSpan.FromSeconds(30)); // the next code is a new one
        return (key, codes);
    }

    private async Task<(HttpClient Client, string Challenge)> PasswordStepAsync()
    {
        var client = _api.CreateClient();
        var first = await TeamHelpers.OkAsync(await _api.SignInAsync(client));
        first.GetProperty("twoStep").GetBoolean().ShouldBeTrue();
        return (client, first.GetProperty("challenge").GetString()!);
    }

    private static Task<HttpResponseMessage> CodeStepAsync(HttpClient client, string challenge, string code) =>
        client.PostAsJsonAsync("/api/auth/sign-in/two-step", new { challenge, code });

    [Fact]
    public async Task Turning_it_on_needs_the_password_and_a_first_code_and_signs_out_other_browsers()
    {
        var elsewhere = _api.CreateClient();
        (await _api.SignInAsync(elsewhere)).EnsureSuccessStatusCode();

        var wrong = await _owner.PostAsJsonAsync("/api/account/two-step/setup", new { password = "not my password" });
        wrong.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await wrong.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("fields").GetProperty("password").GetString().ShouldNotBeNull();

        var setup = await TeamHelpers.OkAsync(await _owner.PostAsJsonAsync("/api/account/two-step/setup", new { password = ApiFactory.OwnerPassword }));
        var key = TeamHelpers.FromBase32(setup.GetProperty("key").GetString()!);
        key.Length.ShouldBe(Totp.KeyBytes);

        // Not on until a code from the app proves it was scanned.
        (await TeamHelpers.OkAsync(await _owner.GetAsync("/api/account/two-step"))).GetProperty("enabled").GetBoolean().ShouldBeFalse();
        (await _owner.PostAsJsonAsync("/api/account/two-step/enable", new { code = "000000" })).StatusCode.ShouldBe(HttpStatusCode.BadRequest);

        var on = await TeamHelpers.OkAsync(await _owner.PostAsJsonAsync("/api/account/two-step/enable", new { code = TeamHelpers.CodeNow(_api, key) }));
        on.GetProperty("codes").GetArrayLength().ShouldBe(RecoveryCodes.Count);

        var status = await TeamHelpers.OkAsync(await _owner.GetAsync("/api/account/two-step"));
        status.GetProperty("enabled").GetBoolean().ShouldBeTrue();
        status.GetProperty("recoveryLeft").GetInt32().ShouldBe(10);
        (await TeamHelpers.OkAsync(await _owner.GetAsync("/api/auth/me"))).GetProperty("user").GetProperty("twoStep").GetBoolean().ShouldBeTrue();
        (await TeamHelpers.SignedInAsync(_owner)).ShouldBeTrue();
        (await TeamHelpers.SignedInAsync(elsewhere)).ShouldBeFalse();

        // Only the hashes are stored, and the key is encrypted.
        var codes = on.GetProperty("codes").EnumerateArray().Select(c => c.GetString()!).ToList();
        var stored = await _api.DbAsync(db => db.RecoveryCodes.ToListAsync());
        stored.ShouldAllBe(r => r.CodeHash.Length == 32);
        var secret = await _api.DbAsync(db => db.PanelUsers.Select(u => u.TotpSecret).SingleAsync());
        secret.ShouldNotBeNull();
        Convert.ToHexString(secret!).ShouldNotContain(Convert.ToHexString(key));
        codes.ShouldAllBe(c => !stored.Any(r => r.CodeHash.SequenceEqual(System.Text.Encoding.ASCII.GetBytes(c))));
    }

    [Fact]
    public async Task Signing_in_then_asks_for_a_code_which_works_once()
    {
        var (key, _) = await TurnOnAsync();

        var (client, challenge) = await PasswordStepAsync();
        (await TeamHelpers.SignedInAsync(client)).ShouldBeFalse(); // the password alone opens nothing

        (await CodeStepAsync(client, challenge, "123456")).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        var code = TeamHelpers.CodeNow(_api, key);
        var me = await TeamHelpers.OkAsync(await CodeStepAsync(client, challenge, code));
        me.GetProperty("user").GetProperty("email").GetString().ShouldBe(ApiFactory.OwnerEmail);
        (await TeamHelpers.SignedInAsync(client)).ShouldBeTrue();

        // The same code can't sign in a second browser, even within its 30 seconds.
        var (other, again) = await PasswordStepAsync();
        (await CodeStepAsync(other, again, code)).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        _api.Clock.Advance(TimeSpan.FromSeconds(30));
        (await CodeStepAsync(other, again, TeamHelpers.CodeNow(_api, key))).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Fact]
    public async Task A_recovery_code_works_once_instead_of_the_app()
    {
        var (_, codes) = await TurnOnAsync();

        var (client, challenge) = await PasswordStepAsync();
        (await TeamHelpers.OkAsync(await CodeStepAsync(client, challenge, codes[3].ToUpperInvariant().Replace("-", " "))))
            .GetProperty("user").GetProperty("role").GetString().ShouldBe("owner");

        var (other, again) = await PasswordStepAsync();
        (await CodeStepAsync(other, again, codes[3])).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await TeamHelpers.OkAsync(await _owner.GetAsync("/api/account/two-step"))).GetProperty("recoveryLeft").GetInt32().ShouldBe(9);

        // New codes replace the old ones, used or not.
        var fresh = await TeamHelpers.OkAsync(await _owner.PostAsJsonAsync("/api/account/two-step/recovery-codes", new { password = ApiFactory.OwnerPassword }));
        var first = fresh.GetProperty("codes")[0].GetString()!;
        (await CodeStepAsync(other, again, codes[4])).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await CodeStepAsync(other, again, first)).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Fact]
    public async Task The_step_between_password_and_code_expires_and_many_wrong_codes_stop_it()
    {
        var (key, _) = await TurnOnAsync();

        var (client, challenge) = await PasswordStepAsync();
        _api.Clock.Advance(TwoStep.ChallengeLifetime + TimeSpan.FromSeconds(1));
        var late = await CodeStepAsync(client, challenge, TeamHelpers.CodeNow(_api, key));
        late.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await SetupTests.Code(late)).ShouldBe("challenge_expired");

        (client, challenge) = await PasswordStepAsync();
        for (var i = 0; i < TwoStep.MaxFailures; i++)
            (await CodeStepAsync(client, challenge, "000000")).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        var stopped = await CodeStepAsync(client, challenge, TeamHelpers.CodeNow(_api, key));
        stopped.StatusCode.ShouldBe(HttpStatusCode.TooManyRequests);
        (await SetupTests.Code(stopped)).ShouldBe("too_many_codes");

        // After the window the right code works again; a new password ends any challenge made before it.
        _api.Clock.Advance(TwoStep.FailureWindow);
        (client, challenge) = await PasswordStepAsync();
        (await CodeStepAsync(client, challenge, TeamHelpers.CodeNow(_api, key))).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Turning_it_off_needs_the_password_and_a_code()
    {
        var (key, _) = await TurnOnAsync();

        (await _owner.PostAsJsonAsync("/api/account/two-step/disable", new { password = ApiFactory.OwnerPassword, code = "000000" }))
            .StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await _owner.PostAsJsonAsync("/api/account/two-step/disable", new { password = "wrong", code = TeamHelpers.CodeNow(_api, key) }))
            .StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await _owner.PostAsJsonAsync("/api/account/two-step/disable", new { password = ApiFactory.OwnerPassword, code = TeamHelpers.CodeNow(_api, key) }))
            .StatusCode.ShouldBe(HttpStatusCode.NoContent);

        (await TeamHelpers.OkAsync(await _api.SignInAsync(_api.CreateClient()))).GetProperty("user").GetProperty("email").GetString()
            .ShouldBe(ApiFactory.OwnerEmail);
        (await _api.DbAsync(db => db.RecoveryCodes.CountAsync())).ShouldBe(0);
    }

    [Fact]
    public async Task The_reset_password_command_can_turn_it_off_for_a_lost_phone()
    {
        await TurnOnAsync();
        await using (var scope = _api.Services.CreateAsyncScope())
        {
            var code = await ResetPasswordCommand.RunAsync(scope.ServiceProvider,
                ["reset-password", ApiFactory.OwnerEmail, "--two-step-off"], new StringWriter());
            code.ShouldBe(0);
        }
        var user = await _api.DbAsync(db => db.PanelUsers.SingleAsync());
        user.TotpEnabledAt.ShouldBeNull();
        user.TotpSecret.ShouldBeNull();
    }
}

public class TeamMemberTests : IAsyncLifetime
{
    private readonly ApiFactory _api = new();
    private HttpClient _owner = null!;

    public async Task InitializeAsync()
    {
        await _api.InitializeAsync();
        _owner = await _api.SetUpAsync();
    }

    public Task DisposeAsync() => ((IAsyncLifetime)_api).DisposeAsync();

    [Fact]
    public async Task People_join_through_a_link_that_works_once_for_a_week()
    {
        var token = await TeamHelpers.InviteAsync(_owner, "Sara@Example.com", "operator");

        var info = await TeamHelpers.OkAsync(await _api.CreateClient().GetAsync($"/api/join/{token}"));
        info.GetProperty("email").GetString().ShouldBe("Sara@Example.com");
        info.GetProperty("role").GetString().ShouldBe("operator");
        info.GetProperty("workspace").GetString().ShouldBe("Night Owl Media");
        info.GetProperty("invitedBy").GetString().ShouldBe("Ramin");

        // Only the hash of the link is kept.
        var stored = await _api.DbAsync(db => db.TeamInvites.SingleAsync());
        stored.TokenHash.ShouldBe(TeamInvite.Hash(token));

        var sara = _api.CreateClient();
        (await sara.PostAsJsonAsync("/api/join", new { token, name = "Sara", password = "short" })).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        var me = await TeamHelpers.OkAsync(await sara.PostAsJsonAsync("/api/join", new { token, name = "Sara", password = "a long new password" }));
        me.GetProperty("user").GetProperty("role").GetString().ShouldBe("operator");
        me.GetProperty("user").GetProperty("can").GetProperty("operate").GetBoolean().ShouldBeTrue();
        me.GetProperty("user").GetProperty("can").GetProperty("manage").GetBoolean().ShouldBeFalse();
        (await TeamHelpers.SignedInAsync(sara)).ShouldBeTrue();
        (await _api.SignInAsync(_api.CreateClient(), "a long new password", "sara@example.com")).StatusCode.ShouldBe(HttpStatusCode.OK);

        // Used: the same link is dead, and the address can't be invited twice.
        var reused = await _api.CreateClient().PostAsJsonAsync("/api/join", new { token, name = "Mallory", password = "a long new password" });
        reused.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await SetupTests.Code(reused)).ShouldBe("invite_expired");
        (await _owner.PostAsJsonAsync("/api/team/invites", new { email = "sara@example.com", role = "viewer" })).StatusCode.ShouldBe(HttpStatusCode.BadRequest);

        // Unused links end after seven days; a withdrawn one at once.
        var late = await TeamHelpers.InviteAsync(_owner, "omid@example.com", "viewer");
        var withdrawn = await TeamHelpers.InviteAsync(_owner, "lina@example.com", "viewer");
        var team = await TeamHelpers.OkAsync(await _owner.GetAsync("/api/team"));
        team.GetProperty("invites").GetArrayLength().ShouldBe(2);
        var linaInvite = team.GetProperty("invites").EnumerateArray().Single(i => i.GetProperty("email").GetString() == "lina@example.com");
        (await _owner.DeleteAsync($"/api/team/invites/{linaInvite.GetProperty("id").GetGuid()}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await _api.CreateClient().GetAsync($"/api/join/{withdrawn}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        _api.Clock.Advance(TeamInvite.Lifetime + TimeSpan.FromMinutes(1));
        (await _api.CreateClient().GetAsync($"/api/join/{late}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Roles_open_only_their_part_of_the_panel_and_changes_count_at_once()
    {
        var (viewer, viewerId) = await TeamHelpers.MemberAsync(_api, _owner, "vida@example.com", "viewer");
        var (operatorClient, _) = await TeamHelpers.MemberAsync(_api, _owner, "omid@example.com", "operator");
        var (admin, _) = await TeamHelpers.MemberAsync(_api, _owner, "ali@example.com", "admin");

        // Viewers: the Overview, Statistics and their own account.
        (await viewer.GetAsync("/api/overview")).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await viewer.GetAsync("/api/statistics")).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await viewer.GetAsync("/api/account/sessions")).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await viewer.GetAsync("/api/content")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await viewer.GetAsync("/api/campaigns")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await viewer.GetAsync("/api/users")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await viewer.GetAsync("/api/ad-shop/orders")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);

        // Operators: content, orders and channel posts; not the audience or settings.
        (await operatorClient.GetAsync("/api/content")).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await operatorClient.GetAsync("/api/ad-shop/orders")).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await operatorClient.GetAsync("/api/channel-posts")).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await operatorClient.GetAsync("/api/users")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await operatorClient.GetAsync("/api/broadcasts")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await operatorClient.PutAsJsonAsync("/api/workspace", new { name = "Mine", timeZone = "UTC" })).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await operatorClient.GetAsync("/api/team")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await operatorClient.GetAsync("/api/audit")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);

        // Admins: everything, but only the owner manages admins.
        (await admin.GetAsync("/api/users")).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await admin.GetAsync("/api/team")).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await admin.PostAsJsonAsync("/api/team/invites", new { email = "x@example.com", role = "admin" })).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        var ownerId = (await TeamHelpers.OkAsync(await _owner.GetAsync("/api/auth/me"))).GetProperty("user").GetProperty("id").GetGuid();
        (await admin.PutAsJsonAsync($"/api/team/{ownerId}", new { role = "viewer" })).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await admin.DeleteAsync($"/api/team/{ownerId}")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);

        // The admin makes the viewer an operator: their very next request may do it.
        (await admin.PutAsJsonAsync($"/api/team/{viewerId}", new { role = "operator" })).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await viewer.GetAsync("/api/content")).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await TeamHelpers.OkAsync(await viewer.GetAsync("/api/auth/me"))).GetProperty("user").GetProperty("role").GetString().ShouldBe("operator");

        // Removing someone signs them out everywhere.
        (await _owner.DeleteAsync($"/api/team/{viewerId}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await TeamHelpers.SignedInAsync(viewer)).ShouldBeFalse();
        (await _api.SignInAsync(_api.CreateClient(), "a long new password", "vida@example.com")).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);

        // Nobody changes themselves on the Team page.
        (await _owner.PutAsJsonAsync($"/api/team/{ownerId}", new { role = "viewer" })).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task The_owner_can_sign_someone_out_and_reset_their_two_step_sign_in()
    {
        var (sara, saraId) = await TeamHelpers.MemberAsync(_api, _owner, "sara@example.com", "operator");
        var setup = await TeamHelpers.OkAsync(await sara.PostAsJsonAsync("/api/account/two-step/setup", new { password = "a long new password" }));
        var key = TeamHelpers.FromBase32(setup.GetProperty("key").GetString()!);
        (await sara.PostAsJsonAsync("/api/account/two-step/enable", new { code = TeamHelpers.CodeNow(_api, key) })).EnsureSuccessStatusCode();

        var row = (await TeamHelpers.OkAsync(await _owner.GetAsync("/api/team"))).GetProperty("members").EnumerateArray()
            .Single(m => m.GetProperty("id").GetGuid() == saraId);
        row.GetProperty("twoStep").GetBoolean().ShouldBeTrue();
        row.GetProperty("sessions").GetInt32().ShouldBe(1);
        row.GetProperty("canChange").GetBoolean().ShouldBeTrue();

        (await TeamHelpers.OkAsync(await _owner.PostAsync($"/api/team/{saraId}/sign-out", null))).GetProperty("ended").GetInt32().ShouldBe(1);
        (await TeamHelpers.SignedInAsync(sara)).ShouldBeFalse();

        (await _owner.PostAsync($"/api/team/{saraId}/two-step/reset", null)).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var me = await TeamHelpers.OkAsync(await _api.SignInAsync(_api.CreateClient(), "a long new password", "sara@example.com"));
        me.GetProperty("user").GetProperty("twoStep").GetBoolean().ShouldBeFalse();
    }
}

/// <summary>Members limited to some bots see only those, in lists, pages, numbers and exports.</summary>
public class BotLimitTests : IAsyncLifetime
{
    private readonly ApiFactory _api = new();
    private HttpClient _owner = null!;
    private Guid _night;
    private Guid _late;

    public async Task InitializeAsync()
    {
        await _api.InitializeAsync();
        _owner = await _api.SetUpAsync();
        var nightToken = _api.Telegram.AddBot("night_owl_bot", "Night Owl Films");
        var lateToken = _api.Telegram.AddBot("late_show_bot", "Late Show");
        _night = await ConnectAsync(nightToken);
        _late = await ConnectAsync(lateToken);
        await StartAsync(nightToken, _night, 900, "Sara");
        await StartAsync(lateToken, _late, 901, "Omid");
        await StartAsync(lateToken, _late, 902, "Lina");
    }

    public Task DisposeAsync() => ((IAsyncLifetime)_api).DisposeAsync();

    private async Task<Guid> ConnectAsync(string token) =>
        (await TeamHelpers.OkAsync(await _owner.PostAsJsonAsync("/api/bots", new { token, mode = "polling" }))).GetProperty("id").GetGuid();

    private async Task StartAsync(string token, Guid bot, long user, string name)
    {
        var id = _api.Telegram.QueueUpdate(token, Updates.Start(user, name, at: _api.Clock.GetUtcNow()));
        await ApiFactory.Eventually(() => _api.DbAsync(db =>
            db.Inbox.AnyAsync(i => i.BotId == bot && i.UpdateId == id && i.Status == InboxStatus.Done)), $"update {id} to be handled");
    }

    [Fact]
    public async Task A_limited_admin_sees_only_their_bot_and_cant_change_workspace_wide_things()
    {
        var (admin, _) = await TeamHelpers.MemberAsync(_api, _owner, "ali@example.com", "admin", _night);
        var me = await TeamHelpers.OkAsync(await admin.GetAsync("/api/auth/me"));
        me.GetProperty("user").GetProperty("bots").EnumerateArray().Single().GetGuid().ShouldBe(_night);
        me.GetProperty("user").GetProperty("can").GetProperty("manage").GetBoolean().ShouldBeTrue();
        me.GetProperty("user").GetProperty("can").GetProperty("everything").GetBoolean().ShouldBeFalse();

        var bots = (await TeamHelpers.OkAsync(await admin.GetAsync("/api/bots"))).GetProperty("bots").EnumerateArray().ToList();
        bots.Single().GetProperty("id").GetGuid().ShouldBe(_night);
        (await admin.GetAsync($"/api/bots/{_night}")).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await admin.GetAsync($"/api/bots/{_late}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await admin.PostAsync($"/api/bots/{_late}/pause", null)).StatusCode.ShouldBe(HttpStatusCode.NotFound);

        // People: only the bot's own, even when asking for the other bot by name.
        (await TeamHelpers.OkAsync(await admin.GetAsync("/api/users"))).GetProperty("total").GetInt32().ShouldBe(1);
        (await TeamHelpers.OkAsync(await admin.GetAsync($"/api/users?bot={_late}"))).GetProperty("total").GetInt32().ShouldBe(0);
        (await admin.GetAsync($"/api/users/{_late}/901")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await TeamHelpers.OkAsync(await _owner.GetAsync("/api/users"))).GetProperty("total").GetInt32().ShouldBe(3);

        // Numbers, the raw SQL ones included.
        var overview = await TeamHelpers.OkAsync(await admin.GetAsync("/api/overview"));
        overview.GetProperty("bots").GetInt32().ShouldBe(1);
        overview.GetProperty("botUsers").GetInt32().ShouldBe(1);
        overview.GetProperty("newUsersByDay").EnumerateArray().Sum(d => d.GetProperty("count").GetInt32()).ShouldBe(1);
        var other = await TeamHelpers.OkAsync(await admin.GetAsync($"/api/overview?bot={_late}"));
        other.GetProperty("botUsers").GetInt32().ShouldBe(0);
        other.GetProperty("newUsersByDay").EnumerateArray().Sum(d => d.GetProperty("count").GetInt32()).ShouldBe(0);
        var everything = await TeamHelpers.OkAsync(await _owner.GetAsync("/api/overview"));
        everything.GetProperty("newUsersByDay").EnumerateArray().Sum(d => d.GetProperty("count").GetInt32()).ShouldBe(3);

        var csv = await (await admin.GetAsync("/api/export/users")).Content.ReadAsStringAsync();
        csv.ShouldContain("Sara");
        csv.ShouldNotContain("Omid");

        // Workspace-wide: bots, the team, the audit log, the workspace itself.
        (await admin.GetAsync("/api/team")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await admin.GetAsync("/api/audit")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await admin.PutAsJsonAsync("/api/workspace", new { name = "Mine", timeZone = "UTC" })).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await admin.DeleteAsync($"/api/bots/{_night}")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await admin.GetAsync("/api/system/backup")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task Changing_the_limit_counts_on_the_next_request()
    {
        var (viewer, id) = await TeamHelpers.MemberAsync(_api, _owner, "vida@example.com", "viewer", _night);
        (await TeamHelpers.OkAsync(await viewer.GetAsync("/api/overview"))).GetProperty("botUsers").GetInt32().ShouldBe(1);

        (await _owner.PutAsJsonAsync($"/api/team/{id}", new { role = "viewer", bots = new[] { _late } })).EnsureSuccessStatusCode();
        (await TeamHelpers.OkAsync(await viewer.GetAsync("/api/overview"))).GetProperty("botUsers").GetInt32().ShouldBe(2);

        (await _owner.PutAsJsonAsync($"/api/team/{id}", new { role = "viewer", bots = Array.Empty<Guid>() })).EnsureSuccessStatusCode();
        (await TeamHelpers.OkAsync(await viewer.GetAsync("/api/overview"))).GetProperty("botUsers").GetInt32().ShouldBe(3);
    }
}

public class AuditAndHardeningTests : IAsyncLifetime
{
    private readonly ApiFactory _api = new();
    private HttpClient _owner = null!;

    public async Task InitializeAsync()
    {
        await _api.InitializeAsync();
        _owner = await _api.SetUpAsync();
    }

    public Task DisposeAsync() => ((IAsyncLifetime)_api).DisposeAsync();

    [Fact]
    public async Task The_audit_log_lists_searches_filters_and_exports_what_people_did()
    {
        await TeamHelpers.InviteAsync(_owner, "sara@example.com", "operator");
        (await _owner.PutAsJsonAsync("/api/workspace", new { name = "Night Owl", timeZone = "Asia/Tehran" })).EnsureSuccessStatusCode();
        (await _api.SignInAsync(_api.CreateClient(), "wrong password!")).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);

        var page = await TeamHelpers.OkAsync(await _owner.GetAsync("/api/audit"));
        var actions = page.GetProperty("entries").EnumerateArray().Select(e => e.GetProperty("action").GetString()).ToList();
        actions[0].ShouldBe("auth.sign-in-failed");
        actions.ShouldContain("workspace.update");
        actions.ShouldContain("team.invite");
        actions.ShouldContain("setup.complete");
        page.GetProperty("groups").EnumerateArray().Select(g => g.GetProperty("group").GetString()).ShouldContain("team");

        var invite = page.GetProperty("entries").EnumerateArray().Single(e => e.GetProperty("action").GetString() == "team.invite");
        invite.GetProperty("userName").GetString().ShouldBe("Ramin");
        invite.GetProperty("target").GetString().ShouldBe("sara@example.com");

        var team = await TeamHelpers.OkAsync(await _owner.GetAsync("/api/audit?group=team"));
        team.GetProperty("entries").EnumerateArray().ShouldAllBe(e => e.GetProperty("action").GetString()!.StartsWith("team."));
        var found = await TeamHelpers.OkAsync(await _owner.GetAsync("/api/audit?q=SARA@"));
        found.GetProperty("total").GetInt32().ShouldBe(1);

        var csv = await _owner.GetAsync("/api/audit/export?group=team");
        csv.StatusCode.ShouldBe(HttpStatusCode.OK);
        var bytes = await csv.Content.ReadAsByteArrayAsync();
        bytes.Take(3).ShouldBe(new byte[] { 0xEF, 0xBB, 0xBF }); // so Excel reads it as UTF-8
        var text = System.Text.Encoding.UTF8.GetString(bytes, 3, bytes.Length - 3);
        text.ShouldStartWith("When,Who,E-mail,Action,Target,Details,IP");
        text.ShouldContain("team.invite");
        text.ShouldNotContain("workspace.update");
    }

    [Fact]
    public async Task Every_answer_carries_the_security_headers()
    {
        foreach (var path in new[] { "/api/health", "/api/auth/me", "/api/system/status" })
        {
            var response = await _owner.GetAsync(path);
            response.Headers.GetValues("X-Content-Type-Options").Single().ShouldBe("nosniff");
            response.Headers.GetValues("X-Frame-Options").Single().ShouldBe("DENY");
            response.Headers.GetValues("Referrer-Policy").Single().ShouldBe("no-referrer");
            response.Headers.GetValues("Content-Security-Policy").Single().ShouldContain("frame-ancestors 'none'");
            response.Headers.CacheControl!.NoStore.ShouldBeTrue();
        }
    }

    [Fact]
    public async Task The_api_answers_429_when_a_caller_goes_over_its_limit()
    {
        await using var strict = _api.WithWebHostBuilder(b =>
        {
            b.UseSetting("RateLimits:ApiPerMinute", "12");
            b.UseSetting("RateLimits:SensitivePerMinute", "2");
        });
        var client = strict.CreateClient();
        (await client.PostAsJsonAsync("/api/auth/sign-in",
            new { email = ApiFactory.OwnerEmail, password = ApiFactory.OwnerPassword, remember = true })).EnsureSuccessStatusCode();

        // The smaller limit of the sensitive actions first.
        (await client.GetAsync("/api/audit/export")).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await client.GetAsync("/api/audit/export")).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await client.GetAsync("/api/audit/export")).StatusCode.ShouldBe(HttpStatusCode.TooManyRequests);

        var codes = new List<HttpStatusCode>();
        for (var i = 0; i < 12; i++) codes.Add((await client.GetAsync("/api/auth/me")).StatusCode);
        codes.ShouldContain(HttpStatusCode.TooManyRequests);
        codes.First().ShouldBe(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Backups_show_how_the_last_night_went()
    {
        var none = await TeamHelpers.OkAsync(await _owner.GetAsync("/api/system/backup"));
        none.GetProperty("configured").GetBoolean().ShouldBeFalse();

        var at = _api.Clock.GetUtcNow();
        await _api.DbAsync(async db =>
        {
            db.AppSettings.Add(new AppSetting
            {
                Key = "backup",
                Value = $$"""{"at": "{{at:yyyy-MM-ddTHH:mm:ssZ}}", "ok": true, "file": "sponsorbot-x.dump", "bytes": 1421678, "kept": 3, "keepDaily": 7, "keepWeekly": 4, "time": "03:30"}""",
                UpdatedAt = at,
            });
            return await db.SaveChangesAsync();
        });
        var status = await TeamHelpers.OkAsync(await _owner.GetAsync("/api/system/backup"));
        status.GetProperty("configured").GetBoolean().ShouldBeTrue();
        status.GetProperty("late").GetBoolean().ShouldBeFalse();
        status.GetProperty("last").GetProperty("bytes").GetInt64().ShouldBe(1421678);

        _api.Clock.Advance(TimeSpan.FromHours(27));
        (await TeamHelpers.OkAsync(await _owner.GetAsync("/api/system/backup"))).GetProperty("late").GetBoolean().ShouldBeTrue();
    }
}
