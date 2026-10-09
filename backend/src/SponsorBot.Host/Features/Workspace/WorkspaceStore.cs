using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Workspace;
using SponsorBot.Data;

namespace SponsorBot.Host.Features.Workspace;

public static class WorkspaceStore
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static readonly WorkspaceSettings Default = new("My workspace", "UTC");

    public static async Task<WorkspaceSettings> GetAsync(SponsorBotDbContext db, CancellationToken ct)
    {
        var row = await db.AppSettings.AsNoTracking().SingleOrDefaultAsync(s => s.Key == WorkspaceSettings.Key, ct);
        return row is null ? Default : JsonSerializer.Deserialize<WorkspaceSettings>(row.Value, Json) ?? Default;
    }

    /// <summary>Stages the new settings; the caller saves.</summary>
    public static async Task SetAsync(SponsorBotDbContext db, WorkspaceSettings settings, DateTimeOffset now,
        CancellationToken ct)
    {
        var json = JsonSerializer.Serialize(settings, Json);
        var row = await db.AppSettings.SingleOrDefaultAsync(s => s.Key == WorkspaceSettings.Key, ct);
        if (row is null)
        {
            db.AppSettings.Add(new AppSetting { Key = WorkspaceSettings.Key, Value = json, UpdatedAt = now });
        }
        else
        {
            row.Value = json;
            row.UpdatedAt = now;
        }
    }
}
