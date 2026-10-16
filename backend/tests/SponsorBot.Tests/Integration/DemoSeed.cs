using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SponsorBot.Core.AdShop;
using SponsorBot.Core.Queue;
using SponsorBot.Host.Features.AdShop;
using SponsorBot.Host.Features.Broadcasts;
using SponsorBot.Host.Features.Campaigns;
using SponsorBot.Host.Features.Statistics;
using SponsorBot.Telegram.Fake;
using SponsorBot.Tron;

namespace SponsorBot.Tests.Integration;

/// <summary>
/// Not a test: it builds the public demo's data, a month of a made-up workspace ("Night Owl Media", two bots, their
/// channels, uploads, sponsors, the ad shop and its orders, a broadcast, a team), through the app itself on the fake
/// Telegram and the fake TRON, with a clock that walks the month, so every count, chart and list agrees. It runs only
/// with SPONSORBOT_DEMO_SEED (the database to write, kept afterwards) and SPONSORBOT_DEMO_KEYS (the key ring the demo
/// host will use, so it can read the bots' tokens); without them it does nothing.
///
///   SPONSORBOT_DEMO_SEED=sponsorbot_demo_seed SPONSORBOT_DEMO_KEYS=C:/path/keys dotnet test --filter DemoSeed
/// </summary>
public class DemoSeed
{
    public const string Email = "demo@example.com";
    public const string Password = "sponsorbot-demo";
    private const int Days = 30;

    [Fact]
    public async Task Builds_the_public_demo_data_when_asked()
    {
        var database = Environment.GetEnvironmentVariable("SPONSORBOT_DEMO_SEED");
        var keys = Environment.GetEnvironmentVariable("SPONSORBOT_DEMO_KEYS");
        if (string.IsNullOrEmpty(database) || string.IsNullOrEmpty(keys)) return;

        // The host reads its key ring's folder as it starts: an environment variable is there in time.
        Environment.SetEnvironmentVariable("DataProtection__KeysPath", keys);
        var now = TimeProvider.System.GetUtcNow();
        var end = new DateTimeOffset(now.Year, now.Month, now.Day, now.Hour, 0, 0, TimeSpan.Zero);
        var api = new ApiFactory(database, end.AddDays(-Days).AddHours(-2), keep: true);
        await api.InitializeAsync();
        try
        {
            await new Month(api, end).BuildAsync();
        }
        finally
        {
            await ((IAsyncLifetime)api).DisposeAsync();
        }
    }

    private sealed class Month(ApiFactory api, DateTimeOffset end)
    {
        private readonly Random _random = new(1405);
        private HttpClient _owner = null!;
        private readonly Bot _films = new("night_owl_films_bot", "Night Owl Films", 70);
        private readonly Bot _lofi = new("lofi_library_bot", "Lofi Library", 30);
        private readonly List<long> _chats = [];
        private long _nextPerson = 7_100_000_001;
        private long _nextAdvertiser = 4_301;
        private Guid _postCard;
        private static readonly string Shop = TronAddress.FromHex("5a1b2c3d4e5f60718293a4b5c6d7e8f901234567")!;
        private static readonly string Wallet = TronAddress.FromHex("aabbccddeeff00112233445566778899aabbccdd")!;

        private sealed class Bot(string username, string name, int share)
        {
            public string Username { get; } = username;
            public string Name { get; } = name;
            public int Share { get; } = share;
            public string Token { get; set; } = "";
            public Guid Id { get; set; }
            public long Uploader { get; set; }
            public List<string> Codes { get; } = [];
            public List<long> Channels { get; } = [];
            public List<long> People { get; } = [];
            public (string Source, int Weight)[] Sources { get; set; } = [];
        }

        private DateTimeOffset Now => api.Clock.GetUtcNow();

        public async Task BuildAsync()
        {
            // The session cookie's expiry comes from the walking clock, a month back, so a cookie jar would drop it as
            // expired: the client carries it by hand, signed in again each day.
            _owner = api.CreateClient(new Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactoryClientOptions { HandleCookies = false });
            await Ok(await _owner.PostAsJsonAsync("/api/setup",
                new { workspaceName = "Night Owl Media", timeZone = "Asia/Tehran", name = "Demo", email = Email, password = Password }));
            await SignInAsync();

            await ConnectAsync(_films);
            await ConnectAsync(_lofi);
            await ChannelAsync(_films, -1005000000001, "Night Owl Films", "night_owl_films", 52_340);
            await ChannelAsync(_films, -1005000000002, "Cinema Club", "cinema_club", 18_920);
            await ChannelAsync(_lofi, -1005000000003, "Lofi Daily", "lofi_daily", 9_870);
            _films.Sources = [("night_owl_films", 40), ("instagram", 20), ("cinema_club", 15), ("x", 10), ("", 15)];
            _lofi.Sources = [("lofi_daily", 45), ("youtube", 25), ("instagram", 15), ("", 15)];

            await UploaderAsync(_films, 500, "Mina");
            await UploaderAsync(_lofi, 501, "Kian");
            foreach (var (title, category) in new[]
                     {
                         ("The Long Night Shift", "Drama"), ("Saffron Skies", "Drama"), ("Orbit of Glass", "Sci-fi"),
                         ("Tehran After Rain", "Drama"), ("The Last Projectionist", "Classics"), ("Northern Lights Diner", "Comedy"),
                     })
                await UploadAsync(_films, "video", title, category);
            foreach (var title in new[] { "Rainy Window · lofi mix", "Late Study Session", "Coffee at Dawn", "Midnight Drive" })
                await UploadAsync(_lofi, "audio", title, "Mixes");

            await AdShopAsync();

            // The month, day by day: what happened that day, then its visitors in four waves (Tehran time).
            var first = new DateTimeOffset(end.UtcDateTime.Date, TimeSpan.Zero).AddDays(-Days + 1);
            for (var day = 0; day < Days; day++)
            {
                var date = first.AddDays(day);
                await EventsAsync(day, date.AddHours(6));
                var visitors = Visitors(day, date);
                (int Hour, double Weight)[] waves = [(7, 0.15), (11, 0.25), (16, 0.35), (19, 0.25)];
                foreach (var (hour, weight) in waves)
                {
                    var at = date.AddHours(hour).AddMinutes(_random.Next(0, 50));
                    if (at >= end) break;
                    Advance(at);
                    await WaveAsync(_films, (int)Math.Round(visitors * weight * _films.Share / 100.0));
                    await WaveAsync(_lofi, (int)Math.Round(visitors * weight * _lofi.Share / 100.0));
                    await TicksAsync();
                }
                await api.Services.GetRequiredService<StatsRollup>().RollUpAsync(CancellationToken.None);
                while (api.Logs.TryDequeue(out _)) { }
            }

            Advance(end);
            await TicksAsync();
            await api.Services.GetRequiredService<StatsRollup>().RollUpAsync(CancellationToken.None);
        }

        // ── The month's events ──────────────────────────────────────────────────────────────────────────────────

        private async Task EventsAsync(int day, DateTimeOffset at)
        {
            if (at >= end) return;
            Advance(at);
            await SignInAsync();
            switch (day)
            {
                case 2:
                    await SponsorAsync(-1005000000011, "Popcorn Republic", "popcorn_republic", 4_210);
                    await CampaignAsync(new { name = "Popcorn Republic · September", query = "@popcorn_republic", bots = new[] { _films.Id }, target = 400, price = 90m, currency = "USDT" });
                    break;
                case 5:
                    await MemberAsync("sara@example.com", "Sara", "admin");
                    break;
                case 6:
                    await SponsorAsync(-1005000000012, "Indie Sound", "indie_sound", 3_150);
                    await CampaignAsync(new { name = "Indie Sound · autumn", query = "@indie_sound", bots = new[] { _lofi.Id }, target = 300, price = 60m, currency = "USDT" });
                    break;
                case 9:
                    await OrderAsync(pay: 1m);
                    break;
                case 10:
                    await SponsorAsync(-1005000000013, "Daily Trailers", "daily_trailers", 12_400);
                    await CampaignAsync(new { name = "Daily Trailers · October", query = "@daily_trailers", bots = new[] { _films.Id }, target = 1_200, price = 220m, currency = "USDT" });
                    break;
                case 12:
                    await MemberAsync("omid@example.com", "Omid", "operator", _lofi.Id);
                    await UploadAsync(_films, "video", "Quiet Harbor", "Drama");
                    break;
                case 16:
                    await UploadAsync(_lofi, "audio", "Paper Moon Beats", "Mixes");
                    break;
                case 18:
                    await OrderAsync(pay: 1m);
                    break;
                case 20:
                    await UploadAsync(_films, "video", "Paper Lanterns", "Animation");
                    break;
                case 22:
                    await BroadcastAsync();
                    break;
                case 25:
                    await OrderAsync(pay: 0.5m);
                    break;
                case 26:
                    await RejectedOrderAsync();
                    break;
                case 27:
                    await SponsorAsync(-1005000000014, "Weekend Picks", "weekend_picks", 7_600);
                    await CampaignAsync(new
                    {
                        name = "Weekend Picks · next week", query = "@weekend_picks", bots = new[] { _films.Id }, target = 500, price = 110m,
                        currency = "USDT", startsAt = end.AddDays(2), endsAt = end.AddDays(9),
                    });
                    break;
                case 28:
                    await OrderAsync(pay: 0m);
                    break;
                case 29:
                    await OrderAsync(pay: null);
                    await OrderAsync(pay: 0m);
                    break;
            }
        }

        private int Visitors(int day, DateTimeOffset date)
        {
            // Growing through the month, busier on Thursdays and Fridays (the weekend in Iran).
            var weekend = date.DayOfWeek is DayOfWeek.Thursday or DayOfWeek.Friday ? 1.35 : 1.0;
            return (int)Math.Round((34 + day * 2.2) * weekend * (0.85 + _random.NextDouble() * 0.3));
        }

        // ── Visitors ───────────────────────────────────────────────────────────────────────────────────────────

        private static readonly string[] Firsts =
        [
            "Sara", "Ali", "Maryam", "Reza", "Niloofar", "Amir", "Zahra", "Hossein", "Parisa", "Mehdi", "Leila", "Arash", "Yasmin",
            "Kaveh", "Shirin", "Omid", "Taraneh", "Babak", "Nazanin", "Pouya", "Elham", "Hamed", "Mahsa", "Farid", "Golnaz",
            "Daniel", "Emma", "Lucas", "Mia", "Noah", "Elif", "Yusuf", "Lina", "Adam", "Sofia", "Karim", "Aylin", "Omar",
        ];

        private static readonly string[] Lasts =
        [
            "Ahmadi", "Hosseini", "Karimi", "Rahimi", "Moradi", "Jafari", "Rezaei", "Sadeghi", "Kazemi", "Abbasi", "Navabi",
            "Tehrani", "Shams", "Farahani", "Yilmaz", "Kaya", "Haddad", "Novak", "Silva", "Meyer", null!, null!, null!,
        ];

        /// <summary>A wave of visitors to one bot: new people and some who come back, each through the gate or not.</summary>
        private async Task WaveAsync(Bot bot, int count)
        {
            if (count <= 0) return;
            var joiners = new List<long>();
            var queued = new List<long>();
            var returning = bot.People.Count > 20 ? count / 5 : 0;
            for (var i = 0; i < count; i++)
            {
                var back = i < returning;
                var person = back ? bot.People[_random.Next(bot.People.Count)] : _nextPerson++;
                var name = Firsts[(int)(person % Firsts.Length)];
                var last = Lasts[(int)(person / 7 % Lasts.Length)];
                var username = person % 5 < 3 ? $"{name.ToLowerInvariant()}_{person % 9_973}" : null;
                var roll = _random.Next(100);
                if (!back)
                {
                    bot.People.Add(person);
                    if (roll < 8) JoinAll(person); // already in the channels: straight to the file
                }
                if (back || roll < 88) joiners.Add(person);
                var code = bot.Codes[_random.Next(bot.Codes.Count)];
                var source = back ? "" : Pick(bot.Sources);
                var payload = source.Length > 0 ? $"{code}-{source}" : code;
                queued.Add(api.Telegram.QueueUpdate(bot.Token, Updates.Start(person, name, last, username, payload, Now)));
            }
            await HandledAsync(bot, queued);

            // Those who join tap "I've joined" under their gate; the rest leave it there.
            var gates = Gates(bot, joiners);
            queued.Clear();
            foreach (var person in joiners)
            {
                if (!gates.TryGetValue(person, out var gate)) continue;
                JoinAll(person);
                var data = GateButton(gate)!;
                queued.Add(api.Telegram.QueueUpdate(bot.Token, Updates.Callback(person, Firsts[(int)(person % Firsts.Length)], gate.MessageId, data)));
            }
            await HandledAsync(bot, queued);
        }

        private Dictionary<long, FakeSent> Gates(Bot bot, IReadOnlyCollection<long> people)
        {
            var wanted = people.ToHashSet();
            var gates = new Dictionary<long, FakeSent>();
            foreach (var sent in api.Telegram.Bot(bot.Token).Sent)
                if (sent.Payload["chat_id"]?.GetValue<long>() is { } chat && wanted.Contains(chat) && GateButton(sent) is not null)
                    gates[chat] = sent;
            return gates;
        }

        /// <summary>The gate's "I've joined" button: the last row's first, which checks the channels again.</summary>
        private static string? GateButton(FakeSent sent)
        {
            var data = sent.Payload["reply_markup"]?["inline_keyboard"]?.AsArray().LastOrDefault()?.AsArray().FirstOrDefault()?["callback_data"]?.GetValue<string>();
            return data is not null && data.StartsWith("gate:", StringComparison.Ordinal) ? data : null;
        }

        private void JoinAll(long person)
        {
            foreach (var chat in _chats) api.Telegram.SetMember(chat, person, "member");
        }

        private string Pick((string Source, int Weight)[] options)
        {
            var roll = _random.Next(options.Sum(o => o.Weight));
            foreach (var (source, weight) in options)
                if ((roll -= weight) < 0) return source;
            return "";
        }

        // ── Setting up ─────────────────────────────────────────────────────────────────────────────────────────

        private async Task ConnectAsync(Bot bot)
        {
            bot.Token = api.Telegram.AddBot(bot.Username, bot.Name, withPhoto: true);
            bot.Id = Id(await Ok(await _owner.PostAsJsonAsync("/api/bots", new { token = bot.Token, mode = "polling" })));
        }

        private async Task ChannelAsync(Bot bot, long chat, string title, string username, int members)
        {
            api.Telegram.AddChat(chat, title, username, members: members, withPhoto: true);
            _chats.Add(chat);
            bot.Channels.Add(chat);
            api.Telegram.MakeAdmin(bot.Token, chat);
            await Ok(await _owner.PostAsJsonAsync("/api/channels", new { query = "@" + username, bots = new[] { bot.Id } }));
        }

        /// <summary>A sponsor's channel, where both bots are admins (a campaign joins people to it).</summary>
        private Task SponsorAsync(long chat, string title, string username, int members)
        {
            api.Telegram.AddChat(chat, title, username, members: members, withPhoto: true);
            _chats.Add(chat);
            api.Telegram.MakeAdmin(_films.Token, chat);
            api.Telegram.MakeAdmin(_lofi.Token, chat);
            return Task.CompletedTask;
        }

        private async Task CampaignAsync(object body) => await Ok(await _owner.PostAsJsonAsync("/api/campaigns", body));

        private async Task UploaderAsync(Bot bot, long uploader, string name)
        {
            bot.Uploader = uploader;
            var invite = await Ok(await _owner.PostAsync($"/api/bots/{bot.Id}/uploaders/invite", null));
            await SendAsync(bot, Updates.Start(uploader, name, payload: $"up_{invite.GetProperty("code").GetString()}", at: Now));
        }

        private async Task UploadAsync(Bot bot, string kind, string title, string category)
        {
            var before = await api.DbAsync(db => db.Contents.CountAsync());
            var file = $"{kind.ToUpperInvariant()}{before + 1:000}";
            await SendAsync(bot, Updates.File(bot.Uploader, "Mina", kind, file, title, size: _random.Next(40, 1_400) * 1_000_000L));
            await ApiFactory.Eventually(async () => await api.DbAsync(db => db.Contents.CountAsync()) > before, "the upload", 30);
            var content = await api.DbAsync(db => db.Contents.AsNoTracking().OrderByDescending(c => c.CreatedAt).FirstAsync());
            await Ok(await _owner.PutAsJsonAsync($"/api/content/{content.Id}", new { category }));
            bot.Codes.Add(content.Code);
        }

        private async Task MemberAsync(string email, string name, string role, params Guid[] bots)
        {
            var invite = await Ok(await _owner.PostAsJsonAsync("/api/team/invites", new { email, role, bots }));
            var client = api.CreateClient();
            await Ok(await client.PostAsJsonAsync("/api/join", new { token = invite.GetProperty("token").GetString(), name, password = "a long demo password" }));
        }

        private async Task AdShopAsync()
        {
            var channel = await api.DbAsync(db => db.Channels.Where(c => c.Username == "night_owl_films").Select(c => c.Id).SingleAsync());
            await Ok(await _owner.PutAsJsonAsync("/api/ad-shop/settings", new { horizonDays = 14, leadHours = 12, maxSlotsPerOrder = 2, reviewHours = 24 }));
            await Ok(await _owner.PutAsJsonAsync("/api/ad-shop/payments/settings", new { address = Shop, network = "nile", windowMinutes = 720, graceHours = 48 }));
            _postCard = Id(await Ok(await _owner.PostAsJsonAsync("/api/ad-shop/cards", new
            {
                name = "Channel post, 24 h",
                price = 15m,
                kind = "channelPost",
                bots = new[] { _films.Id },
                channelId = channel,
                staysHours = 24,
                textNeed = "required",
                textLimit = 300,
                mediaNeed = "optional",
                allowPhoto = true,
                allowVideo = true,
                linkNeed = "required",
                questions = new[] { new { id = "", label = "What are you promoting?", required = true, @long = false } },
            })));
            var pinned = Id(await Ok(await _owner.PostAsJsonAsync("/api/ad-shop/cards", new
            {
                name = "Channel post, stays up",
                price = 35m,
                kind = "channelPost",
                bots = new[] { _films.Id },
                channelId = channel,
                staysHours = (int?)null,
                textNeed = "required",
                textLimit = 500,
                mediaNeed = "optional",
                allowPhoto = true,
                allowVideo = true,
                linkNeed = "optional",
                questions = Array.Empty<object>(),
            })));
            await Ok(await _owner.PostAsJsonAsync("/api/ad-shop/patterns",
                new { weekdays = new[] { 1, 2, 3, 4, 5, 6, 7 }, times = new[] { 600, 1260 }, capacity = 1, cards = new[] { _postCard, pinned } }));
        }

        // ── Ad orders, through the bot as advertisers place them ──────────────────────────────────────────────

        private static readonly string[] Advertisers = ["Dana", "Kaveh", "Leila", "Arash", "Nika", "Sam", "Roya"];

        private static readonly (string Text, string Link, string What)[] Ads =
        [
            ("Fresh popcorn, every night. Free delivery after 9 pm.", "https://popcorn.example", "Popcorn delivery"),
            ("New film club in town: Thursday screenings, first one free.", "https://filmclub.example", "Film club"),
            ("Learn editing in 6 weeks. Evening classes, small groups.", "https://editschool.example", "Editing course"),
            ("Vinyl night at Paper Moon café, every Friday.", "https://papermoon.example", "Café event"),
            ("Your own streaming server in one evening.", "https://homeserver.example", "Home server guide"),
            ("Handmade film posters, printed on demand.", "https://posters.example", "Poster shop"),
        ];

        private async Task<AdOrder> PlaceOrderAsync()
        {
            var user = _nextAdvertiser++;
            var name = Advertisers[(int)(user % Advertisers.Length)];
            var ad = Ads[(int)(user % Ads.Length)];
            await SayAsync(user, name, "/ads");
            await TapAsync(user, name, "Book", await CardAsync(user, "Channel post, 24 h"));
            await SayAsync(user, name, ad.Text);
            await TapAsync(user, name, "Skip");
            await SayAsync(user, name, ad.Link);
            await SayAsync(user, name, ad.What);
            static bool Free(JsonObject b, string prefix) =>
                b["callback_data"]!.GetValue<string>().StartsWith(prefix, StringComparison.Ordinal) && !b["text"]!.GetValue<string>().Contains('✓');
            // A few days ahead, as advertisers book: the review and the payment come well before the post.
            var days = await AwaitAsync(user, s => Buttons(s).Any(b => Free(b, "ad:day:")), "calendar");
            var open = Buttons(days).Where(b => Free(b, "ad:day:")).ToList();
            await TapAsync(user, name, open[Math.Min(2, open.Count - 1)]["text"]!.GetValue<string>(), days);
            var times = await AwaitAsync(user, s => Buttons(s).Any(b => Free(b, "ad:slot:")), "times");
            await TapAsync(user, name, Buttons(times).First(b => Free(b, "ad:slot:"))["text"]!.GetValue<string>(), times);
            await TapAsync(user, name, "Done");
            await TapAsync(user, name, "Send for review");
            return await api.DbAsync(db => db.AdOrders.AsNoTracking().Where(o => o.UserId == user).OrderByDescending(o => o.Number).FirstAsync());
        }

        /// <summary>An order approved and paid (all of it, half, nothing yet), or with <paramref name="pay"/> null left for review.</summary>
        private async Task OrderAsync(decimal? pay)
        {
            var order = await PlaceOrderAsync();
            if (pay is not { } share) return;
            await Ok(await _owner.PostAsync($"/api/ad-shop/orders/{order.Id}/approve", null));
            await SettleAsync();
            if (share <= 0) return;
            order = await api.DbAsync(db => db.AdOrders.AsNoTracking().SingleAsync(o => o.Id == order.Id));
            var txid = api.Tron.Pay(TronNetwork.Nile, Wallet, Shop, Math.Round(order.Total * share, 2), Now);
            await SayAsync(order.UserId, order.UserName, $"Paid: https://nile.tronscan.org/#/transaction/{txid}");
            await api.Services.GetRequiredService<AdShopRunner>().TickAsync(CancellationToken.None);
            await SettleAsync();
        }

        private async Task RejectedOrderAsync()
        {
            var order = await PlaceOrderAsync();
            await Ok(await _owner.PostAsJsonAsync($"/api/ad-shop/orders/{order.Id}/reject", new { reason = "Those days are booked for a launch of ours." }));
            await SettleAsync();
        }

        private List<FakeSent> Seen(long chat) => api.Telegram.Bot(_films.Token).Sent
            .Where(s => s.Method is "sendMessage" or "editMessageText" or "sendPhoto" or "sendVideo" && s.Payload["chat_id"]?.GetValue<long>() == chat)
            .ToList();

        private static string Words(FakeSent sent) => sent.Payload["text"]?.GetValue<string>() ?? sent.Payload["caption"]?.GetValue<string>() ?? "";

        /// <summary>Waits for a message from the bot to this person that passes <paramref name="test"/>, and returns the latest.</summary>
        private async Task<FakeSent> AwaitAsync(long chat, Func<FakeSent, bool> test, string what)
        {
            try
            {
                await ApiFactory.Eventually(() => Task.FromResult(Seen(chat).Any(test)), what, 20);
            }
            catch (TimeoutException)
            {
                throw new InvalidOperationException($"No {what} for {chat}. The bot said: " +
                    string.Join(" | ", Seen(chat).TakeLast(6).Select(s => $"{s.Method}: {Words(s)[..Math.Min(120, Words(s).Length)]}")));
            }
            return Seen(chat).Last(test);
        }

        private Task<FakeSent> CardAsync(long chat, string name) =>
            AwaitAsync(chat, s => Words(s).StartsWith($"<b>{name}", StringComparison.Ordinal), $"“{name}” card");

        private static List<JsonObject> Buttons(FakeSent sent) =>
            sent.Payload["reply_markup"]?["inline_keyboard"]?.AsArray().SelectMany(r => r!.AsArray()).Select(b => b!.AsObject()).ToList() ?? [];

        private Task SayAsync(long user, string name, string text) => SendAsync(_films, Updates.PrivateText(user, name, text, at: Now));

        private async Task TapAsync(long user, string name, string text, FakeSent? under = null)
        {
            bool Has(FakeSent s) => Buttons(s).Any(b => b["text"]!.GetValue<string>().Contains(text, StringComparison.Ordinal));
            var sent = under ?? await AwaitAsync(user, Has, $"“{text}” button");
            var button = Buttons(sent).First(b => b["text"]!.GetValue<string>().Contains(text, StringComparison.Ordinal));
            await SendAsync(_films, Updates.Callback(user, name, sent.MessageId, button["callback_data"]!.GetValue<string>()));
        }

        // ── A broadcast ────────────────────────────────────────────────────────────────────────────────────────

        private async Task BroadcastAsync()
        {
            var draft = await Ok(await _owner.PostAsJsonAsync("/api/broadcasts", new
            {
                name = "Weekend picks",
                bots = new[] { _films.Id },
                text = "Three new films for the weekend 🎬 Tap /start to get them, and tell a friend who loves cinema.",
            }));
            var id = draft.GetProperty("broadcast").GetProperty("id").GetGuid();
            await Ok(await _owner.PostAsJsonAsync($"/api/broadcasts/{id}/send", new { at = (DateTimeOffset?)null }));
            var runner = api.Services.GetRequiredService<BroadcastRunner>();
            for (var i = 0; i < 3_000; i++)
            {
                await runner.TickAsync(CancellationToken.None);
                var status = (await _owner.GetFromJsonAsync<JsonElement>($"/api/broadcasts/{id}")).GetProperty("broadcast").GetProperty("status").GetString();
                if (status is "done" or "cancelled") break;
                Advance(Now.AddSeconds(1));
                await Task.Delay(20);
            }
            await SettleAsync();
        }

        // ── Plumbing ───────────────────────────────────────────────────────────────────────────────────────────

        private async Task SignInAsync()
        {
            _owner.DefaultRequestHeaders.Remove("Cookie");
            var response = await _owner.PostAsJsonAsync("/api/auth/sign-in", new { email = Email, password = Password, remember = true });
            response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
            var cookies = response.Headers.TryGetValues("Set-Cookie", out var values) ? values : [];
            _owner.DefaultRequestHeaders.Add("Cookie", string.Join("; ", cookies.Select(c => c.Split(';')[0])));
        }

        private void Advance(DateTimeOffset to)
        {
            if (to > Now) api.Clock.SetUtcNow(to);
        }

        private async Task TicksAsync()
        {
            await api.Services.GetRequiredService<CampaignClock>().TickAsync(CancellationToken.None);
            // With sync the calendar rolls forward to the horizon, as the shop's own clock does every few minutes.
            await api.Services.GetRequiredService<AdShopClock>().TickAsync(sync: true, CancellationToken.None);
            await api.Services.GetRequiredService<AdShopRunner>().TickAsync(CancellationToken.None);
            await SettleAsync();
        }

        private async Task SendAsync(Bot bot, JsonObject update) => await HandledAsync(bot, [api.Telegram.QueueUpdate(bot.Token, update)]);

        /// <summary>Waits until the bot has taken and handled these updates, and sent everything it had to say.</summary>
        private async Task HandledAsync(Bot bot, List<long> updates)
        {
            if (updates.Count == 0) return;
            var ids = updates.ToArray();
            await ApiFactory.Eventually(() => api.DbAsync(async db =>
                await db.Inbox.CountAsync(i => i.BotId == bot.Id && ids.Contains(i.UpdateId) && i.Status == InboxStatus.Done) == ids.Length),
                $"{ids.Length} updates to {bot.Username}", 180);
            await SettleAsync();
        }

        private async Task SettleAsync()
        {
            await Task.Delay(30);
            await ApiFactory.Eventually(() => api.DbAsync(async db =>
                !await db.Inbox.AnyAsync(i => i.Status == InboxStatus.Pending || i.Status == InboxStatus.Processing) &&
                !await db.Outbox.AnyAsync(o => o.Status == OutboxStatus.Pending)), "the bots to answer", 180);
        }

        private static Guid Id(JsonElement row) => row.GetProperty("id").GetGuid();

        private static async Task<JsonElement> Ok(HttpResponseMessage response)
        {
            response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
            return response.Content.Headers.ContentLength == 0 ? default : await response.Content.ReadFromJsonAsync<JsonElement>();
        }
    }
}
