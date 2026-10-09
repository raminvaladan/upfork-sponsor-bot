using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SponsorBot.Core.Accounts;
using SponsorBot.Host.Features.Account;

namespace SponsorBot.Tests.Integration;

public class SetupTests : IAsyncLifetime
{
    private readonly ApiFactory _api = new();

    public Task InitializeAsync() => _api.InitializeAsync();

    public Task DisposeAsync() => ((IAsyncLifetime)_api).DisposeAsync();

    [Fact]
    public async Task A_new_install_asks_for_setup_and_refuses_sign_in()
    {
        var client = _api.CreateClient();

        var status = await client.GetFromJsonAsync<JsonElement>("/api/setup");
        status.GetProperty("needsSetup").GetBoolean().ShouldBeTrue();

        var signIn = await _api.SignInAsync(client);
        signIn.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await Code(signIn)).ShouldBe("setup_required");
    }

    [Fact]
    public async Task Setup_creates_the_owner_signs_them_in_and_only_works_once()
    {
        var owner = await _api.SetUpAsync();

        var me = await owner.GetFromJsonAsync<JsonElement>("/api/auth/me");
        me.GetProperty("user").GetProperty("role").GetString().ShouldBe("owner");
        me.GetProperty("workspace").GetProperty("name").GetString().ShouldBe("Night Owl Media");
        me.GetProperty("workspace").GetProperty("timeZone").GetString().ShouldBe("Asia/Tehran");

        var status = await owner.GetFromJsonAsync<JsonElement>("/api/setup");
        status.GetProperty("needsSetup").GetBoolean().ShouldBeFalse();

        var again = await _api.CreateClient().PostAsJsonAsync("/api/setup", new
        {
            workspaceName = "Hijack", timeZone = "UTC", name = "Mallory",
            email = "mallory@example.com", password = "another long password",
        });
        again.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await Code(again)).ShouldBe("already_set_up");
    }

    [Fact]
    public async Task Setup_reports_every_bad_field()
    {
        var response = await _api.CreateClient().PostAsJsonAsync("/api/setup", new
        {
            workspaceName = "", timeZone = "Iran Standard Time", name = "", email = "nope", password = "short",
        });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        var fields = body.GetProperty("fields").EnumerateObject().Select(p => p.Name).ToList();
        fields.ShouldBe(["workspaceName", "timeZone", "name", "email", "password"], ignoreOrder: true);
    }

    internal static async Task<string?> Code(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString();
}

public class SignInTests : IAsyncLifetime
{
    private readonly ApiFactory _api = new();

    private static async Task<bool> IsSignedInAsync(HttpClient client)
    {
        var response = await client.GetAsync("/api/auth/me");
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        return body.ValueKind == JsonValueKind.Object;
    }

    public Task InitializeAsync() => _api.InitializeAsync();

    public Task DisposeAsync() => ((IAsyncLifetime)_api).DisposeAsync();

    [Fact]
    public async Task Anonymous_callers_get_401_from_the_api_but_health_answers()
    {
        await _api.SetUpAsync();
        var anonymous = _api.CreateClient();

        (await IsSignedInAsync(anonymous)).ShouldBeFalse();
        (await anonymous.PutAsJsonAsync("/api/workspace", new { name = "x", timeZone = "UTC" }))
            .StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await anonymous.GetAsync("/api/system/status")).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await anonymous.GetAsync("/api/health")).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Signs_in_and_out()
    {
        await _api.SetUpAsync();
        var client = _api.CreateClient();

        (await _api.SignInAsync(client, "wrong password!")).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await _api.SignInAsync(client, email: "nobody@example.com")).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);

        var ok = await _api.SignInAsync(client, email: "  OWNER@example.com ");
        ok.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await IsSignedInAsync(client)).ShouldBeTrue();

        (await client.PostAsync("/api/auth/sign-out", null)).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await IsSignedInAsync(client)).ShouldBeFalse();
    }

    [Fact]
    public async Task Locks_the_account_after_repeated_failures_until_the_lockout_passes()
    {
        await _api.SetUpAsync();
        var client = _api.CreateClient();

        HttpResponseMessage last = null!;
        for (var i = 0; i < SignInPolicy.MaxFailures; i++) last = await _api.SignInAsync(client, "wrong password!");
        last.StatusCode.ShouldBe(HttpStatusCode.Locked);

        // Even the right password is refused while locked.
        (await _api.SignInAsync(client)).StatusCode.ShouldBe(HttpStatusCode.Locked);

        _api.Clock.Advance(SignInPolicy.LockoutDuration + TimeSpan.FromSeconds(1));
        (await _api.SignInAsync(client)).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Changing_the_password_ends_every_other_session()
    {
        var first = await _api.SetUpAsync();
        var second = _api.CreateClient();
        (await _api.SignInAsync(second)).StatusCode.ShouldBe(HttpStatusCode.OK);

        var wrong = await first.PutAsJsonAsync("/api/account/password",
            new { currentPassword = "not it at all", newPassword = "a brand new passphrase" });
        wrong.StatusCode.ShouldBe(HttpStatusCode.BadRequest);

        var change = await first.PutAsJsonAsync("/api/account/password",
            new { currentPassword = ApiFactory.OwnerPassword, newPassword = "a brand new passphrase" });
        change.StatusCode.ShouldBe(HttpStatusCode.NoContent);

        (await IsSignedInAsync(first)).ShouldBeTrue();
        (await IsSignedInAsync(second)).ShouldBeFalse();
        (await second.GetAsync("/api/system/status")).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await _api.SignInAsync(_api.CreateClient(), "a brand new passphrase")).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Fact]
    public async Task The_reset_password_command_sets_a_new_password_and_ends_sessions()
    {
        var owner = await _api.SetUpAsync();
        for (var i = 0; i < SignInPolicy.MaxFailures; i++) await _api.SignInAsync(_api.CreateClient(), "wrong password!");

        var output = new StringWriter();
        await using (var scope = _api.Services.CreateAsyncScope())
        {
            var code = await ResetPasswordCommand.RunAsync(scope.ServiceProvider,
                ["reset-password", ApiFactory.OwnerEmail], output);
            code.ShouldBe(0);

            var missing = await ResetPasswordCommand.RunAsync(scope.ServiceProvider,
                ["reset-password", "nobody@example.com"], new StringWriter());
            missing.ShouldBe(1);
        }

        var password = output.ToString().Split('\n')[0].Split(": ")[1].Trim();
        password.Length.ShouldBe(19);

        (await IsSignedInAsync(owner)).ShouldBeFalse();
        (await _api.SignInAsync(_api.CreateClient())).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await _api.SignInAsync(_api.CreateClient(), password)).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Changing_the_email_needs_the_current_password()
    {
        var owner = await _api.SetUpAsync();

        var without = await owner.PutAsJsonAsync("/api/account/profile",
            new { name = "Ramin V", email = "ramin@example.com" });
        without.StatusCode.ShouldBe(HttpStatusCode.BadRequest);

        var renameOnly = await owner.PutAsJsonAsync("/api/account/profile",
            new { name = "Ramin V", email = ApiFactory.OwnerEmail });
        renameOnly.StatusCode.ShouldBe(HttpStatusCode.OK);

        var with = await owner.PutAsJsonAsync("/api/account/profile",
            new { name = "Ramin V", email = "ramin@example.com", currentPassword = ApiFactory.OwnerPassword });
        with.StatusCode.ShouldBe(HttpStatusCode.OK);
        var me = await with.Content.ReadFromJsonAsync<JsonElement>();
        me.GetProperty("user").GetProperty("email").GetString().ShouldBe("ramin@example.com");
    }

    [Fact]
    public async Task Updates_the_workspace_and_reports_system_status()
    {
        var owner = await _api.SetUpAsync();

        var update = await owner.PutAsJsonAsync("/api/workspace", new { name = "Night Owl", timeZone = "Europe/London" });
        update.StatusCode.ShouldBe(HttpStatusCode.OK);
        var me = await owner.GetFromJsonAsync<JsonElement>("/api/auth/me");
        me.GetProperty("workspace").GetProperty("timeZone").GetString().ShouldBe("Europe/London");

        var status = await owner.GetFromJsonAsync<JsonElement>("/api/system/status");
        status.GetProperty("database").GetProperty("ok").GetBoolean().ShouldBeTrue();
    }
}
