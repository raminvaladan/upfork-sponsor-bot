using System.Text.Json;
using SponsorBot.Core.Audit;
using SponsorBot.Data;

namespace SponsorBot.Host.Infrastructure;

public static class Audit
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    /// <summary>Queues an audit entry; it is saved with the caller's next SaveChanges.</summary>
    public static void Add(SponsorBotDbContext db, HttpContext http, TimeProvider clock, string action,
        Guid? userId = null, string? target = null, object? data = null)
    {
        db.AuditLog.Add(new AuditEntry
        {
            At = clock.GetUtcNow(),
            UserId = userId ?? http.User.UserId(),
            Action = action,
            Target = target,
            Data = data is null ? null : JsonSerializer.Serialize(data, Json),
            Ip = http.Connection.RemoteIpAddress?.ToString(),
        });
    }
}
