using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.AdShop;
using SponsorBot.Core.Workspace;
using SponsorBot.Data;

namespace SponsorBot.Host.Features.AdShop;

/// <summary>The shop's rules (horizon, lead time, slots per order), kept in app_settings like the workspace.</summary>
public static class AdShopStore
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static async Task<AdShopSettings> GetAsync(SponsorBotDbContext db, CancellationToken ct)
    {
        var row = await db.AppSettings.AsNoTracking().SingleOrDefaultAsync(s => s.Key == AdShopSettings.Key, ct);
        return row is null ? AdShopSettings.Default : JsonSerializer.Deserialize<AdShopSettings>(row.Value, Json) ?? AdShopSettings.Default;
    }

    /// <summary>Stages the new settings; the caller saves.</summary>
    public static async Task SetAsync(SponsorBotDbContext db, AdShopSettings settings, DateTimeOffset now, CancellationToken ct)
    {
        var json = JsonSerializer.Serialize(settings, Json);
        var row = await db.AppSettings.SingleOrDefaultAsync(s => s.Key == AdShopSettings.Key, ct);
        if (row is null)
        {
            db.AppSettings.Add(new AppSetting { Key = AdShopSettings.Key, Value = json, UpdatedAt = now });
        }
        else
        {
            row.Value = json;
            row.UpdatedAt = now;
        }
    }
}
