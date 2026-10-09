using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace SponsorBot.Data.Migrations
{
    /// <inheritdoc />
    public partial class Campaigns : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "campaign_id",
                table: "channels",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "campaign_link",
                table: "channels",
                type: "character varying(256)",
                maxLength: 256,
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "count_requests",
                table: "channels",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.CreateTable(
                name: "campaigns",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    name = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    chat_id = table.Column<long>(type: "bigint", nullable: false),
                    chat_title = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: false),
                    chat_username = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    bot_ids = table.Column<Guid[]>(type: "uuid[]", nullable: false),
                    status = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    paused_for = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: true),
                    finished_for = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: true),
                    starts_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    ends_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    target = table.Column<int>(type: "integer", nullable: true),
                    count_net = table.Column<bool>(type: "boolean", nullable: false),
                    daily_cap = table.Column<int>(type: "integer", nullable: true),
                    price = table.Column<decimal>(type: "numeric(18,6)", precision: 18, scale: 6, nullable: true),
                    currency = table.Column<string>(type: "character varying(8)", maxLength: 8, nullable: false),
                    priority = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    categories = table.Column<string[]>(type: "text[]", nullable: false),
                    report_token = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    joins = table.Column<int>(type: "integer", nullable: false),
                    left_count = table.Column<int>(type: "integer", nullable: false),
                    joins_today = table.Column<int>(type: "integer", nullable: false),
                    joins_day = table.Column<DateOnly>(type: "date", nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    started_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    finished_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_campaigns", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "join_requests",
                columns: table => new
                {
                    bot_id = table.Column<Guid>(type: "uuid", nullable: false),
                    chat_id = table.Column<long>(type: "bigint", nullable: false),
                    user_id = table.Column<long>(type: "bigint", nullable: false),
                    invite_link = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: true),
                    at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_join_requests", x => new { x.bot_id, x.chat_id, x.user_id });
                    table.ForeignKey(
                        name: "fk_join_requests_bots_bot_id",
                        column: x => x.bot_id,
                        principalTable: "bots",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "campaign_joins",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    campaign_id = table.Column<Guid>(type: "uuid", nullable: false),
                    bot_id = table.Column<Guid>(type: "uuid", nullable: false),
                    user_id = table.Column<long>(type: "bigint", nullable: false),
                    joined_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    left_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    via = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_campaign_joins", x => x.id);
                    table.ForeignKey(
                        name: "fk_campaign_joins_campaigns_campaign_id",
                        column: x => x.campaign_id,
                        principalTable: "campaigns",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "ix_channels_campaign_id",
                table: "channels",
                column: "campaign_id");

            migrationBuilder.CreateIndex(
                name: "ix_campaign_joins_campaign_id_joined_at",
                table: "campaign_joins",
                columns: new[] { "campaign_id", "joined_at" });

            migrationBuilder.CreateIndex(
                name: "ix_campaign_joins_campaign_id_user_id",
                table: "campaign_joins",
                columns: new[] { "campaign_id", "user_id" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_campaign_joins_user_id",
                table: "campaign_joins",
                column: "user_id");

            migrationBuilder.CreateIndex(
                name: "ix_campaigns_chat_id",
                table: "campaigns",
                column: "chat_id");

            migrationBuilder.CreateIndex(
                name: "ix_campaigns_report_token",
                table: "campaigns",
                column: "report_token",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_campaigns_status_starts_at",
                table: "campaigns",
                columns: new[] { "status", "starts_at" });

            migrationBuilder.CreateIndex(
                name: "ix_join_requests_at",
                table: "join_requests",
                column: "at");

            migrationBuilder.AddForeignKey(
                name: "fk_channels_campaigns_campaign_id",
                table: "channels",
                column: "campaign_id",
                principalTable: "campaigns",
                principalColumn: "id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "fk_channels_campaigns_campaign_id",
                table: "channels");

            migrationBuilder.DropTable(
                name: "campaign_joins");

            migrationBuilder.DropTable(
                name: "join_requests");

            migrationBuilder.DropTable(
                name: "campaigns");

            migrationBuilder.DropIndex(
                name: "ix_channels_campaign_id",
                table: "channels");

            migrationBuilder.DropColumn(
                name: "campaign_id",
                table: "channels");

            migrationBuilder.DropColumn(
                name: "campaign_link",
                table: "channels");

            migrationBuilder.DropColumn(
                name: "count_requests",
                table: "channels");
        }
    }
}
