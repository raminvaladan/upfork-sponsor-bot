using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SponsorBot.Data.Migrations
{
    /// <inheritdoc />
    public partial class LoadTuning : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // The foreign keys that every update writes to are checked when it commits, not when the row goes in. A
            // check locks the parent row (the bot, the content, the channel) until the transaction ends, and an update's
            // transaction lasts as long as its calls to Telegram: with many people opening the same content at once,
            // PostgreSQL spent its time sharing those locks (multixacts). Not in the model: EF can't express it, so a
            // migration that recreates one of these keys must add this back (docs/load-test.md).
            migrationBuilder.Sql("ALTER TABLE bot_users ALTER CONSTRAINT fk_bot_users_bots_bot_id DEFERRABLE INITIALLY DEFERRED");
            migrationBuilder.Sql("ALTER TABLE bot_chats ALTER CONSTRAINT fk_bot_chats_bots_bot_id DEFERRABLE INITIALLY DEFERRED");
            migrationBuilder.Sql("ALTER TABLE inbox ALTER CONSTRAINT fk_inbox_bots_bot_id DEFERRABLE INITIALLY DEFERRED");
            migrationBuilder.Sql("ALTER TABLE outbox ALTER CONSTRAINT fk_outbox_bots_bot_id DEFERRABLE INITIALLY DEFERRED");
            migrationBuilder.Sql("ALTER TABLE gates ALTER CONSTRAINT fk_gates_bots_bot_id DEFERRABLE INITIALLY DEFERRED");
            migrationBuilder.Sql("ALTER TABLE gates ALTER CONSTRAINT fk_gates_contents_content_id DEFERRABLE INITIALLY DEFERRED");
            migrationBuilder.Sql("ALTER TABLE deliveries ALTER CONSTRAINT fk_deliveries_bots_bot_id DEFERRABLE INITIALLY DEFERRED");
            migrationBuilder.Sql("ALTER TABLE deliveries ALTER CONSTRAINT fk_deliveries_contents_content_id DEFERRABLE INITIALLY DEFERRED");
            migrationBuilder.Sql("ALTER TABLE join_requests ALTER CONSTRAINT fk_join_requests_bots_bot_id DEFERRABLE INITIALLY DEFERRED");
            migrationBuilder.Sql("ALTER TABLE channel_joins ALTER CONSTRAINT fk_channel_joins_channels_channel_id DEFERRABLE INITIALLY DEFERRED");
            migrationBuilder.Sql("ALTER TABLE campaign_joins ALTER CONSTRAINT fk_campaign_joins_campaigns_campaign_id DEFERRABLE INITIALLY DEFERRED");

            migrationBuilder.CreateIndex(
                name: "ix_inbox_in_hand",
                table: "inbox",
                columns: new[] { "bot_id", "chat_key" },
                filter: "status = 'Processing'");

            migrationBuilder.CreateIndex(
                name: "ix_inbox_pending",
                table: "inbox",
                column: "id",
                filter: "status = 'Pending'");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("ALTER TABLE bot_users ALTER CONSTRAINT fk_bot_users_bots_bot_id NOT DEFERRABLE");
            migrationBuilder.Sql("ALTER TABLE bot_chats ALTER CONSTRAINT fk_bot_chats_bots_bot_id NOT DEFERRABLE");
            migrationBuilder.Sql("ALTER TABLE inbox ALTER CONSTRAINT fk_inbox_bots_bot_id NOT DEFERRABLE");
            migrationBuilder.Sql("ALTER TABLE outbox ALTER CONSTRAINT fk_outbox_bots_bot_id NOT DEFERRABLE");
            migrationBuilder.Sql("ALTER TABLE gates ALTER CONSTRAINT fk_gates_bots_bot_id NOT DEFERRABLE");
            migrationBuilder.Sql("ALTER TABLE gates ALTER CONSTRAINT fk_gates_contents_content_id NOT DEFERRABLE");
            migrationBuilder.Sql("ALTER TABLE deliveries ALTER CONSTRAINT fk_deliveries_bots_bot_id NOT DEFERRABLE");
            migrationBuilder.Sql("ALTER TABLE deliveries ALTER CONSTRAINT fk_deliveries_contents_content_id NOT DEFERRABLE");
            migrationBuilder.Sql("ALTER TABLE join_requests ALTER CONSTRAINT fk_join_requests_bots_bot_id NOT DEFERRABLE");
            migrationBuilder.Sql("ALTER TABLE channel_joins ALTER CONSTRAINT fk_channel_joins_channels_channel_id NOT DEFERRABLE");
            migrationBuilder.Sql("ALTER TABLE campaign_joins ALTER CONSTRAINT fk_campaign_joins_campaigns_campaign_id NOT DEFERRABLE");

            migrationBuilder.DropIndex(
                name: "ix_inbox_in_hand",
                table: "inbox");

            migrationBuilder.DropIndex(
                name: "ix_inbox_pending",
                table: "inbox");
        }
    }
}
