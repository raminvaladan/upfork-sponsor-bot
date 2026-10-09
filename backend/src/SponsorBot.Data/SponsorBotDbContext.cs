using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Accounts;
using SponsorBot.Core.Audit;
using SponsorBot.Core.Workspace;

namespace SponsorBot.Data;

public sealed class SponsorBotDbContext(DbContextOptions<SponsorBotDbContext> options) : DbContext(options)
{
    public DbSet<PanelUser> PanelUsers => Set<PanelUser>();

    public DbSet<AppSetting> AppSettings => Set<AppSetting>();

    public DbSet<AuditEntry> AuditLog => Set<AuditEntry>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        model.Entity<PanelUser>(e =>
        {
            e.ToTable("panel_users");
            e.HasKey(x => x.Id);
            e.Property(x => x.Email).HasMaxLength(EmailRules.MaxLength);
            e.Property(x => x.NormalizedEmail).HasMaxLength(EmailRules.MaxLength);
            e.HasIndex(x => x.NormalizedEmail).IsUnique();
            e.Property(x => x.Name).HasMaxLength(80);
            e.Property(x => x.Role).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.SecurityStamp).HasMaxLength(64);
        });

        model.Entity<AppSetting>(e =>
        {
            e.ToTable("app_settings");
            e.HasKey(x => x.Key);
            e.Property(x => x.Key).HasMaxLength(100);
            e.Property(x => x.Value).HasColumnType("jsonb");
        });

        model.Entity<AuditEntry>(e =>
        {
            e.ToTable("audit_log");
            e.HasKey(x => x.Id);
            e.Property(x => x.Action).HasMaxLength(64);
            e.Property(x => x.Target).HasMaxLength(200);
            e.Property(x => x.Data).HasColumnType("jsonb");
            e.Property(x => x.Ip).HasMaxLength(64);
            e.HasIndex(x => x.At);
            e.HasIndex(x => new { x.UserId, x.At });
        });

        SnakeCase.Apply(model);
    }
}
