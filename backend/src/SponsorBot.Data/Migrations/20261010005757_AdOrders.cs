using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace SponsorBot.Data.Migrations
{
    /// <inheritdoc />
    public partial class AdOrders : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ad_orders",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    number = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:IdentitySequenceOptions", "'1001', '1', '', '', 'False', '1'")
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    bot_id = table.Column<Guid>(type: "uuid", nullable: false),
                    user_id = table.Column<long>(type: "bigint", nullable: false),
                    user_name = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: false),
                    username = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    rate_card_id = table.Column<Guid>(type: "uuid", nullable: false),
                    card_name = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: false),
                    kind = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    price = table.Column<decimal>(type: "numeric(18,6)", precision: 18, scale: 6, nullable: false),
                    status = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    step = table.Column<string>(type: "character varying(48)", maxLength: 48, nullable: true),
                    text = table.Column<string>(type: "text", nullable: true),
                    entities = table.Column<string>(type: "jsonb", nullable: true),
                    media_kind = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: true),
                    media_file_id = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: true),
                    preview_file_id = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: true),
                    link = table.Column<string>(type: "character varying(512)", maxLength: 512, nullable: true),
                    channel_chat_id = table.Column<long>(type: "bigint", nullable: true),
                    channel_title = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: true),
                    channel_username = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    answers = table.Column<string>(type: "jsonb", nullable: false),
                    slot_ids = table.Column<Guid[]>(type: "uuid[]", nullable: false),
                    slot_count = table.Column<int>(type: "integer", nullable: false),
                    total = table.Column<decimal>(type: "numeric(18,6)", precision: 18, scale: 6, nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    submitted_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    review_by = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    decided_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    decided_by = table.Column<Guid>(type: "uuid", nullable: true),
                    reject_reason = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    closed_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_ad_orders", x => x.id);
                    table.ForeignKey(
                        name: "fk_ad_orders_bots_bot_id",
                        column: x => x.bot_id,
                        principalTable: "bots",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_ad_orders_rate_cards_rate_card_id",
                        column: x => x.rate_card_id,
                        principalTable: "rate_cards",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "ad_order_media",
                columns: table => new
                {
                    order_id = table.Column<Guid>(type: "uuid", nullable: false),
                    data = table.Column<byte[]>(type: "bytea", nullable: false),
                    content_type = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    fetched_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_ad_order_media", x => x.order_id);
                    table.ForeignKey(
                        name: "fk_ad_order_media_ad_orders_order_id",
                        column: x => x.order_id,
                        principalTable: "ad_orders",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "ix_ad_orders_bot_id_user_id",
                table: "ad_orders",
                columns: new[] { "bot_id", "user_id" },
                unique: true,
                filter: "status = 'Draft'");

            migrationBuilder.CreateIndex(
                name: "ix_ad_orders_bot_id_user_id_created_at",
                table: "ad_orders",
                columns: new[] { "bot_id", "user_id", "created_at" });

            migrationBuilder.CreateIndex(
                name: "ix_ad_orders_number",
                table: "ad_orders",
                column: "number",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_ad_orders_rate_card_id",
                table: "ad_orders",
                column: "rate_card_id");

            migrationBuilder.CreateIndex(
                name: "ix_ad_orders_status_review_by",
                table: "ad_orders",
                columns: new[] { "status", "review_by" });

            // Until now no orders existed, so any order id on a booking points nowhere (demo data made by hand).
            migrationBuilder.Sql("UPDATE ad_bookings SET order_id = NULL WHERE order_id IS NOT NULL;");

            migrationBuilder.AddForeignKey(
                name: "fk_ad_bookings_ad_orders_order_id",
                table: "ad_bookings",
                column: "order_id",
                principalTable: "ad_orders",
                principalColumn: "id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "fk_ad_bookings_ad_orders_order_id",
                table: "ad_bookings");

            migrationBuilder.DropTable(
                name: "ad_order_media");

            migrationBuilder.DropTable(
                name: "ad_orders");
        }
    }
}
