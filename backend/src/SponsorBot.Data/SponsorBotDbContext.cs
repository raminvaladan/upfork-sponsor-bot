using Microsoft.EntityFrameworkCore;
using SponsorBot.Core.Accounts;
using SponsorBot.Core.AdShop;
using SponsorBot.Core.Audit;
using SponsorBot.Core.Bots;
using SponsorBot.Core.Broadcasts;
using SponsorBot.Core.Gating;
using SponsorBot.Core.Library;
using SponsorBot.Core.Queue;
using SponsorBot.Core.Statistics;
using SponsorBot.Core.Workspace;

namespace SponsorBot.Data;

public sealed class SponsorBotDbContext(DbContextOptions<SponsorBotDbContext> options) : DbContext(options)
{
    public DbSet<PanelUser> PanelUsers => Set<PanelUser>();

    public DbSet<PanelSession> PanelSessions => Set<PanelSession>();

    public DbSet<RecoveryCode> RecoveryCodes => Set<RecoveryCode>();

    public DbSet<TeamInvite> TeamInvites => Set<TeamInvite>();

    /// <summary>The bots the current request may see (<see cref="BotScope"/>); the query filters read it per query.</summary>
    private Guid[]? ScopedBots => BotScope.Current;

    public DbSet<AppSetting> AppSettings => Set<AppSetting>();

    public DbSet<AuditEntry> AuditLog => Set<AuditEntry>();

    public DbSet<Bot> Bots => Set<Bot>();

    public DbSet<BotPhoto> BotPhotos => Set<BotPhoto>();

    public DbSet<BotUser> BotUsers => Set<BotUser>();

    public DbSet<BotChat> BotChats => Set<BotChat>();

    public DbSet<InboxUpdate> Inbox => Set<InboxUpdate>();

    public DbSet<OutboxMessage> Outbox => Set<OutboxMessage>();

    public DbSet<Lease> Leases => Set<Lease>();

    public DbSet<Content> Contents => Set<Content>();

    public DbSet<ContentItem> ContentItems => Set<ContentItem>();

    public DbSet<Delivery> Deliveries => Set<Delivery>();

    public DbSet<Uploader> Uploaders => Set<Uploader>();

    public DbSet<UploaderInvite> UploaderInvites => Set<UploaderInvite>();

    public DbSet<UploadDraft> UploadDrafts => Set<UploadDraft>();

    public DbSet<BotSettings> BotSettings => Set<BotSettings>();

    public DbSet<Channel> Channels => Set<Channel>();

    public DbSet<ChannelPhoto> ChannelPhotos => Set<ChannelPhoto>();

    public DbSet<GateVisit> Gates => Set<GateVisit>();

    public DbSet<ChannelJoin> ChannelJoins => Set<ChannelJoin>();

    public DbSet<ChannelClaim> ChannelClaims => Set<ChannelClaim>();

    public DbSet<Campaign> Campaigns => Set<Campaign>();

    public DbSet<CampaignJoin> CampaignJoins => Set<CampaignJoin>();

    public DbSet<JoinRequest> JoinRequests => Set<JoinRequest>();

    public DbSet<RateCard> RateCards => Set<RateCard>();

    public DbSet<SlotPattern> SlotPatterns => Set<SlotPattern>();

    public DbSet<AdSlot> AdSlots => Set<AdSlot>();

    public DbSet<AdBlock> AdBlocks => Set<AdBlock>();

    public DbSet<AdBooking> AdBookings => Set<AdBooking>();

    public DbSet<AdOrder> AdOrders => Set<AdOrder>();

    public DbSet<AdOrderMedia> AdOrderMedia => Set<AdOrderMedia>();

    public DbSet<AdPayment> AdPayments => Set<AdPayment>();

    public DbSet<AdRun> AdRuns => Set<AdRun>();

    public DbSet<StatEvent> StatEvents => Set<StatEvent>();

    public DbSet<StatHour> StatHours => Set<StatHour>();

    public DbSet<UserDay> UserDays => Set<UserDay>();

    public DbSet<Broadcast> Broadcasts => Set<Broadcast>();

    public DbSet<BroadcastMedia> BroadcastMedia => Set<BroadcastMedia>();

    public DbSet<BroadcastRecipient> BroadcastRecipients => Set<BroadcastRecipient>();

    public DbSet<ChannelPost> ChannelPosts => Set<ChannelPost>();

    public DbSet<ChannelPostMedia> ChannelPostMedia => Set<ChannelPostMedia>();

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

        model.Entity<PanelSession>(e =>
        {
            e.ToTable("panel_sessions");
            e.HasKey(x => x.Id);
            e.Property(x => x.Ip).HasMaxLength(64);
            e.Property(x => x.UserAgent).HasMaxLength(256);
            e.HasIndex(x => new { x.UserId, x.ExpiresAt });
            e.HasOne<PanelUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        model.Entity<RecoveryCode>(e =>
        {
            e.ToTable("recovery_codes");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.UserId, x.CodeHash });
            e.HasOne<PanelUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        model.Entity<TeamInvite>(e =>
        {
            e.ToTable("team_invites");
            e.HasKey(x => x.Id);
            e.Property(x => x.Email).HasMaxLength(EmailRules.MaxLength);
            e.Property(x => x.NormalizedEmail).HasMaxLength(EmailRules.MaxLength);
            e.Property(x => x.Role).HasConversion<string>().HasMaxLength(16);
            e.HasIndex(x => x.TokenHash).IsUnique();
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
            e.Property(x => x.Language).HasConversion<string>().HasMaxLength(8);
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
            e.Property(x => x.BanReason).HasMaxLength(300);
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
            // The claim query reads unfinished updates oldest first, and asks whether a person has one in hand: small
            // partial indexes keep both cheap however many updates are done or waiting.
            e.HasIndex(x => x.Id).HasFilter("status = 'Pending'").HasDatabaseName("ix_inbox_pending");
            e.HasIndex(x => new { x.BotId, x.ChatKey }).HasFilter("status = 'Processing'").HasDatabaseName("ix_inbox_in_hand");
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
            e.HasIndex(x => new { x.AdRunId, x.Status }).HasFilter("ad_run_id IS NOT NULL");
            e.HasIndex(x => new { x.BroadcastId, x.BotId, x.Status }).HasFilter("broadcast_id IS NOT NULL");
            e.HasOne<Bot>().WithMany().HasForeignKey(x => x.BotId).OnDelete(DeleteBehavior.Cascade);
        });

        model.Entity<Lease>(e =>
        {
            e.ToTable("leases");
            e.HasKey(x => x.Name);
            e.Property(x => x.Name).HasMaxLength(100);
            e.Property(x => x.Owner).HasMaxLength(200);
        });

        model.Entity<Content>(e =>
        {
            e.ToTable("contents");
            e.HasKey(x => x.Id);
            e.Property(x => x.Code).HasMaxLength(16);
            e.HasIndex(x => new { x.BotId, x.Code }).IsUnique();
            e.HasIndex(x => new { x.BotId, x.CreatedAt });
            e.Property(x => x.Title).HasMaxLength(ContentRules.MaxTitleLength);
            e.Property(x => x.Category).HasMaxLength(ContentRules.MaxCategoryLength);
            e.Property(x => x.Kind).HasMaxLength(16);
            e.Property(x => x.ViewMode).HasConversion<string>().HasMaxLength(16);
            e.HasOne<Bot>().WithMany().HasForeignKey(x => x.BotId).OnDelete(DeleteBehavior.Cascade);
            e.HasMany(x => x.Items).WithOne().HasForeignKey(x => x.ContentId).OnDelete(DeleteBehavior.Cascade);
        });

        model.Entity<ContentItem>(e =>
        {
            e.ToTable("content_items");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.ContentId, x.Position });
            e.Property(x => x.Kind).HasMaxLength(16);
            e.Property(x => x.FileId).HasMaxLength(256);
            e.Property(x => x.FileUniqueId).HasMaxLength(64);
            e.Property(x => x.FileName).HasMaxLength(256);
            e.Property(x => x.MimeType).HasMaxLength(128);
            e.Property(x => x.MediaGroupId).HasMaxLength(64);
            e.Property(x => x.Entities).HasColumnType("jsonb");
        });

        model.Entity<Delivery>(e =>
        {
            e.ToTable("deliveries");
            e.HasKey(x => x.Id);
            e.Property(x => x.Source).HasMaxLength(32);
            e.HasIndex(x => new { x.ContentId, x.CreatedAt });
            e.HasIndex(x => new { x.BotId, x.CreatedAt });
            // Only the deliveries still waiting to be deleted: the timed-view sweeper reads nothing else.
            e.HasIndex(x => x.DeleteAt).HasFilter("deleted_at IS NULL AND delete_at IS NOT NULL");
            e.HasOne<Bot>().WithMany().HasForeignKey(x => x.BotId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<Content>().WithMany().HasForeignKey(x => x.ContentId).OnDelete(DeleteBehavior.Cascade);
        });

        model.Entity<Uploader>(e =>
        {
            e.ToTable("uploaders");
            e.HasKey(x => new { x.BotId, x.UserId });
            e.Property(x => x.Name).HasMaxLength(256);
            e.Property(x => x.Username).HasMaxLength(64);
            e.HasOne<Bot>().WithMany().HasForeignKey(x => x.BotId).OnDelete(DeleteBehavior.Cascade);
        });

        model.Entity<UploaderInvite>(e =>
        {
            e.ToTable("uploader_invites");
            e.HasKey(x => x.Code);
            e.Property(x => x.Code).HasMaxLength(16);
            e.HasOne<Bot>().WithMany().HasForeignKey(x => x.BotId).OnDelete(DeleteBehavior.Cascade);
        });

        model.Entity<UploadDraft>(e =>
        {
            e.ToTable("upload_drafts");
            e.HasKey(x => new { x.BotId, x.UserId });
            e.Property(x => x.Items).HasColumnType("jsonb");
            e.HasOne<Bot>().WithMany().HasForeignKey(x => x.BotId).OnDelete(DeleteBehavior.Cascade);
        });

        model.Entity<BotSettings>(e =>
        {
            e.ToTable("bot_settings");
            e.HasKey(x => x.BotId);
            e.Property(x => x.Order).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Regate).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Texts).HasColumnType("jsonb");
            e.HasOne<Bot>().WithOne().HasForeignKey<BotSettings>(x => x.BotId).OnDelete(DeleteBehavior.Cascade);
        });

        model.Entity<Channel>(e =>
        {
            e.ToTable("channels");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.BotId, x.ChatId }).IsUnique();
            e.HasIndex(x => new { x.BotId, x.Position });
            e.Property(x => x.Type).HasMaxLength(16);
            e.Property(x => x.Title).HasMaxLength(256);
            e.Property(x => x.Username).HasMaxLength(64);
            e.Property(x => x.BotStatus).HasMaxLength(16);
            e.Property(x => x.Health).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.HealthDetail).HasMaxLength(300);
            e.Property(x => x.InviteLink).HasMaxLength(256);
            e.Property(x => x.CustomJoinUrl).HasMaxLength(256);
            e.Property(x => x.ButtonText).HasMaxLength(GateRules.MaxButtonText);
            e.Property(x => x.CampaignLink).HasMaxLength(256);
            e.HasIndex(x => x.CampaignId);
            e.HasOne<Campaign>().WithMany().HasForeignKey(x => x.CampaignId).OnDelete(DeleteBehavior.SetNull);
            e.Ignore(x => x.JoinUrl);
            e.Ignore(x => x.IsAdmin);
            e.HasOne<Bot>().WithMany().HasForeignKey(x => x.BotId).OnDelete(DeleteBehavior.Cascade);
        });

        model.Entity<ChannelPhoto>(e =>
        {
            e.ToTable("channel_photos");
            e.HasKey(x => x.ChannelId);
            e.Property(x => x.ContentType).HasMaxLength(64);
            e.HasOne<Channel>().WithOne().HasForeignKey<ChannelPhoto>(x => x.ChannelId).OnDelete(DeleteBehavior.Cascade);
        });

        model.Entity<GateVisit>(e =>
        {
            e.ToTable("gates");
            e.HasKey(x => x.Id);
            e.Property(x => x.Source).HasMaxLength(32);
            e.HasIndex(x => new { x.BotId, x.CreatedAt });
            e.HasIndex(x => new { x.BotId, x.UserId, x.CreatedAt });
            e.HasOne<Bot>().WithMany().HasForeignKey(x => x.BotId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<Content>().WithMany().HasForeignKey(x => x.ContentId).OnDelete(DeleteBehavior.Cascade);
        });

        model.Entity<ChannelJoin>(e =>
        {
            e.ToTable("channel_joins");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.ChannelId, x.At });
            e.HasIndex(x => new { x.BotId, x.At });
            e.HasOne<Channel>().WithMany().HasForeignKey(x => x.ChannelId).OnDelete(DeleteBehavior.Cascade);
        });

        model.Entity<ChannelClaim>(e =>
        {
            e.ToTable("channel_claims");
            e.HasKey(x => x.Code);
            e.Property(x => x.Code).HasMaxLength(16);
            e.Property(x => x.ChatTitle).HasMaxLength(256);
            e.Property(x => x.ChatUsername).HasMaxLength(64);
            e.Property(x => x.ChatType).HasMaxLength(16);
            e.HasIndex(x => new { x.BotId, x.OpenedBy });
            e.HasOne<Bot>().WithMany().HasForeignKey(x => x.BotId).OnDelete(DeleteBehavior.Cascade);
        });

        model.Entity<Campaign>(e =>
        {
            e.ToTable("campaigns");
            e.HasKey(x => x.Id);
            e.Property(x => x.Name).HasMaxLength(CampaignRules.MaxNameLength);
            e.Property(x => x.ChatTitle).HasMaxLength(256);
            e.Property(x => x.ChatUsername).HasMaxLength(64);
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.PausedFor).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.FinishedFor).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Priority).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Currency).HasMaxLength(8);
            e.Property(x => x.Price).HasPrecision(18, 6);
            e.Property(x => x.ReportToken).HasMaxLength(32);
            e.HasIndex(x => x.ReportToken).IsUnique();
            e.HasIndex(x => new { x.Status, x.StartsAt });
            e.HasIndex(x => x.ChatId);
            e.Ignore(x => x.Progress);
            e.Ignore(x => x.IsOpen);
        });

        model.Entity<CampaignJoin>(e =>
        {
            e.ToTable("campaign_joins");
            e.HasKey(x => x.Id);
            e.Property(x => x.Via).HasMaxLength(16);
            // One person counts once per campaign, however many bots or routes reported the join.
            e.HasIndex(x => new { x.CampaignId, x.UserId }).IsUnique();
            e.HasIndex(x => new { x.CampaignId, x.JoinedAt });
            e.HasIndex(x => x.UserId);
            // Statistics count sponsor joins per day over any range, across campaigns.
            e.HasIndex(x => x.JoinedAt);
            e.HasOne<Campaign>().WithMany().HasForeignKey(x => x.CampaignId).OnDelete(DeleteBehavior.Cascade);
        });

        model.Entity<JoinRequest>(e =>
        {
            e.ToTable("join_requests");
            e.HasKey(x => new { x.BotId, x.ChatId, x.UserId });
            e.Property(x => x.InviteLink).HasMaxLength(256);
            e.HasIndex(x => x.At);
            e.HasOne<Bot>().WithMany().HasForeignKey(x => x.BotId).OnDelete(DeleteBehavior.Cascade);
        });

        model.Entity<RateCard>(e =>
        {
            e.ToTable("rate_cards");
            e.HasKey(x => x.Id);
            e.Property(x => x.Name).HasMaxLength(AdShopRules.MaxNameLength);
            e.Property(x => x.Description).HasMaxLength(AdShopRules.MaxDescriptionLength);
            e.Property(x => x.Price).HasPrecision(18, 6);
            e.Property(x => x.Coin).HasConversion<string>().HasMaxLength(8);
            e.Property(x => x.Kind).HasConversion<string>().HasMaxLength(24);
            e.Property(x => x.ChatTitle).HasMaxLength(256);
            e.Property(x => x.ChatUsername).HasMaxLength(64);
            e.Property(x => x.TextNeed).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.MediaNeed).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.LinkNeed).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Questions).HasColumnType("jsonb");
            e.HasIndex(x => x.Position);
            e.HasOne<Channel>().WithMany().HasForeignKey(x => x.ChannelId).OnDelete(DeleteBehavior.SetNull);
        });

        model.Entity<SlotPattern>(e =>
        {
            e.ToTable("slot_patterns");
            e.HasKey(x => x.Id);
        });

        model.Entity<AdSlot>(e =>
        {
            // The guarantee behind "never double-booked": whatever the code does, a slot never holds more than it takes.
            e.ToTable("ad_slots", t => t.HasCheckConstraint("ck_ad_slots_taken", "capacity >= 1 AND taken >= 0 AND taken <= capacity"));
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.StartsAt);
            // A pattern makes each of its times once: syncing it again finds the slot instead of adding a second one.
            e.HasIndex(x => new { x.PatternId, x.StartsAt }).IsUnique().HasFilter("pattern_id IS NOT NULL");
            e.HasOne<SlotPattern>().WithMany().HasForeignKey(x => x.PatternId).OnDelete(DeleteBehavior.SetNull);
            e.Ignore(x => x.Free);
        });

        model.Entity<AdBlock>(e =>
        {
            e.ToTable("ad_blocks");
            e.HasKey(x => x.Id);
            e.Property(x => x.Note).HasMaxLength(AdShopRules.MaxNoteLength);
            e.HasIndex(x => new { x.StartsAt, x.EndsAt });
        });

        model.Entity<AdBooking>(e =>
        {
            e.ToTable("ad_bookings");
            e.HasKey(x => x.Id);
            e.Property(x => x.State).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.ReleasedFor).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Note).HasMaxLength(AdShopRules.MaxNoteLength);
            e.HasIndex(x => x.SlotId).HasFilter("released_at IS NULL");
            // The clock reads only the holds that can run out.
            e.HasIndex(x => x.HoldUntil).HasFilter("released_at IS NULL AND hold_until IS NOT NULL");
            e.HasIndex(x => x.RateCardId);
            e.HasIndex(x => x.OrderId);
            e.HasOne<AdSlot>().WithMany().HasForeignKey(x => x.SlotId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<RateCard>().WithMany().HasForeignKey(x => x.RateCardId).OnDelete(DeleteBehavior.Restrict);
            // A removed bot takes its orders with it; their bookings were released first and stay as history.
            e.HasOne<AdOrder>().WithMany().HasForeignKey(x => x.OrderId).OnDelete(DeleteBehavior.SetNull);
            e.Ignore(x => x.IsActive);
        });

        model.Entity<AdOrder>(e =>
        {
            e.ToTable("ad_orders");
            e.HasKey(x => x.Id);
            // The number people quote: #1001 and up.
            e.Property(x => x.Number).UseIdentityByDefaultColumn().HasIdentityOptions(startValue: 1001);
            e.HasIndex(x => x.Number).IsUnique();
            e.Property(x => x.UserName).HasMaxLength(256);
            e.Property(x => x.Username).HasMaxLength(64);
            e.Property(x => x.CardName).HasMaxLength(AdShopRules.MaxNameLength);
            e.Property(x => x.Kind).HasConversion<string>().HasMaxLength(24);
            e.Property(x => x.Price).HasPrecision(18, 6);
            e.Property(x => x.Total).HasPrecision(18, 6);
            e.Property(x => x.TrxRate).HasPrecision(18, 6);
            e.Property(x => x.Coin).HasConversion<string>().HasMaxLength(8);
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Step).HasMaxLength(48);
            e.Property(x => x.Entities).HasColumnType("jsonb");
            e.Property(x => x.MediaKind).HasMaxLength(16);
            e.Property(x => x.MediaFileId).HasMaxLength(256);
            e.Property(x => x.PreviewFileId).HasMaxLength(256);
            e.Property(x => x.Link).HasMaxLength(OrderRules.MaxLinkLength);
            e.Property(x => x.ChannelTitle).HasMaxLength(256);
            e.Property(x => x.ChannelUsername).HasMaxLength(64);
            e.Property(x => x.Answers).HasColumnType("jsonb");
            e.Property(x => x.RejectReason).HasMaxLength(OrderRules.MaxReasonLength);
            e.Property(x => x.Paid).HasPrecision(18, 6);
            e.Property(x => x.RefundDue).HasPrecision(18, 6);
            e.Property(x => x.RefundNote).HasMaxLength(PaymentRules.MaxNoteLength);
            e.Property(x => x.PayTo).HasMaxLength(64);
            // One order in the making per person and bot.
            e.HasIndex(x => new { x.BotId, x.UserId }).IsUnique().HasFilter("status = 'Draft'");
            e.HasIndex(x => new { x.BotId, x.UserId, x.CreatedAt });
            e.HasIndex(x => new { x.Status, x.ReviewBy });
            e.HasIndex(x => new { x.Status, x.PayBy });
            e.HasIndex(x => x.RateCardId);
            e.HasOne<Bot>().WithMany().HasForeignKey(x => x.BotId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<RateCard>().WithMany().HasForeignKey(x => x.RateCardId).OnDelete(DeleteBehavior.Restrict);
            e.Ignore(x => x.Holds);
            e.Ignore(x => x.Due);
            e.Ignore(x => x.OwesRefund);
        });

        model.Entity<AdPayment>(e =>
        {
            e.ToTable("ad_payments");
            e.HasKey(x => x.Id);
            e.Property(x => x.Txid).HasMaxLength(64);
            e.Property(x => x.Network).HasMaxLength(16);
            e.Property(x => x.State).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Problem).HasConversion<string>().HasMaxLength(24);
            e.Property(x => x.Note).HasMaxLength(PaymentRules.MaxNoteLength);
            e.Property(x => x.Amount).HasPrecision(18, 6);
            e.Property(x => x.Coin).HasConversion<string>().HasMaxLength(8);
            e.Property(x => x.CoinAmount).HasPrecision(18, 6);
            e.Property(x => x.FromAddress).HasMaxLength(64);
            e.Property(x => x.ToAddress).HasMaxLength(64);
            // A transaction pays once: no two live payments share it (turned-down ones can be tried again).
            e.HasIndex(x => x.Txid).IsUnique().HasFilter("state <> 'Rejected'");
            e.HasIndex(x => x.OrderId);
            e.HasIndex(x => new { x.State, x.NextCheckAt });
            e.HasIndex(x => x.DecidedAt);
            // Payments are money on record: they outlive their order (and its bot).
            e.HasOne<AdOrder>().WithMany().HasForeignKey(x => x.OrderId).OnDelete(DeleteBehavior.SetNull);
        });

        model.Entity<AdRun>(e =>
        {
            e.ToTable("ad_runs");
            e.HasKey(x => x.Id);
            e.Property(x => x.Kind).HasConversion<string>().HasMaxLength(24);
            e.Property(x => x.State).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.ChatTitle).HasMaxLength(256);
            e.Property(x => x.ChatUsername).HasMaxLength(64);
            e.Property(x => x.Problem).HasMaxLength(RunRules.MaxProblemLength);
            e.HasIndex(x => x.OrderId);
            e.HasIndex(x => new { x.State, x.StartsAt });
            e.HasIndex(x => x.CampaignId);
            e.HasOne<AdOrder>().WithMany().HasForeignKey(x => x.OrderId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<Campaign>().WithMany().HasForeignKey(x => x.CampaignId).OnDelete(DeleteBehavior.SetNull);
            e.Ignore(x => x.IsOver);
        });

        model.Entity<AdOrderMedia>(e =>
        {
            e.ToTable("ad_order_media");
            e.HasKey(x => x.OrderId);
            e.Property(x => x.ContentType).HasMaxLength(64);
            e.HasOne<AdOrder>().WithOne().HasForeignKey<AdOrderMedia>(x => x.OrderId).OnDelete(DeleteBehavior.Cascade);
        });

        model.Entity<StatEvent>(e =>
        {
            e.ToTable("stat_events");
            e.HasKey(x => x.Id);
            e.Property(x => x.Kind).HasMaxLength(16);
            e.Property(x => x.Source).HasMaxLength(64);
            // The roll-up reads hour ranges; the janitor removes the oldest. No foreign keys: an event outlives what it
            // was about, and writing one never waits on a lock elsewhere.
            e.HasIndex(x => x.At);
        });

        model.Entity<StatHour>(e =>
        {
            e.ToTable("stat_hours");
            e.HasKey(x => new { x.Hour, x.BotId, x.Metric, x.Key });
            e.Property(x => x.Metric).HasMaxLength(32);
            e.Property(x => x.Key).HasMaxLength(64);
            e.HasIndex(x => new { x.BotId, x.Hour });
        });

        model.Entity<UserDay>(e =>
        {
            e.ToTable("user_days");
            e.HasKey(x => new { x.Day, x.BotId, x.UserId });
        });

        model.Entity<Broadcast>(e =>
        {
            e.ToTable("broadcasts");
            e.HasKey(x => x.Id);
            e.Property(x => x.Name).HasMaxLength(BroadcastRules.MaxNameLength);
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Segment).HasColumnType("jsonb");
            e.Property(x => x.MediaKind).HasMaxLength(16);
            e.Property(x => x.Buttons).HasColumnType("jsonb");
            e.Property(x => x.Problem).HasMaxLength(500);
            e.HasIndex(x => new { x.Status, x.ScheduledAt });
            e.HasIndex(x => x.CreatedAt);
            e.HasIndex(x => x.AdRunId).HasFilter("ad_run_id IS NOT NULL");
            e.HasOne<AdRun>().WithMany().HasForeignKey(x => x.AdRunId).OnDelete(DeleteBehavior.SetNull);
            e.Ignore(x => x.IsEditable);
            e.Ignore(x => x.IsOver);
        });

        model.Entity<BroadcastMedia>(e =>
        {
            e.ToTable("broadcast_media");
            e.HasKey(x => x.BroadcastId);
            e.Property(x => x.ContentType).HasMaxLength(64);
            e.Property(x => x.FileName).HasMaxLength(128);
            e.Property(x => x.FileIds).HasColumnType("jsonb");
            e.HasOne<Broadcast>().WithOne().HasForeignKey<BroadcastMedia>(x => x.BroadcastId).OnDelete(DeleteBehavior.Cascade);
        });

        model.Entity<BroadcastRecipient>(e =>
        {
            e.ToTable("broadcast_recipients");
            e.HasKey(x => new { x.BroadcastId, x.BotId, x.UserId });
            e.Property(x => x.State).HasConversion<string>().HasMaxLength(16);
            // The runner takes the next waiting people per bot, and follows the queued ones.
            e.HasIndex(x => new { x.BroadcastId, x.BotId, x.State, x.UserId });
            e.HasIndex(x => new { x.BroadcastId, x.UserId });
            e.HasOne<Broadcast>().WithMany().HasForeignKey(x => x.BroadcastId).OnDelete(DeleteBehavior.Cascade);
        });

        model.Entity<ChannelPost>(e =>
        {
            e.ToTable("channel_posts");
            e.HasKey(x => x.Id);
            e.Property(x => x.ChatTitle).HasMaxLength(256);
            e.Property(x => x.ChatUsername).HasMaxLength(64);
            e.Property(x => x.ButtonText).HasMaxLength(BroadcastRules.MaxButtonText);
            e.Property(x => x.Source).HasMaxLength(32);
            e.Property(x => x.Status).HasConversion<string>().HasMaxLength(16);
            e.Property(x => x.Problem).HasMaxLength(500);
            e.HasIndex(x => new { x.Status, x.PostAt });
            e.HasIndex(x => new { x.BotId, x.PostAt });
            e.HasOne<Bot>().WithMany().HasForeignKey(x => x.BotId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<Content>().WithMany().HasForeignKey(x => x.ContentId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne<Channel>().WithMany().HasForeignKey(x => x.ChannelId).OnDelete(DeleteBehavior.Cascade);
        });

        model.Entity<ChannelPostMedia>(e =>
        {
            e.ToTable("channel_post_media");
            e.HasKey(x => x.PostId);
            e.Property(x => x.ContentType).HasMaxLength(64);
            e.Property(x => x.FileName).HasMaxLength(128);
            e.HasOne<ChannelPost>().WithOne().HasForeignKey<ChannelPostMedia>(x => x.PostId).OnDelete(DeleteBehavior.Cascade);
        });

        // A panel user limited to some bots (BotScope) sees only those bots' rows, through every query of the model:
        // lists, pages and the rows changes load. Raw SQL reads apply BotScope themselves.
        model.Entity<Bot>().HasQueryFilter(x => ScopedBots == null || ScopedBots.Contains(x.Id));
        model.Entity<BotPhoto>().HasQueryFilter(x => ScopedBots == null || ScopedBots.Contains(x.BotId));
        model.Entity<BotUser>().HasQueryFilter(x => ScopedBots == null || ScopedBots.Contains(x.BotId));
        model.Entity<BotChat>().HasQueryFilter(x => ScopedBots == null || ScopedBots.Contains(x.BotId));
        model.Entity<Content>().HasQueryFilter(x => ScopedBots == null || ScopedBots.Contains(x.BotId));
        model.Entity<Delivery>().HasQueryFilter(x => ScopedBots == null || ScopedBots.Contains(x.BotId));
        model.Entity<Uploader>().HasQueryFilter(x => ScopedBots == null || ScopedBots.Contains(x.BotId));
        model.Entity<UploaderInvite>().HasQueryFilter(x => ScopedBots == null || ScopedBots.Contains(x.BotId));
        model.Entity<UploadDraft>().HasQueryFilter(x => ScopedBots == null || ScopedBots.Contains(x.BotId));
        model.Entity<BotSettings>().HasQueryFilter(x => ScopedBots == null || ScopedBots.Contains(x.BotId));
        model.Entity<Channel>().HasQueryFilter(x => ScopedBots == null || ScopedBots.Contains(x.BotId));
        model.Entity<GateVisit>().HasQueryFilter(x => ScopedBots == null || ScopedBots.Contains(x.BotId));
        model.Entity<ChannelJoin>().HasQueryFilter(x => ScopedBots == null || ScopedBots.Contains(x.BotId));
        model.Entity<ChannelClaim>().HasQueryFilter(x => ScopedBots == null || ScopedBots.Contains(x.BotId));
        model.Entity<JoinRequest>().HasQueryFilter(x => ScopedBots == null || ScopedBots.Contains(x.BotId));
        model.Entity<CampaignJoin>().HasQueryFilter(x => ScopedBots == null || ScopedBots.Contains(x.BotId));
        model.Entity<AdOrder>().HasQueryFilter(x => ScopedBots == null || ScopedBots.Contains(x.BotId));
        model.Entity<AdOrderMedia>().HasQueryFilter(x => ScopedBots == null || AdOrders.Any(o => o.Id == x.OrderId));
        model.Entity<AdPayment>().HasQueryFilter(x => ScopedBots == null || ScopedBots.Contains(x.BotId));
        model.Entity<ChannelPost>().HasQueryFilter(x => ScopedBots == null || ScopedBots.Contains(x.BotId));
        model.Entity<StatEvent>().HasQueryFilter(x => ScopedBots == null || ScopedBots.Contains(x.BotId));
        model.Entity<StatHour>().HasQueryFilter(x => ScopedBots == null || ScopedBots.Contains(x.BotId));
        model.Entity<UserDay>().HasQueryFilter(x => ScopedBots == null || ScopedBots.Contains(x.BotId));
        // Rows of several bots: seen when they share at least one.
        model.Entity<Campaign>().HasQueryFilter(x => ScopedBots == null || x.BotIds.Any(b => ScopedBots.Contains(b)));
        model.Entity<RateCard>().HasQueryFilter(x => ScopedBots == null || x.BotIds.Any(b => ScopedBots.Contains(b)));
        model.Entity<Broadcast>().HasQueryFilter(x => ScopedBots == null || x.BotIds.Any(b => ScopedBots.Contains(b)));

        SnakeCase.Apply(model);
    }
}
