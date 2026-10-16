using Microsoft.AspNetCore.Http;
using SponsorBot.Host.Infrastructure;

namespace SponsorBot.Tests.Unit;

/// <summary>A public demo closes what would lock other visitors out or keep their files, and nothing else.</summary>
public class DemoGuardTests
{
    [Theory]
    [InlineData("PUT", "/api/account/password")]
    [InlineData("PUT", "/api/account/profile")]
    [InlineData("POST", "/api/account/two-step/setup")]
    [InlineData("POST", "/api/account/sessions/sign-out-others")]
    [InlineData("POST", "/api/team/invites")]
    [InlineData("DELETE", "/api/team/0198a1b2-0000-7000-8000-000000000001")]
    [InlineData("POST", "/api/join")]
    [InlineData("POST", "/api/setup")]
    [InlineData("GET", "/api/system/backup")]
    [InlineData("POST", "/api/broadcasts/0198a1b2-0000-7000-8000-000000000001/media")]
    [InlineData("POST", "/api/channel-posts/0198a1b2-0000-7000-8000-000000000001/media")]
    public void Closes_the_shared_account_the_team_backups_and_uploads(string method, string path) =>
        DemoGuard.IsClosed(method, new PathString(path)).ShouldBeTrue();

    [Theory]
    [InlineData("GET", "/api/account/sessions")]
    [InlineData("GET", "/api/team")]
    [InlineData("POST", "/api/auth/sign-in")]
    [InlineData("POST", "/api/auth/sign-out")]
    [InlineData("POST", "/api/bots")]
    [InlineData("POST", "/api/campaigns")]
    [InlineData("POST", "/api/broadcasts")]
    [InlineData("PUT", "/api/ad-shop/settings")]
    [InlineData("GET", "/api/statistics")]
    [InlineData("GET", "/api/setup")]
    public void Leaves_everything_else_open(string method, string path) =>
        DemoGuard.IsClosed(method, new PathString(path)).ShouldBeFalse();
}
