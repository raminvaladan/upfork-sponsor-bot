using System.Net;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using SponsorBot.Core.Accounts;
using SponsorBot.Data;
using SponsorBot.Host.Features.Account;
using SponsorBot.Host.Features.AdShop;
using SponsorBot.Host.Features.Auth;
using SponsorBot.Host.Features.Bots;
using SponsorBot.Host.Features.Broadcasts;
using SponsorBot.Host.Features.Campaigns;
using SponsorBot.Host.Features.Gate;
using SponsorBot.Host.Features.Library;
using SponsorBot.Host.Features.Overview;
using SponsorBot.Host.Features.Queue;
using SponsorBot.Host.Features.Setup;
using SponsorBot.Host.Features.Statistics;
using SponsorBot.Host.Features.Team;
using SponsorBot.Host.Features.System;
using SponsorBot.Host.Features.Users;
using SponsorBot.Host.Features.Workspace;
using SponsorBot.Host.Infrastructure;
using SponsorBot.Telegram;
using SponsorBot.Telegram.Fake;
using SponsorBot.Tron;

var builder = WebApplication.CreateBuilder(args);
var config = builder.Configuration;
var role = HostRoles.Parse(config["Role"]);

// One connection pool for EF and the queues' hand-written SQL. Read when first needed rather than here, so test
// hosts can supply their own database.
builder.Services.AddSingleton(services => new NpgsqlDataSourceBuilder(DatabaseConnection.WithDefaults(
    services.GetRequiredService<IConfiguration>().GetConnectionString("Postgres")
    ?? throw new InvalidOperationException("Set ConnectionStrings:Postgres (ConnectionStrings__Postgres)."))).Build());
builder.Services.AddDbContextPool<SponsorBotDbContext>((services, o) =>
    o.UseNpgsql(services.GetRequiredService<NpgsqlDataSource>()));
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddMemoryCache();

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
builder.Services.AddSingleton<SetupCode>();
builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
    .AddCookie(SessionCookie.Configure);
builder.Services.AddAuthorizationBuilder()
    .SetFallbackPolicy(new Microsoft.AspNetCore.Authorization.AuthorizationPolicyBuilder()
        .RequireAuthenticatedUser().Build())
    .AddPolicy(WorkspaceEndpoints.ManagePolicy, p =>
        p.RequireRole(nameof(PanelRole.Owner), nameof(PanelRole.Admin)))
    .AddPolicy(WorkspaceEndpoints.OperatePolicy, p =>
        p.RequireRole(nameof(PanelRole.Owner), nameof(PanelRole.Admin), nameof(PanelRole.Operator)))
    .AddPolicy(WorkspaceEndpoints.StaffPolicy, p =>
        p.RequireRole(nameof(PanelRole.Owner), nameof(PanelRole.Admin), nameof(PanelRole.Operator)))
    // Workspace-wide settings: an owner or admin who isn't limited to some bots.
    .AddPolicy(WorkspaceEndpoints.FullPolicy, p => p
        .RequireRole(nameof(PanelRole.Owner), nameof(PanelRole.Admin))
        .RequireAssertion(ctx => !ctx.User.HasClaim(c => c.Type == ClaimsExtensions.BotClaim)));

builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    o.OnRejected = (ctx, ct) => new ValueTask(ctx.HttpContext.Response.WriteAsJsonAsync(
        new ApiError("rate_limited", Words.T("Too many attempts. Wait a minute and try again.",
            "تلاش‌ها زیاد شد. یک دقیقه صبر کنید و دوباره امتحان کنید.")), ct));
    o.AddPolicy(AuthEndpoints.SignInLimit, http => RateLimitPartition.GetFixedWindowLimiter(
        http.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = http.RequestServices.GetRequiredService<IConfiguration>()
                .GetValue("RateLimits:SignInPerMinute", 10),
            Window = TimeSpan.FromMinutes(1),
        }));
    // Sponsor report pages are public: generous, but not unlimited.
    o.AddApiLimits(config);
    o.AddPolicy(CampaignEndpoints.ReportLimit, http => RateLimitPartition.GetFixedWindowLimiter(
        http.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 120, Window = TimeSpan.FromMinutes(1) }));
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

// A public demo (Demo:Enabled) runs the fake Telegram in production, offers a shared account and closes a few things.
var demo = config.GetSection("Demo").Get<DemoOptions>() ?? new DemoOptions();
builder.Services.AddSingleton(demo);

// Telegram: the real Bot API (optionally through a proxy), or the in-process fake for development and demos.
var telegram = config.GetSection("Telegram").Get<TelegramOptions>() ?? new TelegramOptions();
if (telegram.UseFake && builder.Environment.IsProduction() && !demo.Enabled)
    throw new InvalidOperationException("Telegram:UseFake is for development and demos only.");
builder.Services.AddSingleton(telegram);
builder.Services.AddSingleton(_ =>
{
    var fake = new FakeTelegram
    {
        AcceptAnyToken = true, SimulateTraffic = telegram.FakeTraffic, Latency = TimeSpan.FromMilliseconds(telegram.FakeLatencyMs),
        TrafficEverySeconds = (telegram.FakeTrafficMinSeconds, Math.Max(telegram.FakeTrafficMinSeconds + 1, telegram.FakeTrafficMaxSeconds)),
    };
    fake.AddPublicChannels(telegram.FakeChannels);
    return fake;
});
builder.Services.AddHttpClient<TelegramApi>(http => http.Timeout = Timeout.InfiniteTimeSpan)
    // The Bot API carries the token in the URL, and HttpClient's default logging writes every URL: never log here.
    .RemoveAllLoggers()
    .ConfigurePrimaryHttpMessageHandler(services =>
    {
        if (telegram.UseFake) return services.GetRequiredService<FakeTelegram>();
        // Opening a TLS connection to Telegram can cost seconds on slow routes: keep them open while a bot is quiet.
        var handler = new SocketsHttpHandler
        {
            PooledConnectionLifetime = TimeSpan.FromMinutes(30),
            PooledConnectionIdleTimeout = TimeSpan.FromMinutes(15),
        };
        if (!string.IsNullOrWhiteSpace(telegram.Proxy))
        {
            handler.Proxy = new WebProxy(telegram.Proxy);
            handler.UseProxy = true;
        }
        return handler;
    });

// TRON: TronGrid, with the network and key from the shop's payment settings on every call. The key goes in a header,
// but HttpClient's logging stays off here too.
builder.Services.AddHttpClient<TronGridClient>(http => http.Timeout = Timeout.InfiniteTimeSpan).RemoveAllLoggers();
builder.Services.AddHttpClient<TrxPriceClient>(http => http.Timeout = Timeout.InfiniteTimeSpan).RemoveAllLoggers();
builder.Services.AddScoped<TrxRates>();

builder.Services.AddSingleton<BotSecrets>();
builder.Services.AddSingleton<BotDirectory>();
builder.Services.AddSingleton<BotHealth>();
builder.Services.AddSingleton<LeaseStore>();
builder.Services.AddSingleton<InboxIntake>();
builder.Services.AddSingleton<Signals>();
// Every role writes to the queues, so every role sends their wake-ups.
builder.Services.AddSingleton<Notifier>();
builder.Services.AddHostedService(services => services.GetRequiredService<Notifier>());
builder.Services.AddScoped<Outbox>();
builder.Services.AddScoped<UpdateHandler>();
builder.Services.AddScoped<BotService>();
builder.Services.AddScoped<DeliveryService>();
builder.Services.AddScoped<UploadDesk>();
builder.Services.AddSingleton<Membership>();
builder.Services.AddScoped<BotProfiles>();
builder.Services.AddScoped<GateService>();
builder.Services.AddScoped<ChannelService>();
builder.Services.AddScoped<ChannelClaims>();
builder.Services.AddScoped<CampaignService>();
builder.Services.AddSingleton<CampaignClock>();
builder.Services.AddScoped<AdCalendar>();
builder.Services.AddScoped<RateCardService>();
builder.Services.AddScoped<PaymentStore>();
builder.Services.AddScoped<AdNotices>();
builder.Services.AddScoped<AdOrderService>();
builder.Services.AddScoped<AdPaymentService>();
builder.Services.AddScoped<AdRunService>();
builder.Services.AddScoped<AdDesk>();
builder.Services.AddScoped<AdCommands>();
builder.Services.AddSingleton<AdShopClock>();
builder.Services.AddSingleton<AdShopRunner>();
builder.Services.AddScoped<TwoStep>();
builder.Services.AddScoped<StatsLog>();
builder.Services.AddScoped<StatisticsQuery>();
builder.Services.AddSingleton<StatsRollup>();
builder.Services.AddScoped<BroadcastService>();
builder.Services.AddScoped<ChannelPostService>();
builder.Services.AddSingleton<BroadcastRunner>();
builder.Services.AddTransient<BotSender>();
builder.Services.AddTransient<BotPoller>();

if (role.RunsWorker())
{
    builder.Services.AddHostedService<WorkerHeartbeat>();
    builder.Services.AddHostedService(services => services.GetRequiredService<Signals>());
    builder.Services.AddHostedService<InboxProcessor>();
    builder.Services.AddHostedService<BotRunner>();
    builder.Services.AddHostedService<Janitor>();
    builder.Services.AddHostedService<DeletionSweeper>();
    builder.Services.AddHostedService<ChannelWatch>();
    builder.Services.AddHostedService(services => services.GetRequiredService<CampaignClock>());
    builder.Services.AddHostedService(services => services.GetRequiredService<AdShopClock>());
    builder.Services.AddHostedService(services => services.GetRequiredService<AdShopRunner>());
    builder.Services.AddHostedService(services => services.GetRequiredService<StatsRollup>());
    builder.Services.AddHostedService(services => services.GetRequiredService<BroadcastRunner>());
}

var app = builder.Build();

await using (var scope = app.Services.CreateAsyncScope())
{
    var db = scope.ServiceProvider.GetRequiredService<SponsorBotDbContext>();
    await DatabaseMigrator.MigrateAsync(db, app.Logger);

    if (telegram.UseFake)
    {
        // Development and demos: the fake Telegram starts empty each time. Tell it the channels the database knows, or
        // checking them by id would find nothing and mark every one gone (and pause the campaigns in them), and the bots,
        // or it would rename them.
        var fake = scope.ServiceProvider.GetRequiredService<FakeTelegram>();
        foreach (var channel in await db.Channels.Where(c => c.Username != null)
                     .Select(c => new { c.ChatId, c.Username, c.Title, c.MemberCount }).ToListAsync())
            fake.AddKnownChannel(channel.ChatId, channel.Username!, channel.Title, channel.MemberCount);
        var secrets = scope.ServiceProvider.GetRequiredService<BotSecrets>();
        foreach (var bot in await db.Bots.Select(b => new { b.TokenProtected, b.Username, b.Name, Photo = db.BotPhotos.Any(p => p.BotId == b.Id) })
                     .ToListAsync())
        {
            try { fake.AddKnownBot(secrets.Unprotect(bot.TokenProtected), bot.Username, bot.Name, bot.Photo); }
            catch (System.Security.Cryptography.CryptographicException) { } // another key ring's token: the fake makes it up
        }
    }

    if (ResetPasswordCommand.IsRequested(args))
    {
        Environment.ExitCode = await ResetPasswordCommand.RunAsync(scope.ServiceProvider, args, Console.Out);
        return;
    }
    if (MakeOwnerCommand.IsRequested(args))
    {
        Environment.ExitCode = await MakeOwnerCommand.RunAsync(scope.ServiceProvider, args, Console.Out);
        return;
    }
    if (ListUsersCommand.IsRequested(args))
    {
        Environment.ExitCode = await ListUsersCommand.RunAsync(scope.ServiceProvider, Console.Out);
        return;
    }

    // Started without SETUP_CODE (install.sh always sets one): the code this process made up is the only way in.
    var setupCode = scope.ServiceProvider.GetRequiredService<SetupCode>();
    if (role.ServesApi() && setupCode.Generated && !await db.PanelUsers.AnyAsync())
        app.Logger.LogWarning("No owner yet. The panel's setup asks for this code: {SetupCode} (it changes when the api " +
            "restarts; set SETUP_CODE in deploy/.env to choose one)", setupCode.Expected);
}

app.UseLanguage();
if (config.GetValue("Http:TrustProxy", false)) app.UseForwardedHeaders();

app.UseExceptionHandler(errors => errors.Run(async http =>
{
    var error = http.Features.Get<IExceptionHandlerFeature>()?.Error;
    if (error is BadHttpRequestException bad)
    {
        http.Response.StatusCode = bad.StatusCode;
        await http.Response.WriteAsJsonAsync(new ApiError("bad_request",
            Words.T("The request couldn't be read.", "درخواست خوانده نشد.")));
        return;
    }
    http.Response.StatusCode = StatusCodes.Status500InternalServerError;
    await http.Response.WriteAsJsonAsync(new ApiError("server_error",
        Words.T("Something went wrong on the server.", "مشکلی در سرور پیش آمد.")));
}));

app.UseSecurityHeaders();
if (demo.Enabled) app.UseDemoGuard();
app.UseAuthentication();
app.UseBotScope();
app.UseAuthorization();
app.UseRateLimiter();

app.MapHealth();

if (role.ServesApi())
{
    app.MapTelegramWebhook();

    // Who reaches what: everyone signed in (viewers too) the Overview, Statistics and their own account; operators
    // and up everything they run; owners and admins the audience. Each endpoint narrows it further where it changes
    // things (WorkspaceEndpoints' policies).
    var api = app.MapGroup("/api");
    api.MapSetup();
    api.MapAuth();
    api.MapAccount();
    api.MapTeam();
    api.MapAudit();
    api.MapWorkspace();
    api.MapSystem(role);
    api.MapBackups();
    api.MapBots();
    api.MapOverview();
    api.MapStatistics();

    var staff = api.MapGroup("").RequireAuthorization(WorkspaceEndpoints.StaffPolicy);
    staff.MapLibrary();
    staff.MapGate();
    staff.MapCampaigns();
    staff.MapAdShop();
    staff.MapAdOrders();
    staff.MapAdPayments();
    staff.MapExports();
    staff.MapChannelPosts();

    var managers = api.MapGroup("").RequireAuthorization(WorkspaceEndpoints.ManagePolicy);
    managers.MapUsers();
    managers.MapBroadcasts();
}

app.Logger.LogInformation("Sponsor Bot {Version} started as {Role}{Fake}", SystemEndpoints.Version, role,
    telegram.UseFake ? ", with the fake Telegram" : "");
await app.RunAsync();

/// <summary>Visible to the integration tests' WebApplicationFactory.</summary>
public partial class Program;
