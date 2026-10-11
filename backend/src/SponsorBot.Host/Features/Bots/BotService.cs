using Microsoft.EntityFrameworkCore;
using Npgsql;
using SponsorBot.Core.Bots;
using SponsorBot.Data;
using SponsorBot.Telegram;

namespace SponsorBot.Host.Features.Bots;

/// <summary>A reason an action on a bot can't go ahead, worded for the owner.</summary>
public sealed class BotProblem(int status, string code, string message, string? field = null) : Exception(message)
{
    public int Status { get; } = status;
    public string Code { get; } = code;
    public string? Field { get; } = field;
}

/// <summary>What the panel does to bots: connect, switch mode, pause, resume, replace the token, refresh, remove.</summary>
public sealed class BotService(SponsorBotDbContext db, TelegramApi api, BotSecrets secrets, BotDirectory directory,
    IConfiguration config, TimeProvider clock, ILogger<BotService> logger)
{
    public const long MaxPhotoBytes = 1_000_000;

    /// <summary>The panel's public HTTPS address; webhooks need it. Unset on development machines.</summary>
    public string? PublicUrl =>
        config["PublicUrl"] is { Length: > 0 } url && url.StartsWith("https://", StringComparison.OrdinalIgnoreCase)
            ? url.TrimEnd('/')
            : null;

    public string? WebhookUrlFor(Guid botId) => PublicUrl is { } url ? $"{url}/tg/{botId:N}" : null;

    /// <summary>Asks Telegram who a token belongs to, without saving anything.</summary>
    public async Task<TgUser> InspectAsync(string? token, CancellationToken ct)
    {
        var clean = CleanToken(token);
        var me = await Telegram(() => api.GetMeAsync(clean, ct), tokenField: "token");
        if (!me.IsBot || string.IsNullOrEmpty(me.Username))
            throw new BotProblem(400, "invalid", Words.T("That token isn't a bot's.", "این توکن مال یک ربات نیست."), "token");
        return me;
    }

    public async Task<bool> IsConnectedAsync(long telegramId, CancellationToken ct) =>
        await db.Bots.AnyAsync(b => b.TelegramId == telegramId, ct);

    public async Task<Bot> ConnectAsync(string? token, BotMode mode, Lang language, CancellationToken ct)
    {
        if (mode == BotMode.Webhook && PublicUrl is null) throw NoPublicUrl();
        var clean = CleanToken(token);
        var me = await InspectAsync(clean, ct);
        if (await IsConnectedAsync(me.Id, ct))
            throw new BotProblem(409, "already_connected", Words.T($"@{me.Username} is already connected.",
                $"ربات @{me.Username} از قبل وصل است."), "token");

        var now = clock.GetUtcNow();
        var bot = new Bot
        {
            TelegramId = me.Id,
            Username = me.Username!,
            Name = Name(me),
            TokenProtected = secrets.Protect(clean),
            TokenHint = Bot.HintFor(clean),
            WebhookSecretProtected = secrets.Protect(BotSecrets.NewWebhookSecret()),
            Mode = mode,
            Language = language,
            CreatedAt = now,
            UpdatedAt = now,
        };
        db.Bots.Add(bot);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            throw new BotProblem(409, "already_connected", Words.T($"@{me.Username} is already connected.",
                $"ربات @{me.Username} از قبل وصل است."), "token");
        }

        try
        {
            await ApplyModeAsync(bot, clean, ct);
        }
        catch
        {
            // Telegram refused the webhook: don't leave a half-connected bot behind.
            db.Bots.Remove(bot);
            await db.SaveChangesAsync(CancellationToken.None);
            throw;
        }

        await RefreshPhotoAsync(bot, clean, ct);
        return bot;
    }

    public async Task SetModeAsync(Bot bot, BotMode mode, CancellationToken ct)
    {
        if (mode == BotMode.Webhook && PublicUrl is null) throw NoPublicUrl();
        if (bot.Mode == mode) return;
        if (bot.Status == BotStatus.Active) await ApplyModeAsync(bot, Token(bot), ct, mode);
        bot.Mode = mode;
        await TouchAsync(bot, ct);
    }

    public async Task PauseAsync(Bot bot, CancellationToken ct)
    {
        if (bot.Status == BotStatus.Paused) return;
        if (bot.Mode == BotMode.Webhook && bot.Status == BotStatus.Active)
        {
            try
            {
                await api.DeleteWebhookAsync(Token(bot), ct);
            }
            catch (TelegramException e)
            {
                // Pausing must work even when Telegram can't be reached; updates that still arrive wait in the inbox.
                logger.LogWarning("Bot {BotId}: couldn't remove the webhook while pausing: {Error}", bot.Id, e.Description);
            }
        }
        bot.Status = BotStatus.Paused;
        bot.StatusDetail = null;
        await TouchAsync(bot, ct);
    }

    public async Task ResumeAsync(Bot bot, CancellationToken ct)
    {
        if (bot.Status == BotStatus.Active) return;
        if (bot.Mode == BotMode.Webhook && PublicUrl is null) throw NoPublicUrl();
        await ApplyModeAsync(bot, Token(bot), ct);
        bot.Status = BotStatus.Active;
        bot.StatusDetail = null;
        await TouchAsync(bot, ct);
    }

    /// <summary>A new token for the same bot (after /revoke in BotFather). Brings a refused bot back.</summary>
    public async Task ReplaceTokenAsync(Bot bot, string? token, CancellationToken ct)
    {
        var clean = CleanToken(token);
        var me = await InspectAsync(clean, ct);
        if (me.Id != bot.TelegramId)
            throw new BotProblem(400, "invalid", Words.T($"This token belongs to @{me.Username}, not @{bot.Username}.",
                $"این توکن مال @{me.Username} است، نه @{bot.Username}."), "token");

        bot.TokenProtected = secrets.Protect(clean);
        bot.TokenHint = Bot.HintFor(clean);
        bot.WebhookSecretProtected = secrets.Protect(BotSecrets.NewWebhookSecret());
        bot.Username = me.Username!;
        bot.Name = Name(me);
        if (bot.Status != BotStatus.Paused)
        {
            await ApplyModeAsync(bot, clean, ct);
            bot.Status = BotStatus.Active;
            bot.StatusDetail = null;
        }
        await TouchAsync(bot, ct);
        await RefreshPhotoAsync(bot, clean, ct);
    }

    /// <summary>Reads the bot's name and photo again, after they were changed in BotFather.</summary>
    public async Task RefreshAsync(Bot bot, CancellationToken ct)
    {
        var token = Token(bot);
        var me = await Telegram(() => api.GetMeAsync(token, ct), tokenField: null);
        bot.Username = me.Username ?? bot.Username;
        bot.Name = Name(me);
        if (bot.Status == BotStatus.TokenInvalid)
        {
            bot.Status = BotStatus.Active;
            bot.StatusDetail = null;
            await ApplyModeAsync(bot, token, ct);
        }
        await TouchAsync(bot, ct);
        await RefreshPhotoAsync(bot, token, ct);
    }

    public async Task RemoveAsync(Bot bot, CancellationToken ct)
    {
        if (bot.Mode == BotMode.Webhook && bot.Status != BotStatus.TokenInvalid)
        {
            try
            {
                await api.DeleteWebhookAsync(Token(bot), ct);
            }
            catch (TelegramException e)
            {
                logger.LogWarning("Bot {BotId}: couldn't remove the webhook while removing the bot: {Error}", bot.Id,
                    e.Description);
            }
        }
        // Its ad orders go with it: the places they hold in the calendar are given back first.
        var now = clock.GetUtcNow();
        await db.Database.ExecuteSqlAsync($"""
            WITH gone AS (
                UPDATE ad_bookings b SET released_at = {now}, released_for = 'Cancelled', updated_at = {now}
                FROM ad_orders o
                WHERE b.order_id = o.id AND o.bot_id = {bot.Id} AND b.released_at IS NULL
                RETURNING b.slot_id)
            UPDATE ad_slots s SET taken = s.taken - g.n, updated_at = {now}
            FROM (SELECT slot_id, count(*)::int AS n FROM gone GROUP BY slot_id) g
            WHERE s.id = g.slot_id
            """, ct);
        db.Bots.Remove(bot);
        await db.SaveChangesAsync(ct);
        directory.Forget(bot.Id);
    }

    /// <summary>Live answers from Telegram about the webhook, for the bot's page.</summary>
    public async Task<TgWebhookInfo> WebhookInfoAsync(Bot bot, CancellationToken ct) =>
        await Telegram(() => api.GetWebhookInfoAsync(Token(bot), ct), tokenField: null);

    public string Token(Bot bot) => secrets.Unprotect(bot.TokenProtected);

    private async Task ApplyModeAsync(Bot bot, string token, CancellationToken ct, BotMode? mode = null)
    {
        if ((mode ?? bot.Mode) == BotMode.Webhook)
        {
            var url = WebhookUrlFor(bot.Id) ?? throw NoPublicUrl();
            var secret = secrets.Unprotect(bot.WebhookSecretProtected);
            await Telegram(() => api.SetWebhookAsync(token, url, secret, ct), tokenField: null);
        }
        else
        {
            await Telegram(() => api.DeleteWebhookAsync(token, ct), tokenField: null);
        }
    }

    private async Task RefreshPhotoAsync(Bot bot, string token, CancellationToken ct)
    {
        try
        {
            var photos = await api.GetUserProfilePhotosAsync(token, bot.TelegramId, ct);
            var existing = await db.BotPhotos.SingleOrDefaultAsync(p => p.BotId == bot.Id, ct);
            if (photos.TotalCount == 0 || photos.Photos.Length == 0)
            {
                if (existing is not null) db.BotPhotos.Remove(existing);
                await db.SaveChangesAsync(ct);
                return;
            }

            // The smallest size that is still at least 160px, else the largest there is.
            var sizes = photos.Photos[0].OrderBy(s => s.Width).ToList();
            var size = sizes.FirstOrDefault(s => s.Width >= 160) ?? sizes[^1];
            var file = await api.GetFileAsync(token, size.FileId, ct);
            if (file.FilePath is null) return;
            var bytes = await api.DownloadFileAsync(token, file.FilePath, MaxPhotoBytes, ct);
            var type = Path.GetExtension(file.FilePath).ToLowerInvariant() switch
            {
                ".png" => "image/png",
                ".webp" => "image/webp",
                _ => "image/jpeg",
            };

            if (existing is null)
                db.BotPhotos.Add(new BotPhoto { BotId = bot.Id, Data = bytes, ContentType = type, UpdatedAt = clock.GetUtcNow() });
            else
            {
                existing.Data = bytes;
                existing.ContentType = type;
                existing.UpdatedAt = clock.GetUtcNow();
            }
            await db.SaveChangesAsync(ct);
        }
        catch (TelegramException e)
        {
            // A missing photo never stops anything: the panel shows initials instead.
            logger.LogInformation("Bot {BotId}: couldn't fetch its photo: {Error}", bot.Id, e.Description);
        }
    }

    private async Task TouchAsync(Bot bot, CancellationToken ct)
    {
        bot.UpdatedAt = clock.GetUtcNow();
        await db.SaveChangesAsync(ct);
        directory.Forget(bot.Id);
    }

    private static string CleanToken(string? token)
    {
        var clean = token?.Trim() ?? "";
        if (clean.Length == 0) throw new BotProblem(400, "invalid", Words.T("Paste the bot's token.",
            "توکن ربات را بچسبانید."), "token");
        if (!TelegramApi.IsWellFormedToken(clean))
            throw new BotProblem(400, "invalid",
                Words.T("That doesn't look like a bot token. It looks like 123456789:AAH4… and comes from @BotFather.",
                    "این به توکن ربات نمی‌ماند. شکلش مثل 123456789:AAH4… است و از \u200E@BotFather می‌آید."), "token");
        return clean;
    }

    private static string Name(TgUser me) => me.LastName is null ? me.FirstName : $"{me.FirstName} {me.LastName}";

    private BotProblem NoPublicUrl() => new(400, "invalid",
        Words.T("Webhooks need this panel's public HTTPS address, which isn't set on this server. Use long polling, or set PublicUrl.",
            "وب‌هوک به آدرس عمومی HTTPS این پنل نیاز دارد که روی این سرور تنظیم نشده است. از لانگ‌پولینگ استفاده کنید، یا PublicUrl را تنظیم کنید."),
        "mode");

    /// <summary>Runs a Telegram call and turns its failures into owner-readable problems.</summary>
    private static async Task<T> Telegram<T>(Func<Task<T>> call, string? tokenField)
    {
        try
        {
            return await call();
        }
        catch (TelegramException e) when (e.IsUnauthorized)
        {
            throw new BotProblem(400, "token_refused",
                Words.T("Telegram doesn't recognise this token. Copy it again from @BotFather; it may have been revoked.",
                    "تلگرام این توکن را نمی‌شناسد. دوباره آن را از \u200E@BotFather کپی کنید؛ شاید باطل شده باشد."), tokenField ?? "token");
        }
        catch (TelegramException e) when (e.ErrorCode == 0)
        {
            throw new BotProblem(502, "telegram_unreachable",
                Words.T("Telegram can't be reached from this server. Servers in Iran can't reach it: run the bot server elsewhere, or set Telegram:Proxy.",
                    "از این سرور به تلگرام دسترسی نیست. سرورهای داخل ایران به آن دسترسی ندارند: سرور ربات را جای دیگری اجرا کنید، یا Telegram:Proxy را تنظیم کنید."));
        }
        catch (TelegramException e)
        {
            throw new BotProblem(502, "telegram_error", Words.T($"Telegram said: {e.Description}",
                $"پاسخ تلگرام: {e.Description}"));
        }
    }

    private static Task Telegram(Func<Task> call, string? tokenField) =>
        Telegram<bool>(async () => { await call(); return true; }, tokenField);
}
