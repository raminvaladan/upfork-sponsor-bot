using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Accounts;
using SponsorBot.Core.Audit;
using SponsorBot.Core.Bots;
using SponsorBot.Core.Queue;
using SponsorBot.Core.Workspace;

namespace SponsorBot.Data;

public sealed class SponsorBotDbContext(DbContextOptions<SponsorBotDbContext> options) : DbContext(options)
{
    public DbSet<PanelUser> PanelUsers => Set<PanelUser>();

    public DbSet<AppSetting> AppSettings => Set<AppSetting>();

    public DbSet<AuditEntry> AuditLog => Set<AuditEntry>();

    public DbSet<Bot> Bots => Set<Bot>();

    public DbSet<BotPhoto> BotPhotos => Set<BotPhoto>();

    public DbSet<BotUser> BotUsers => Set<BotUser>();

    public DbSet<BotChat> BotChats => Set<BotChat>();

    public DbSet<InboxUpdate> Inbox => Set<InboxUpdate>();

    public DbSet<OutboxMessage> Outbox => Set<OutboxMessage>();

    public DbSet<Lease> Leases => Set<Lease>();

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

        model.Entity<Bot>(e =>
        {
            e.ToTable("bots");
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.TelegramId).IsUnique();
            e.Property(x => x.Username).HasMaxLength(64);
            e.Property(x => x.Name).HasMaxLength(128);
            e.Property(x => x.TokenHint).HasMaxLength(8);
            e.Property(x => x.Mode).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.StatusDetail).HasMaxLength(500);
        });

        model.Entity<BotPhoto>(e =>
        {
            e.ToTable("bot_photos");
            e.HasKey(x => x.BotId);
            e.Property(x => x.ContentType).HasMaxLength(64);
            e.HasOne<Bot>().WithOne().HasForeignKey<BotPhoto>(x => x.BotId).OnDelete(DeleteBehavior.Cascade);
        });

        model.Entity<BotUser>(e =>
        {
            e.ToTable("bot_users");
            e.HasKey(x => new { x.BotId, x.UserId });
            e.Property(x => x.FirstName).HasMaxLength(128);
            e.Property(x => x.LastName).HasMaxLength(128);
            e.Property(x => x.Username).HasMaxLength(64);
            e.Property(x => x.LanguageCode).HasMaxLength(16);
            e.Property(x => x.FirstSource).HasMaxLength(64);
            e.Ignore(x => x.DisplayName);
            e.HasIndex(x => new { x.BotId, x.FirstSeenAt });
            e.HasIndex(x => new { x.BotId, x.LastSeenAt });
            e.HasOne<Bot>().WithMany().HasForeignKey(x => x.BotId).OnDelete(DeleteBehavior.Cascade);
        });

        model.Entity<BotChat>(e =>
        {
            e.ToTable("bot_chats");
            e.HasKey(x => new { x.BotId, x.ChatId });
            e.Property(x => x.Type).HasMaxLength(16);
            e.Property(x => x.Title).HasMaxLength(256);
            e.Property(x => x.Username).HasMaxLength(64);
            e.Property(x => x.BotStatus).HasMaxLength(16);
            e.HasOne<Bot>().WithMany().HasForeignKey(x => x.BotId).OnDelete(DeleteBehavior.Cascade);
        });

        model.Entity<InboxUpdate>(e =>
        {
            e.ToTable("inbox");
            e.HasKey(x => x.Id);
            e.Property(x => x.Kind).HasMaxLength(32);
            e.Property(x => x.Payload).HasColumnType("jsonb");
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Error).HasMaxLength(2000);
            // Telegram may deliver an update twice (a webhook retry, a poll after a restart): the second is dropped.
            e.HasIndex(x => new { x.BotId, x.UpdateId }).IsUnique();
            e.HasIndex(x => new { x.Status, x.NextAttemptAt });
            e.HasIndex(x => new { x.BotId, x.Id });
            // Finds a person's earliest waiting update, and whether one of theirs is already being handled.
            e.HasIndex(x => new { x.BotId, x.ChatKey, x.Id });
            e.HasOne<Bot>().WithMany().HasForeignKey(x => x.BotId).OnDelete(DeleteBehavior.Cascade);
        });

        model.Entity<OutboxMessage>(e =>
        {
            e.ToTable("outbox");
            e.HasKey(x => x.Id);
            e.Property(x => x.Method).HasMaxLength(64);
            e.Property(x => x.Purpose).HasMaxLength(32);
            e.Property(x => x.Payload).HasColumnType("jsonb");
            e.Property(x => x.Result).HasColumnType("jsonb");
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Error).HasMaxLength(2000);
            e.HasIndex(x => new { x.BotId, x.Status, x.Priority, x.Id });
            e.HasOne<Bot>().WithMany().HasForeignKey(x => x.BotId).OnDelete(DeleteBehavior.Cascade);
        });

        model.Entity<Lease>(e =>
        {
            e.ToTable("leases");
            e.HasKey(x => x.Name);
            e.Property(x => x.Name).HasMaxLength(100);
            e.Property(x => x.Owner).HasMaxLength(200);
        });

        SnakeCase.Apply(model);
    }
}
