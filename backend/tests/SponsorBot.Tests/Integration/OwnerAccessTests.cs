using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SponsorBot.Host.Features.Account;

namespace SponsorBot.Tests.Integration;

/// <summary>How the buyer becomes the owner: the setup code install.sh prints, and make-owner on the server.</summary>
public class OwnerAccessTests : IAsyncLifetime
{
    private const string SetupCode = "k7pm-x3qa-9fde-2hwn";
    private readonly ApiFactory _api = new();

    public OwnerAccessTests() => _api.Settings["Setup:Code"] = SetupCode;

    public Task InitializeAsync() => _api.InitializeAsync();

    public Task DisposeAsync() => ((IAsyncLifetime)_api).DisposeAsync();

    private static object Setup(string? code) => new
    {
        workspaceName = "Night Owl Media", timeZone = "Asia/Tehran", name = "Ramin",
        email = ApiFactory.OwnerEmail, password = ApiFactory.OwnerPassword, code,
    };

    private static async Task<List<string>> Fields(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("fields").EnumerateObject()
        .Select(p => p.Name).ToList();

    private async Task<string> RunAsync(Func<IServiceProvider, StringWriter, Task<int>> command, int expected = 0)
    {
        var output = new StringWriter();
        await using var scope = _api.Services.CreateAsyncScope();
        (await command(scope.ServiceProvider, output)).ShouldBe(expected);
        return output.ToString();
    }

    private static async Task<string?> RoleAsync(HttpClient client)
    {
        var me = await client.GetFromJsonAsync<JsonElement>("/api/auth/me");
        return me.ValueKind == JsonValueKind.Object ? me.GetProperty("user").GetProperty("role").GetString() : null;
    }

    [Fact]
    public async Task Setup_asks_for_the_code_and_refuses_without_it()
    {
        var client = _api.CreateClient();
        var status = await client.GetFromJsonAsync<JsonElement>("/api/setup");
        status.GetProperty("needsCode").GetBoolean().ShouldBeTrue();

        // Without the code nothing else is checked, so a stranger learns nothing about the rest.
        var none = await client.PostAsJsonAsync("/api/setup", Setup(null));
        none.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await Fields(none)).ShouldBe(["code"]);
        var wrong = await client.PostAsJsonAsync("/api/setup", new { workspaceName = "", code = "aaaa-bbbb-cccc-dddd" });
        (await Fields(wrong)).ShouldBe(["code"]);
        (await _api.DbAsync(db => Task.FromResult(db.PanelUsers.Count()))).ShouldBe(0);

        // The first step checks it alone; case, spaces and dashes don't matter.
        (await client.PostAsJsonAsync("/api/setup/code", new { code = "nope" })).StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await client.PostAsJsonAsync("/api/setup/code", new { code = " K7PM X3QA 9FDE 2HWN " })).StatusCode
            .ShouldBe(HttpStatusCode.NoContent);

        var done = await client.PostAsJsonAsync("/api/setup", Setup("k7pmx3qa9fde2hwn"));
        done.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await RoleAsync(client)).ShouldBe("owner");

        // Once there's an owner, the code opens nothing.
        status = await client.GetFromJsonAsync<JsonElement>("/api/setup");
        status.GetProperty("needsCode").GetBoolean().ShouldBeFalse();
        var again = await _api.CreateClient().PostAsJsonAsync("/api/setup", Setup(SetupCode));
        again.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await _api.CreateClient().PostAsJsonAsync("/api/setup/code", new { code = SetupCode })).StatusCode
            .ShouldBe(HttpStatusCode.Conflict);
    }

    [Fact]
    public async Task Make_owner_hands_the_workspace_to_a_new_email_and_the_old_owner_becomes_an_admin()
    {
        var stranger = _api.CreateClient();
        (await stranger.PostAsJsonAsync("/api/setup", Setup(SetupCode))).EnsureSuccessStatusCode();

        var output = await RunAsync((s, o) => MakeOwnerCommand.RunAsync(s, ["make-owner", "buyer@example.com", "--name", "Buyer"], o));
        output.ShouldContain("buyer@example.com is the owner");
        output.ShouldContain($"{ApiFactory.OwnerEmail} was the owner and is an admin now");
        var password = output.Split('\n').Single(l => l.Contains("Its password:")).Split(": ")[1].Trim();
        password.Length.ShouldBe(19);

        // The old owner's session sees the change at once.
        (await RoleAsync(stranger)).ShouldBe("admin");
        var buyer = _api.CreateClient();
        (await buyer.PostAsJsonAsync("/api/auth/sign-in", new { email = "buyer@example.com", password })).StatusCode
            .ShouldBe(HttpStatusCode.OK);
        (await RoleAsync(buyer)).ShouldBe("owner");

        // The new owner can now remove the old one, which an admin could never do to an owner.
        var members = await buyer.GetFromJsonAsync<JsonElement>("/api/team");
        var old = members.GetProperty("members").EnumerateArray()
            .Single(m => m.GetProperty("email").GetString() == ApiFactory.OwnerEmail).GetProperty("id").GetString();
        (await buyer.DeleteAsync($"/api/team/{old}")).IsSuccessStatusCode.ShouldBeTrue();
        (await RoleAsync(stranger)).ShouldBeNull();

        var audit = await _api.DbAsync(db => Task.FromResult(db.AuditLog.Single(a => a.Action == "account.owner-set")));
        audit.Data!.ShouldContain(ApiFactory.OwnerEmail);
    }

    [Fact]
    public async Task Make_owner_raises_an_existing_member_and_says_so_when_nothing_changes()
    {
        var first = _api.CreateClient();
        (await first.PostAsJsonAsync("/api/setup", Setup(SetupCode))).EnsureSuccessStatusCode();
        await RunAsync((s, o) => MakeOwnerCommand.RunAsync(s, ["make-owner", "buyer@example.com"], o));

        // Back again: an existing account keeps its password and gets every bot.
        var output = await RunAsync((s, o) => MakeOwnerCommand.RunAsync(s, ["make-owner", ApiFactory.OwnerEmail.ToUpperInvariant()], o));
        output.ShouldNotContain("Its password:");
        output.ShouldContain("buyer@example.com was the owner and is an admin now");
        (await RoleAsync(first)).ShouldBe("owner");

        var same = await RunAsync((s, o) => MakeOwnerCommand.RunAsync(s, ["make-owner", ApiFactory.OwnerEmail], o));
        same.ShouldContain("is already the owner");

        await RunAsync((s, o) => MakeOwnerCommand.RunAsync(s, ["make-owner"], o), expected: 2);
        await RunAsync((s, o) => MakeOwnerCommand.RunAsync(s, ["make-owner", "not-an-address"], o), expected: 2);

        var list = await RunAsync((s, o) => ListUsersCommand.RunAsync(s, o));
        var lines = list.Split('\n', StringSplitOptions.RemoveEmptyEntries);
        lines[0].ShouldStartWith("E-MAIL");
        lines[1].ShouldStartWith(ApiFactory.OwnerEmail);
        lines[1].ShouldContain("owner");
        lines[2].ShouldContain("admin");
    }

    [Fact]
    public async Task Make_owner_before_setup_closes_setup()
    {
        (await RunAsync((s, o) => ListUsersCommand.RunAsync(s, o))).ShouldContain("No panel accounts yet");
        await RunAsync((s, o) => MakeOwnerCommand.RunAsync(s, ["make-owner", "buyer@example.com"], o));

        var status = await _api.CreateClient().GetFromJsonAsync<JsonElement>("/api/setup");
        status.GetProperty("needsSetup").GetBoolean().ShouldBeFalse();
        (await _api.CreateClient().PostAsJsonAsync("/api/setup", Setup(SetupCode))).StatusCode.ShouldBe(HttpStatusCode.Conflict);
    }
}
