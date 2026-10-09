using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Accounts;
using SponsorBot.Data;
using SponsorBot.Host.Features.Account;
using SponsorBot.Host.Features.Auth;
using SponsorBot.Host.Features.Setup;
using SponsorBot.Host.Features.System;
using SponsorBot.Host.Features.Workspace;
using SponsorBot.Host.Infrastructure;

var builder = WebApplication.CreateBuilder(args);
var config = builder.Configuration;
var role = HostRoles.Parse(config["Role"]);

// Read when first needed rather than here, so test hosts can supply their own database.
builder.Services.AddDbContextPool<SponsorBotDbContext>((services, o) => o.UseNpgsql(
    services.GetRequiredService<IConfiguration>().GetConnectionString("Postgres")
    ?? throw new InvalidOperationException("Set ConnectionStrings:Postgres (ConnectionStrings__Postgres).")));
builder.Services.AddSingleton(TimeProvider.System);

// Bot tokens and the TronGrid key are encrypted with this key ring (phases 2 and 8), and so is the session cookie.
var keysPath = config["DataProtection:KeysPath"] is { Length: > 0 } configured
    ? configured
    : Path.Combine(builder.Environment.ContentRootPath, "data", "keys");
builder.Services.AddDataProtection()
    .SetApplicationName("SponsorBot")
    .PersistKeysToFileSystem(new DirectoryInfo(keysPath));

builder.Services.ConfigureHttpJsonOptions(o =>
{
    o.SerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase;
    o.SerializerOptions.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.CamelCase));
});

builder.Services.AddSingleton<IPasswordHasher<PanelUser>, PasswordHasher<PanelUser>>();
builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
    .AddCookie(SessionCookie.Configure);
builder.Services.AddAuthorizationBuilder()
    .SetFallbackPolicy(new Microsoft.AspNetCore.Authorization.AuthorizationPolicyBuilder()
        .RequireAuthenticatedUser().Build())
    .AddPolicy(WorkspaceEndpoints.ManagePolicy, p =>
        p.RequireRole(nameof(PanelRole.Owner), nameof(PanelRole.Admin)));

builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    o.OnRejected = (ctx, ct) => new ValueTask(ctx.HttpContext.Response.WriteAsJsonAsync(
        new ApiError("rate_limited", "Too many attempts. Wait a minute and try again."), ct));
    o.AddPolicy(AuthEndpoints.SignInLimit, http => RateLimitPartition.GetFixedWindowLimiter(
        http.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = http.RequestServices.GetRequiredService<IConfiguration>()
                .GetValue("RateLimits:SignInPerMinute", 10),
            Window = TimeSpan.FromMinutes(1),
        }));
});

if (config.GetValue("Http:TrustProxy", false))
{
    // Behind Caddy in docker compose: the API port is never published, so the proxy is the only caller.
    builder.Services.Configure<ForwardedHeadersOptions>(o =>
    {
        o.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
        o.KnownIPNetworks.Clear();
        o.KnownProxies.Clear();
    });
}

if (role.RunsWorker()) builder.Services.AddHostedService<WorkerHeartbeat>();

var app = builder.Build();

await using (var scope = app.Services.CreateAsyncScope())
{
    var db = scope.ServiceProvider.GetRequiredService<SponsorBotDbContext>();
    await DatabaseMigrator.MigrateAsync(db, app.Logger);

    if (ResetPasswordCommand.IsRequested(args))
    {
        Environment.ExitCode = await ResetPasswordCommand.RunAsync(scope.ServiceProvider, args, Console.Out);
        return;
    }
}

if (config.GetValue("Http:TrustProxy", false)) app.UseForwardedHeaders();

app.UseExceptionHandler(errors => errors.Run(async http =>
{
    var error = http.Features.Get<IExceptionHandlerFeature>()?.Error;
    if (error is BadHttpRequestException bad)
    {
        http.Response.StatusCode = bad.StatusCode;
        await http.Response.WriteAsJsonAsync(new ApiError("bad_request", "The request couldn't be read."));
        return;
    }
    http.Response.StatusCode = StatusCodes.Status500InternalServerError;
    await http.Response.WriteAsJsonAsync(new ApiError("server_error", "Something went wrong on the server."));
}));

app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();

app.MapHealth();

if (role.ServesApi())
{
    var api = app.MapGroup("/api");
    api.MapSetup();
    api.MapAuth();
    api.MapAccount();
    api.MapWorkspace();
    api.MapSystem(role);
}

app.Logger.LogInformation("Sponsor Bot {Version} started as {Role}", SystemEndpoints.Version, role);
await app.RunAsync();

/// <summary>Visible to the integration tests' WebApplicationFactory.</summary>
public partial class Program;
