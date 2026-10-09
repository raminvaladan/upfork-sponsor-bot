using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using SponsorBot.Host.Features.Queue;

namespace SponsorBot.Host.Features.Bots;

/// <summary>
/// Where Telegram delivers a webhook bot's updates: /tg/{bot id}. The secret Telegram sends must match the bot's;
/// the update goes into the inbox and Telegram gets its 200 at once.
/// </summary>
public static class WebhookEndpoint
{
    public const string SecretHeader = "X-Telegram-Bot-Api-Secret-Token";

    public static void MapTelegramWebhook(this IEndpointRouteBuilder app)
    {
        app.MapPost("/tg/{botId:guid}", async (Guid botId, HttpRequest request, BotDirectory directory, InboxIntake intake,
            CancellationToken ct) =>
        {
            var bot = await directory.GetAsync(botId, ct);
            if (bot is null) return Results.NotFound();
            if (!SameSecret(request.Headers[SecretHeader].ToString(), bot.WebhookSecret)) return Results.Unauthorized();

            JsonDocument update;
            try
            {
                update = await JsonDocument.ParseAsync(request.Body, cancellationToken: ct);
            }
            catch (JsonException)
            {
                return Results.BadRequest();
            }

            using (update) await intake.AcceptAsync(botId, [update.RootElement], ct);
            return Results.Ok();
        })
        .AllowAnonymous()
        .WithMetadata(new RequestSizeLimitAttribute(1_048_576))
        .ExcludeFromDescription();
    }

    private static bool SameSecret(string given, string expected) =>
        CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(given), Encoding.UTF8.GetBytes(expected));
}
