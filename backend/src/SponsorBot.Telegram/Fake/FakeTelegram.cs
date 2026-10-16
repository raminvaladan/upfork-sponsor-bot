using System.Collections.Concurrent;
using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace SponsorBot.Telegram.Fake;

/// <summary>
/// An in-memory Telegram that answers the Bot API calls Sponsor Bot makes. Tests plug it in as the HTTP handler of
/// <see cref="TelegramApi"/>, queue updates on it, and read back what the bot sent. In development it stands in for
/// Telegram entirely (Telegram:UseFake), and with <see cref="SimulateTraffic"/> it invents visitors.
/// </summary>
public sealed class FakeTelegram : HttpMessageHandler
{
    private readonly ConcurrentDictionary<string, FakeBot> _bots = new();
    private readonly ConcurrentDictionary<long, FakeChat> _chats = new();
    private readonly ConcurrentQueue<(string Method, Exception Error)> _failures = new();
    private long _nextMessageId = 1000;

    /// <summary>Accept any well-formed token as a new bot (development); tests register bots explicitly.</summary>
    public bool AcceptAnyToken { get; set; }

    /// <summary>Every few seconds, a made-up person starts each polling bot.</summary>
    public bool SimulateTraffic { get; set; }

    /// <summary>How long getUpdates waits when there is nothing to return (kept short so tests stay quick).</summary>
    public TimeSpan LongPollWait { get; set; } = TimeSpan.FromMilliseconds(250);

    /// <summary>
    /// How long every call takes, as the round trip to the real Telegram would (load tests: tens of milliseconds from a
    /// server in Europe). getUpdates waits on its own.
    /// </summary>
    public TimeSpan Latency { get; set; }

    private int _inFlight;
    private int _maxInFlight;

    /// <summary>With <see cref="Latency"/>: the most calls that were waiting on it at once (tests of parallel sending).</summary>
    public int MaxInFlight => Volatile.Read(ref _maxInFlight);

    /// <summary>
    /// A public channel the app already knows, under the id it knows it by (development: the database outlives the fake,
    /// and channels added before ids came from names have other ids). Every bot is a full admin there.
    /// </summary>
    public void AddKnownChannel(long id, string username, string title, int? members = null)
    {
        if (_chats.ContainsKey(id)) return;
        var chat = AddChat(id, title, username.TrimStart('@'), members: members ?? 800 + (int)(Math.Abs(id) % 89_000));
        chat.AnyBotIsAdmin = true;
    }

    /// <summary>
    /// A bot the app already knows (a demo's database outlives the fake), under its own token, username and name, so
    /// getMe answers what the panel shows instead of a made-up "Demo bot".
    /// </summary>
    public void AddKnownBot(string token, string username, string name, bool withPhoto = false)
    {
        var colon = token.IndexOf(':');
        if (colon <= 0 || !long.TryParse(token[..colon], out var id)) return;
        _bots.TryAdd(token, new FakeBot(id, username, name) { HasPhoto = withPhoto });
    }

    /// <summary>With <see cref="SimulateTraffic"/>: the wait between made-up visitors to each bot, in seconds.</summary>
    public (int Min, int Max) TrafficEverySeconds { get; set; } = (4, 12);

    /// <summary>How many calls and sent messages each bot keeps for reading back; older ones are dropped.</summary>
    public int Remember { get; set; } = 20_000;

    /// <summary>
    /// Makes these public usernames known up front (development), so a process that never looked one up by name still
    /// knows the channel by its id: several hosts sharing one database each have their own fake.
    /// </summary>
    public void AddPublicChannels(IEnumerable<string> usernames)
    {
        foreach (var username in usernames.Where(u => !string.IsNullOrWhiteSpace(u)))
            FindChat(new JsonObject { ["chat_id"] = "@" + username.Trim().TrimStart('@') });
    }

    /// <summary>Registers a bot and returns its token.</summary>
    public string AddBot(string username, string name, long? id = null, bool withPhoto = false)
    {
        var botId = id ?? Random.Shared.NextInt64(1_000_000_000, 9_000_000_000);
        var token = $"{botId}:{RandomSecret(35)}";
        _bots[token] = new FakeBot(botId, username, name) { HasPhoto = withPhoto };
        return token;
    }

    public FakeBot Bot(string token) => _bots[token];

    public FakeBot? FindBot(long botId) => _bots.Values.FirstOrDefault(b => b.Id == botId);

    /// <summary>Revokes a token, as BotFather's /revoke does.</summary>
    public void Revoke(string token) => _bots.TryRemove(token, out _);

    // ── Channels and groups ─────────────────────────────────────────────────────────────────────────────────────

    /// <summary>A channel (or supergroup) that exists at this Telegram. Nobody is in it yet, the bots included.</summary>
    public FakeChat AddChat(long id, string title, string? username = null, string type = "channel", int members = 1200,
        bool withPhoto = false)
    {
        var chat = new FakeChat(id, type, title, username) { MemberCount = members, HasPhoto = withPhoto };
        _chats[id] = chat;
        return chat;
    }

    public FakeChat Chat(long id) => _chats[id];

    /// <summary>Sets someone's status in a chat: member, left, kicked, restricted…</summary>
    public void SetMember(long chatId, long userId, string status) =>
        _chats[chatId].Members[userId] = new JsonObject
        {
            ["status"] = status,
            ["user"] = new JsonObject { ["id"] = userId, ["is_bot"] = false, ["first_name"] = "Someone" },
            ["is_member"] = status is "member" or "administrator" or "creator",
        };

    /// <summary>Makes a bot an admin of a chat with these rights.</summary>
    public void MakeAdmin(string token, long chatId, bool canInvite = true, bool canPost = true, bool canDelete = true,
        bool? canEdit = null)
    {
        var bot = _bots[token];
        _chats[chatId].Members[bot.Id] = new JsonObject
        {
            ["status"] = "administrator",
            ["user"] = new JsonObject { ["id"] = bot.Id, ["is_bot"] = true, ["first_name"] = bot.Name, ["username"] = bot.Username },
            ["can_be_edited"] = false,
            ["can_invite_users"] = canInvite,
            ["can_post_messages"] = canPost,
            ["can_delete_messages"] = canDelete,
            ["can_edit_messages"] = canEdit ?? canPost,
        };
    }

    /// <summary>Takes a bot's admin rights away (bots can't stay in channels as plain members).</summary>
    public void RemoveAdmin(string token, long chatId) => _chats[chatId].Members.TryRemove(_bots[token].Id, out _);

    /// <summary>Makes the next call to <paramref name="method"/> fail with this error.</summary>
    public void FailNext(string method, int errorCode, string description, int? retryAfter = null) =>
        _failures.Enqueue((method, new TelegramException(errorCode, description, retryAfter)));

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        var path = request.RequestUri!.AbsolutePath;
        if (path.StartsWith("/file/bot", StringComparison.Ordinal)) return FileResponse(path);

        // /bot<token>/<method>
        var slash = path.IndexOf('/', 4);
        if (!path.StartsWith("/bot", StringComparison.Ordinal) || slash < 0) return Error(404, "Not Found");
        var token = path[4..slash];
        var method = path[(slash + 1)..];

        var payload = request.Content switch
        {
            null => new JsonObject(),
            MultipartFormDataContent form => await FormAsync(form, ct),
            var content => JsonNode.Parse(await content.ReadAsStringAsync(ct)) as JsonObject ?? new JsonObject(),
        };

        if (!_bots.TryGetValue(token, out var bot))
        {
            if (!AcceptAnyToken || !TelegramApi.IsWellFormedToken(token)) return Error(401, "Unauthorized");
            var id = TelegramApi.BotIdFromToken(token);
            bot = _bots.GetOrAdd(token, _ => new FakeBot(id, $"demo{id % 10000}_bot", $"Demo bot {id % 10000}"));
        }

        if (TakeFailure(method) is TelegramException failure)
            return Error(failure.ErrorCode, failure.Description, failure.RetryAfter);

        bot.Calls.Enqueue(new FakeCall(method, payload));
        while (bot.Calls.Count > Remember) bot.Calls.TryDequeue(out _);
        if (Latency > TimeSpan.Zero && method != "getUpdates")
        {
            var now = Interlocked.Increment(ref _inFlight);
            for (var max = Volatile.Read(ref _maxInFlight); now > max; max = Volatile.Read(ref _maxInFlight))
                if (Interlocked.CompareExchange(ref _maxInFlight, now, max) == max) break;
            try
            {
                await Task.Delay(Latency, ct);
            }
            finally
            {
                Interlocked.Decrement(ref _inFlight);
            }
        }
        return method switch
        {
            "getMe" => Ok(new JsonObject
            {
                ["id"] = bot.Id, ["is_bot"] = true, ["first_name"] = bot.Name, ["username"] = bot.Username,
                ["can_join_groups"] = true,
            }),
            "setWebhook" => SetWebhook(bot, payload),
            "deleteWebhook" => DeleteWebhook(bot),
            "getWebhookInfo" => Ok(new JsonObject
            {
                ["url"] = bot.WebhookUrl ?? "",
                ["has_custom_certificate"] = false,
                ["pending_update_count"] = bot.WebhookUrl is null ? bot.Pending.Count : 0,
                ["max_connections"] = 40,
            }),
            "getUpdates" => await GetUpdatesAsync(bot, payload, ct),
            "getUserProfilePhotos" => Ok(new JsonObject
            {
                ["total_count"] = bot.HasPhoto ? 1 : 0,
                ["photos"] = bot.HasPhoto
                    ? new JsonArray(new JsonArray(new JsonObject
                    {
                        ["file_id"] = $"photo-{bot.Id}", ["file_unique_id"] = $"u{bot.Id}", ["width"] = 160, ["height"] = 160,
                    }))
                    : new JsonArray(),
            }),
            "getFile" => Ok(new JsonObject
            {
                ["file_id"] = payload["file_id"]?.GetValue<string>(), ["file_unique_id"] = "u", ["file_path"] = "photos/file_0.png",
            }),
            "getChat" => GetChat(bot, payload),
            "getChatMember" => GetChatMember(bot, payload),
            "getChatMemberCount" => FindChat(payload) is { } counted ? Ok(counted.MemberCount) : Error(400, "Bad Request: chat not found"),
            "createChatInviteLink" => CreateInviteLink(bot, payload),
            "revokeChatInviteLink" => Ok(new JsonObject
            {
                ["invite_link"] = payload["invite_link"]?.DeepClone(), ["is_revoked"] = true, ["is_primary"] = false,
                ["creates_join_request"] = false,
            }),
            "sendMediaGroup" => Ok(new JsonArray(Enumerable.Range(0, payload["media"]?.AsArray().Count ?? 0)
                .Select(_ => (JsonNode?)Sent(bot, method, payload)).ToArray())),
            "deleteMessages" or "deleteMessage" or "answerCallbackQuery" or "pinChatMessage" or "unpinChatMessage" =>
                Ok(Recorded(bot, method, payload)),
            _ => Ok(Sent(bot, method, payload)),
        };
    }

    /// <summary>A multipart call read back as JSON: uploaded files become {"uploaded": name, "bytes": length}.</summary>
    private static async Task<JsonObject> FormAsync(MultipartFormDataContent form, CancellationToken ct)
    {
        var payload = new JsonObject();
        foreach (var part in form)
        {
            var name = part.Headers.ContentDisposition?.Name?.Trim('"') ?? "";
            if (part.Headers.ContentDisposition?.FileName is { } file)
            {
                payload[name] = new JsonObject { ["uploaded"] = file.Trim('"'), ["bytes"] = (await part.ReadAsByteArrayAsync(ct)).Length };
                continue;
            }
            var text = await part.ReadAsStringAsync(ct);
            payload[name] = long.TryParse(text, out var number) ? JsonValue.Create(number)
                : text is "true" or "false" ? JsonValue.Create(text == "true")
                : text.StartsWith('{') || text.StartsWith('[') ? JsonNode.Parse(text)
                : JsonValue.Create(text);
        }
        return payload;
    }

    // ── Updates ─────────────────────────────────────────────────────────────────────────────────────────────────

    /// <summary>Queues an update for getUpdates and returns its update_id.</summary>
    public long QueueUpdate(string token, JsonObject update)
    {
        var bot = _bots[token];
        var id = Interlocked.Increment(ref bot.LastUpdateId);
        update["update_id"] = id;
        bot.Pending.Enqueue(update);
        return id;
    }

    private async Task<HttpResponseMessage> GetUpdatesAsync(FakeBot bot, JsonObject payload, CancellationToken ct)
    {
        if (bot.WebhookUrl is not null)
            return Error(409, "Conflict: can't use getUpdates method while webhook is active; use deleteWebhook to delete the webhook first");

        var offset = payload["offset"]?.GetValue<long>() ?? 0;
        if (SimulateTraffic && bot.Pending.IsEmpty && DateTimeOffset.UtcNow >= bot.NextSimulatedVisit)
        {
            bot.NextSimulatedVisit = DateTimeOffset.UtcNow.AddSeconds(Random.Shared.Next(TrafficEverySeconds.Min, TrafficEverySeconds.Max));
            var person = Visitors[Random.Shared.Next(Visitors.Length)];
            var userId = Random.Shared.NextInt64(100_000_000, 900_000_000);
            var update = Updates.Start(userId, person.First, person.Last, person.Username,
                Sources[Random.Shared.Next(Sources.Length)]);
            update["update_id"] = Interlocked.Increment(ref bot.LastUpdateId);
            bot.Pending.Enqueue(update);
        }

        if (bot.Pending.IsEmpty) await Task.Delay(LongPollWait, ct);

        var result = new JsonArray();
        foreach (var update in bot.Pending.ToArray())
        {
            var id = update["update_id"]!.GetValue<long>();
            if (id < offset) continue;
            result.Add(update.DeepClone());
        }
        // Telegram forgets updates below the offset it was given.
        while (bot.Pending.TryPeek(out var head) && head["update_id"]!.GetValue<long>() < offset) bot.Pending.TryDequeue(out _);
        return Ok(result);
    }

    private FakeChat? FindChat(JsonObject payload)
    {
        var raw = payload["chat_id"];
        if (raw is null) return null;
        if (raw.GetValueKind() == JsonValueKind.Number) return _chats.GetValueOrDefault(raw.GetValue<long>());
        var text = raw.GetValue<string>();
        if (long.TryParse(text, out var id)) return _chats.GetValueOrDefault(id);
        var username = text.TrimStart('@');
        var found = _chats.Values.FirstOrDefault(c => string.Equals(c.Username, username, StringComparison.OrdinalIgnoreCase));
        if (found is not null || !AcceptAnyToken) return found;

        // Development: any public username is a channel where every bot is a full admin, so the panel can be tried out.
        var title = string.Join(' ', username.Split('_', StringSplitOptions.RemoveEmptyEntries)
            .Select(w => char.ToUpperInvariant(w[0]) + w[1..]));
        // The id comes from the name, so the same channel keeps its id when the development server restarts.
        var hash = 2166136261u;
        foreach (var c in username.ToLowerInvariant()) hash = (hash ^ c) * 16777619u;
        var chat = AddChat(-1_000_000_000_000 - (1_000_000_000L + hash), title, username,
            members: 800 + (int)(hash % 89_000));
        chat.AnyBotIsAdmin = true;
        return chat;
    }

    private static JsonObject? MemberEntry(FakeChat chat, FakeBot bot, long userId)
    {
        if (chat.Members.TryGetValue(userId, out var entry)) return entry;
        if (userId == bot.Id && chat.AnyBotIsAdmin)
            return new JsonObject
            {
                ["status"] = "administrator",
                ["user"] = new JsonObject { ["id"] = bot.Id, ["is_bot"] = true, ["first_name"] = bot.Name },
                ["can_invite_users"] = true, ["can_post_messages"] = true, ["can_delete_messages"] = true,
            };
        return null;
    }

    private static bool IsAdminIn(FakeChat chat, FakeBot bot) =>
        MemberEntry(chat, bot, bot.Id)?["status"]?.GetValue<string>() is "administrator" or "creator";

    private HttpResponseMessage GetChat(FakeBot bot, JsonObject payload)
    {
        var chat = FindChat(payload);
        // Private chats are invisible to bots that aren't in them.
        if (chat is null || (chat.Username is null && MemberEntry(chat, bot, bot.Id) is null))
            return Error(400, "Bad Request: chat not found");
        var info = new JsonObject { ["id"] = chat.Id, ["type"] = chat.Type, ["title"] = chat.Title };
        if (chat.Username is not null) info["username"] = chat.Username;
        if (chat.HasPhoto)
            info["photo"] = new JsonObject
            {
                ["small_file_id"] = $"chatphoto-{chat.Id}-s", ["small_file_unique_id"] = $"cs{chat.Id}",
                ["big_file_id"] = $"chatphoto-{chat.Id}-b", ["big_file_unique_id"] = $"cb{chat.Id}",
            };
        if (IsAdminIn(chat, bot)) info["invite_link"] = $"https://t.me/+primary{Math.Abs(chat.Id) % 100000}";
        return Ok(info);
    }

    private HttpResponseMessage GetChatMember(FakeBot bot, JsonObject payload)
    {
        if (FindChat(payload) is not { } chat) return Error(400, "Bad Request: chat not found");
        var userId = payload["user_id"]?.GetValue<long>() ?? 0;
        if (userId != bot.Id && !IsAdminIn(chat, bot)) return Error(400, "Bad Request: member list is inaccessible");
        var entry = MemberEntry(chat, bot, userId)?.DeepClone()
            ?? new JsonObject
            {
                ["status"] = "left",
                ["user"] = new JsonObject { ["id"] = userId, ["is_bot"] = userId == bot.Id, ["first_name"] = "Someone" },
            };
        return Ok(entry);
    }

    private HttpResponseMessage CreateInviteLink(FakeBot bot, JsonObject payload)
    {
        if (FindChat(payload) is not { } chat) return Error(400, "Bad Request: chat not found");
        var rights = MemberEntry(chat, bot, bot.Id);
        if (rights?["status"]?.GetValue<string>() is not ("administrator" or "creator") ||
            rights["can_invite_users"]?.GetValue<bool>() != true)
            return Error(400, "Bad Request: not enough rights to manage chat invite links");
        var link = $"https://t.me/+{RandomSecret(16)}";
        chat.InviteLinks.Enqueue(link);
        return Ok(new JsonObject
        {
            ["invite_link"] = link, ["name"] = payload["name"]?.DeepClone(),
            ["creates_join_request"] = payload["creates_join_request"]?.GetValue<bool>() ?? false,
            ["is_primary"] = false, ["is_revoked"] = false,
            ["creator"] = new JsonObject { ["id"] = bot.Id, ["is_bot"] = true, ["first_name"] = bot.Name },
        });
    }

    private static HttpResponseMessage SetWebhook(FakeBot bot, JsonObject payload)
    {
        var url = payload["url"]?.GetValue<string>();
        if (string.IsNullOrEmpty(url) || !url.StartsWith("https://", StringComparison.Ordinal))
            return Error(400, "Bad Request: bad webhook: An HTTPS URL must be provided for webhook");
        bot.WebhookUrl = url;
        bot.WebhookSecret = payload["secret_token"]?.GetValue<string>();
        bot.AllowedUpdates = payload["allowed_updates"]?.AsArray().Select(n => n!.GetValue<string>()).ToArray() ?? [];
        return Ok(true);
    }

    private static HttpResponseMessage DeleteWebhook(FakeBot bot)
    {
        bot.WebhookUrl = null;
        bot.WebhookSecret = null;
        return Ok(true);
    }

    private JsonObject Sent(FakeBot bot, string method, JsonObject payload)
    {
        var message = new FakeSent(method, payload, Interlocked.Increment(ref _nextMessageId));
        bot.Sent.Enqueue(message);
        while (bot.Sent.Count > Remember) bot.Sent.TryDequeue(out _);
        var result = new JsonObject
        {
            ["message_id"] = message.MessageId,
            ["date"] = DateTimeOffset.UtcNow.ToUnixTimeSeconds(),
            ["chat"] = new JsonObject { ["id"] = payload["chat_id"]?.DeepClone(), ["type"] = "private" },
            ["text"] = payload["text"]?.DeepClone(),
        };
        if (payload["caption"] is { } caption) result["caption"] = caption.DeepClone();
        // A file sent by id comes back with that id; an uploaded one gets a new id, as Telegram gives it.
        foreach (var kind in new[] { "photo", "video", "animation", "document" })
        {
            if (payload[kind] is not { } file) continue;
            var id = file is JsonValue value && value.TryGetValue<string>(out var given) ? given : $"{kind}-{message.MessageId}";
            result[kind] = kind == "photo"
                ? new JsonArray(
                    new JsonObject { ["file_id"] = id + "-small", ["file_unique_id"] = "s" + id, ["width"] = 90, ["height"] = 90 },
                    new JsonObject { ["file_id"] = id, ["file_unique_id"] = "u" + id, ["width"] = 1280, ["height"] = 720 })
                : new JsonObject { ["file_id"] = id, ["file_unique_id"] = "u" + id };
        }
        return result;
    }

    /// <summary>Records a call that doesn't produce a message (deletions, callback answers) and answers true.</summary>
    private JsonNode Recorded(FakeBot bot, string method, JsonObject payload)
    {
        bot.Sent.Enqueue(new FakeSent(method, payload, 0));
        while (bot.Sent.Count > Remember) bot.Sent.TryDequeue(out _);
        return JsonValue.Create(true);
    }

    private Exception? TakeFailure(string method)
    {
        if (!_failures.TryPeek(out var next) || next.Method != method) return null;
        return _failures.TryDequeue(out var taken) ? taken.Error : null;
    }

    // ── HTTP plumbing ───────────────────────────────────────────────────────────────────────────────────────────

    private static HttpResponseMessage Ok(JsonNode result) =>
        Json(HttpStatusCode.OK, new JsonObject { ["ok"] = true, ["result"] = result });

    private static HttpResponseMessage Error(int code, string description, int? retryAfter = null)
    {
        var body = new JsonObject { ["ok"] = false, ["error_code"] = code, ["description"] = description };
        if (retryAfter is not null) body["parameters"] = new JsonObject { ["retry_after"] = retryAfter };
        return Json((HttpStatusCode)code, body);
    }

    private static HttpResponseMessage Json(HttpStatusCode status, JsonNode body) => new(status)
    {
        Content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json"),
    };

    private static HttpResponseMessage FileResponse(string path) => path.EndsWith(".png", StringComparison.Ordinal)
        ? new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(Png) { Headers = { { "Content-Type", "image/png" } } } }
        : new HttpResponseMessage(HttpStatusCode.NotFound);

    private static string RandomSecret(int length)
    {
        const string alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";
        return string.Create(length, 0, (span, _) =>
        {
            for (var i = 0; i < span.Length; i++) span[i] = alphabet[Random.Shared.Next(alphabet.Length)];
        });
    }

    /// <summary>A 2×2 PNG: enough to prove a profile photo makes it through.</summary>
    public static readonly byte[] Png = Convert.FromBase64String(
        "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGNQTX4NRAwQCgAligXNFnxqAgAAAABJRU5ErkJggg==");

    private static readonly (string First, string? Last, string? Username)[] Visitors =
    [
        ("Sara", "Ahmadi", "sara_a"), ("Leo", null, "leo_watches"), ("Mina", "Rahimi", null), ("Arash", "K", "arash_k"),
        ("Nora", null, "nora_films"), ("Dariush", "M", null), ("Elham", null, "elham_rx"), ("Kian", "Tehrani", "kian_t"),
        ("Yasmin", null, null), ("Omid", "S", "omid_s"), ("Parisa", "N", "parisa_n"), ("Reza", null, "reza_movies"),
    ];

    private static readonly string[] Sources = ["", "interstellar", "dune-2", "inception-ch1", "oppenheimer-ads"];
}

public sealed record FakeCall(string Method, JsonObject Payload);

public sealed class FakeChat(long id, string type, string title, string? username)
{
    public long Id { get; } = id;
    public string Type { get; } = type;
    public string Title { get; set; } = title;
    public string? Username { get; set; } = username;
    public int MemberCount { get; set; }
    public bool HasPhoto { get; set; }

    /// <summary>Development channels made up on the spot: every bot counts as a full admin.</summary>
    public bool AnyBotIsAdmin { get; set; }

    public ConcurrentDictionary<long, JsonObject> Members { get; } = new();
    public ConcurrentQueue<string> InviteLinks { get; } = new();
}

public sealed record FakeSent(string Method, JsonObject Payload, long MessageId);

public sealed class FakeBot(long id, string username, string name)
{
    public long Id { get; } = id;
    public string Username { get; } = username;
    public string Name { get; } = name;
    public bool HasPhoto { get; set; }
    public string? WebhookUrl { get; set; }
    public string? WebhookSecret { get; set; }
    public string[] AllowedUpdates { get; set; } = [];
    public ConcurrentQueue<JsonObject> Pending { get; } = new();
    public ConcurrentQueue<FakeSent> Sent { get; } = new();
    public ConcurrentQueue<FakeCall> Calls { get; } = new();
    public DateTimeOffset NextSimulatedVisit { get; set; }
    internal long LastUpdateId;
}

/// <summary>Builds the update shapes Telegram sends, for tests and the traffic simulator.</summary>
public static class Updates
{
    private static long _nextMessageId = 1;

    public static JsonObject Start(long userId, string firstName, string? lastName = null, string? username = null,
        string? payload = null, DateTimeOffset? at = null) =>
        PrivateText(userId, firstName, string.IsNullOrEmpty(payload) ? "/start" : $"/start {payload}", lastName, username, at);

    public static JsonObject PrivateText(long userId, string firstName, string text, string? lastName = null,
        string? username = null, DateTimeOffset? at = null)
    {
        var from = User(userId, firstName, lastName, username);
        return new JsonObject
        {
            ["message"] = new JsonObject
            {
                ["message_id"] = Interlocked.Increment(ref _nextMessageId),
                ["from"] = from,
                ["chat"] = new JsonObject { ["id"] = userId, ["type"] = "private", ["first_name"] = firstName },
                ["date"] = (at ?? DateTimeOffset.UtcNow).ToUnixTimeSeconds(),
                ["text"] = text,
            },
        };
    }

    /// <summary>A file message from someone: video, document, audio… (photo has its own shape, see <see cref="Photo"/>).</summary>
    public static JsonObject File(long userId, string firstName, string kind, string fileId, string? caption = null,
        string? mediaGroupId = null, string? fileName = null, long size = 1_000_000)
    {
        var update = PrivateText(userId, firstName, "");
        var message = update["message"]!.AsObject();
        message.Remove("text");
        message[kind] = new JsonObject
        {
            ["file_id"] = fileId, ["file_unique_id"] = "u" + fileId, ["file_size"] = size, ["file_name"] = fileName,
            ["mime_type"] = kind == "video" ? "video/mp4" : "application/octet-stream", ["duration"] = 90,
        };
        if (caption is not null) message["caption"] = caption;
        if (mediaGroupId is not null) message["media_group_id"] = mediaGroupId;
        return update;
    }

    public static JsonObject Photo(long userId, string firstName, string fileId, string? caption = null,
        string? mediaGroupId = null)
    {
        var update = PrivateText(userId, firstName, "");
        var message = update["message"]!.AsObject();
        message.Remove("text");
        message["photo"] = new JsonArray(
            new JsonObject { ["file_id"] = fileId + "-small", ["file_unique_id"] = "s" + fileId, ["width"] = 90, ["height"] = 90 },
            new JsonObject { ["file_id"] = fileId, ["file_unique_id"] = "u" + fileId, ["width"] = 1280, ["height"] = 720, ["file_size"] = 200_000 });
        if (caption is not null) message["caption"] = caption;
        if (mediaGroupId is not null) message["media_group_id"] = mediaGroupId;
        return update;
    }

    /// <summary>The bot's own membership changing: a user blocking it, or the bot made admin of a channel.</summary>
    public static JsonObject MyChatMember(long chatId, string chatType, long botId, string oldStatus, string newStatus,
        long byUserId, string? title = null, JsonObject? rights = null)
    {
        var newMember = new JsonObject { ["status"] = newStatus, ["user"] = User(botId, "Bot", isBot: true) };
        if (rights is not null)
            foreach (var (key, value) in rights) newMember[key] = value?.DeepClone();
        return new JsonObject
        {
            ["my_chat_member"] = new JsonObject
            {
                ["chat"] = new JsonObject { ["id"] = chatId, ["type"] = chatType, ["title"] = title },
                ["from"] = User(byUserId, "Someone"),
                ["date"] = DateTimeOffset.UtcNow.ToUnixTimeSeconds(),
                ["old_chat_member"] = new JsonObject { ["status"] = oldStatus, ["user"] = User(botId, "Bot", isBot: true) },
                ["new_chat_member"] = newMember,
            },
        };
    }

    private static long _nextCallbackId = 1;

    /// <summary>Someone tapping an inline button (callback_data) under a message the bot sent them.</summary>
    public static JsonObject Callback(long userId, string firstName, long messageId, string data) => new()
    {
        ["callback_query"] = new JsonObject
        {
            ["id"] = $"cb{Interlocked.Increment(ref _nextCallbackId)}",
            ["from"] = User(userId, firstName),
            ["message"] = new JsonObject
            {
                ["message_id"] = messageId,
                ["chat"] = new JsonObject { ["id"] = userId, ["type"] = "private", ["first_name"] = firstName },
                ["date"] = DateTimeOffset.UtcNow.ToUnixTimeSeconds(),
                ["text"] = "",
            },
            ["chat_instance"] = "fake",
            ["data"] = data,
        },
    };

    /// <summary>
    /// Someone's membership of a channel changing (only bots that are admins there get these), with the invite link they
    /// came through, if any.
    /// </summary>
    public static JsonObject ChatMember(long chatId, long userId, string oldStatus, string newStatus, string title = "Channel",
        string chatType = "channel", string? inviteLink = null)
    {
        var change = new JsonObject
        {
            ["chat"] = new JsonObject { ["id"] = chatId, ["type"] = chatType, ["title"] = title },
            ["from"] = User(userId, "Someone"),
            ["date"] = DateTimeOffset.UtcNow.ToUnixTimeSeconds(),
            ["old_chat_member"] = new JsonObject { ["status"] = oldStatus, ["user"] = User(userId, "Someone") },
            ["new_chat_member"] = new JsonObject { ["status"] = newStatus, ["user"] = User(userId, "Someone") },
        };
        if (inviteLink is not null)
            change["invite_link"] = new JsonObject
            {
                ["invite_link"] = inviteLink, ["creates_join_request"] = false, ["is_primary"] = false, ["is_revoked"] = false,
            };
        return new JsonObject { ["chat_member"] = change };
    }

    /// <summary>Someone asking to join a channel that takes requests, through one of its links.</summary>
    public static JsonObject JoinRequest(long chatId, long userId, string firstName, string? inviteLink = null)
    {
        var request = new JsonObject
        {
            ["chat"] = new JsonObject { ["id"] = chatId, ["type"] = "channel", ["title"] = "Channel" },
            ["from"] = User(userId, firstName),
            ["user_chat_id"] = userId,
            ["date"] = DateTimeOffset.UtcNow.ToUnixTimeSeconds(),
        };
        if (inviteLink is not null)
            request["invite_link"] = new JsonObject
            {
                ["invite_link"] = inviteLink, ["creates_join_request"] = true, ["is_primary"] = false, ["is_revoked"] = false,
            };
        return new JsonObject { ["chat_join_request"] = request };
    }

    /// <summary>A channel post someone forwarded to the bot.</summary>
    public static JsonObject Forwarded(long userId, string firstName, long fromChatId, string title, string? username = null)
    {
        var update = PrivateText(userId, firstName, "A post from the channel");
        var origin = new JsonObject { ["id"] = fromChatId, ["type"] = "channel", ["title"] = title };
        if (username is not null) origin["username"] = username;
        update["message"]!["forward_origin"] = new JsonObject
        {
            ["type"] = "channel", ["chat"] = origin, ["message_id"] = 42, ["date"] = DateTimeOffset.UtcNow.ToUnixTimeSeconds(),
        };
        return update;
    }

    private static JsonObject User(long id, string firstName, string? lastName = null, string? username = null,
        bool isBot = false)
    {
        var user = new JsonObject { ["id"] = id, ["is_bot"] = isBot, ["first_name"] = firstName, ["language_code"] = "en" };
        if (lastName is not null) user["last_name"] = lastName;
        if (username is not null) user["username"] = username;
        return user;
    }

    public static string ToJson(this JsonObject update) => update.ToJsonString(JsonSerializerOptions.Default);
}
