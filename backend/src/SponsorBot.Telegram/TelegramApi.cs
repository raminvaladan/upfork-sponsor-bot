using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace SponsorBot.Telegram;

public sealed class TelegramOptions
{
    /// <summary>The Bot API server. A self-hosted Bot API server or a relay goes here.</summary>
    public string ApiBaseUrl { get; set; } = "https://api.telegram.org";

    /// <summary>Optional proxy for every Telegram call, e.g. "socks5://127.0.0.1:1080" or "http://proxy:3128".</summary>
    public string? Proxy { get; set; }

    /// <summary>Development only: answer every call from an in-process fake Telegram instead of the real one.</summary>
    public bool UseFake { get; set; }

    /// <summary>With UseFake: invent visitors who start the bots, so the panel has something to show.</summary>
    public bool FakeTraffic { get; set; }

    /// <summary>With FakeTraffic: the wait between made-up visitors to each bot, in seconds (a public demo slows it down).</summary>
    public int FakeTrafficMinSeconds { get; set; } = 4;

    public int FakeTrafficMaxSeconds { get; set; } = 12;

    /// <summary>With UseFake: how long each call takes, in milliseconds (load tests).</summary>
    public int FakeLatencyMs { get; set; }

    /// <summary>With UseFake: public channel usernames every process knows from the start (load tests run several).</summary>
    public string[] FakeChannels { get; set; } = [];

    public static readonly TimeSpan CallTimeout = TimeSpan.FromSeconds(20);
}

/// <summary>
/// A small Bot API client: one method per call Sponsor Bot makes, plus <see cref="CallAsync"/> for the outbox, which
/// sends whatever method a queued message names. The token travels in the URL, so it never goes into logs here.
/// </summary>
public sealed partial class TelegramApi(HttpClient http, TelegramOptions options)
{
    /// <summary>Every update type Sponsor Bot reads. chat_member only arrives when it's asked for explicitly.</summary>
    public static readonly string[] AllowedUpdates =
        ["message", "callback_query", "my_chat_member", "chat_member", "chat_join_request"];

    [GeneratedRegex(@"^\d{5,16}:[A-Za-z0-9_-]{30,64}$")]
    private static partial Regex TokenShape();

    public static bool IsWellFormedToken(string? token) => token is not null && TokenShape().IsMatch(token.Trim());

    /// <summary>The bot's own Telegram id is the part of the token before the colon.</summary>
    public static long BotIdFromToken(string token) => long.Parse(token.AsSpan(0, token.IndexOf(':')));

    public Task<TgUser> GetMeAsync(string token, CancellationToken ct) =>
        CallAsync<TgUser>(token, "getMe", null, ct);

    public Task SetWebhookAsync(string token, string url, string secret, CancellationToken ct) =>
        CallAsync<bool>(token, "setWebhook", new JsonObject
        {
            ["url"] = url,
            ["secret_token"] = secret,
            ["allowed_updates"] = new JsonArray(AllowedUpdates.Select(u => (JsonNode)u!).ToArray()),
            ["max_connections"] = 40,
            ["drop_pending_updates"] = false,
        }, ct);

    public Task DeleteWebhookAsync(string token, CancellationToken ct) =>
        CallAsync<bool>(token, "deleteWebhook", new JsonObject { ["drop_pending_updates"] = false }, ct);

    public Task<TgWebhookInfo> GetWebhookInfoAsync(string token, CancellationToken ct) =>
        CallAsync<TgWebhookInfo>(token, "getWebhookInfo", null, ct);

    /// <summary>Long polling. Returns the raw updates so they can be stored exactly as Telegram sent them.</summary>
    public async Task<JsonElement[]> GetUpdatesAsync(string token, long offset, int timeoutSeconds, CancellationToken ct)
    {
        var payload = new JsonObject
        {
            ["offset"] = offset,
            ["timeout"] = timeoutSeconds,
            ["limit"] = 100,
            ["allowed_updates"] = new JsonArray(AllowedUpdates.Select(u => (JsonNode)u!).ToArray()),
        };
        var result = await CallRawAsync(token, "getUpdates", payload, TimeSpan.FromSeconds(timeoutSeconds + 15), ct);
        return result.EnumerateArray().Select(e => e.Clone()).ToArray();
    }

    public Task<TgUserProfilePhotos> GetUserProfilePhotosAsync(string token, long userId, CancellationToken ct) =>
        CallAsync<TgUserProfilePhotos>(token, "getUserProfilePhotos",
            new JsonObject { ["user_id"] = userId, ["limit"] = 1 }, ct);

    public Task<TgFile> GetFileAsync(string token, string fileId, CancellationToken ct) =>
        CallAsync<TgFile>(token, "getFile", new JsonObject { ["file_id"] = fileId }, ct);

    /// <summary>A chat by "@username" or numeric id.</summary>
    public Task<TgChatFullInfo> GetChatAsync(string token, string chatId, CancellationToken ct) =>
        CallAsync<TgChatFullInfo>(token, "getChat", new JsonObject { ["chat_id"] = ChatIdNode(chatId) }, ct);

    /// <summary>Someone's membership of a chat. About other people, only reliable when the bot is an admin there.</summary>
    public Task<TgChatMember> GetChatMemberAsync(string token, long chatId, long userId, CancellationToken ct) =>
        CallAsync<TgChatMember>(token, "getChatMember", new JsonObject { ["chat_id"] = chatId, ["user_id"] = userId }, ct);

    public Task<int> GetChatMemberCountAsync(string token, long chatId, CancellationToken ct) =>
        CallAsync<int>(token, "getChatMemberCount", new JsonObject { ["chat_id"] = chatId }, ct);

    /// <summary>
    /// A new invite link with a name of up to 32 characters, optionally one that asks to join instead of joining.
    /// Needs the "invite users" right.
    /// </summary>
    public Task<TgChatInviteLink> CreateChatInviteLinkAsync(string token, long chatId, string name, CancellationToken ct,
        bool createsJoinRequest = false) =>
        CallAsync<TgChatInviteLink>(token, "createChatInviteLink", new JsonObject
        {
            ["chat_id"] = chatId,
            ["name"] = name.Length <= 32 ? name : name[..32],
            ["creates_join_request"] = createsJoinRequest,
        }, ct);

    public Task RevokeChatInviteLinkAsync(string token, long chatId, string inviteLink, CancellationToken ct) =>
        CallAsync<TgChatInviteLink>(token, "revokeChatInviteLink",
            new JsonObject { ["chat_id"] = chatId, ["invite_link"] = inviteLink }, ct);

    private static JsonNode ChatIdNode(string chatId) =>
        long.TryParse(chatId, out var id) ? JsonValue.Create(id) : JsonValue.Create(chatId);

    /// <summary>Downloads a file Telegram has already prepared with getFile (bots may download up to 20 MB).</summary>
    public async Task<byte[]> DownloadFileAsync(string token, string filePath, long maxBytes, CancellationToken ct)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TelegramOptions.CallTimeout);
        try
        {
            using var response = await http.GetAsync($"{Base}/file/bot{token}/{filePath}",
                HttpCompletionOption.ResponseHeadersRead, timeout.Token);
            if (!response.IsSuccessStatusCode)
                throw new TelegramException((int)response.StatusCode, "The file couldn't be downloaded.");
            if (response.Content.Headers.ContentLength > maxBytes)
                throw new TelegramException(413, "The file is larger than allowed.");
            var bytes = await response.Content.ReadAsByteArrayAsync(timeout.Token);
            return bytes.Length > maxBytes ? throw new TelegramException(413, "The file is larger than allowed.") : bytes;
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException && !ct.IsCancellationRequested)
        {
            throw new TelegramException(0, "Telegram couldn't be reached.", inner: ex);
        }
    }

    /// <summary>Any method with a JSON payload; the result comes back as raw JSON.</summary>
    public Task<JsonElement> CallRawAsync(string token, string method, JsonNode? payload, CancellationToken ct) =>
        CallRawAsync(token, method, payload, TelegramOptions.CallTimeout, ct);

    public async Task<T> CallAsync<T>(string token, string method, JsonNode? payload, CancellationToken ct)
    {
        var result = await CallRawAsync(token, method, payload, TelegramOptions.CallTimeout, ct);
        return result.Deserialize<T>(TelegramJson.Options)
            ?? throw new TelegramException(0, $"Telegram's answer to {method} couldn't be read.");
    }

    private string Base => options.ApiBaseUrl.TrimEnd('/');

    /// <summary>
    /// A file to upload with a call, in place of a file id or URL: <c>{"attach": base64, "name": "pay.png"}</c>. A payload
    /// with one goes as multipart form data (the rest of its fields as text or JSON), which is how the Bot API takes new
    /// files; everything else goes as JSON.
    /// </summary>
    public static JsonObject Attachment(byte[] data, string name) => new() { ["attach"] = Convert.ToBase64String(data), ["name"] = name };

    private static HttpContent Content(JsonNode? payload)
    {
        if (payload is not JsonObject fields || !fields.Any(f => f.Value is JsonObject o && o.ContainsKey("attach")))
            return JsonContent.Create(payload ?? new JsonObject());
        var form = new MultipartFormDataContent();
        foreach (var (name, value) in fields)
        {
            if (value is JsonObject file && file["attach"]?.GetValue<string>() is { } data)
            {
                var bytes = new ByteArrayContent(Convert.FromBase64String(data));
                form.Add(bytes, name, file["name"]?.GetValue<string>() ?? name);
            }
            else if (value is not null)
            {
                form.Add(new StringContent(value is JsonValue v && v.TryGetValue<string>(out var text) ? text : value.ToJsonString()), name);
            }
        }
        return form;
    }

    private async Task<JsonElement> CallRawAsync(string token, string method, JsonNode? payload, TimeSpan limit,
        CancellationToken ct)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(limit);
        HttpResponseMessage response;
        try
        {
            response = await http.PostAsync($"{Base}/bot{token}/{method}", Content(payload), timeout.Token);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException && !ct.IsCancellationRequested)
        {
            throw new TelegramException(0, "Telegram couldn't be reached.", inner: ex);
        }

        using (response)
        {
            JsonDocument body;
            try
            {
                body = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(timeout.Token),
                    cancellationToken: timeout.Token);
            }
            catch (JsonException ex)
            {
                throw new TelegramException((int)response.StatusCode, "Telegram's answer wasn't JSON.", inner: ex);
            }

            using (body)
            {
                var root = body.RootElement;
                if (root.TryGetProperty("ok", out var ok) && ok.GetBoolean() && root.TryGetProperty("result", out var result))
                    return result.Clone();

                var code = root.TryGetProperty("error_code", out var c) ? c.GetInt32() : (int)response.StatusCode;
                var description = root.TryGetProperty("description", out var d) ? d.GetString() ?? "" : "Unknown error";
                int? retryAfter = root.TryGetProperty("parameters", out var p) && p.TryGetProperty("retry_after", out var r)
                    ? r.GetInt32()
                    : null;
                throw new TelegramException(code, description, retryAfter);
            }
        }
    }
}
