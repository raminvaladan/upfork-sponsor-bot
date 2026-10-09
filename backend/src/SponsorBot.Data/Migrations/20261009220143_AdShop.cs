using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SponsorBot.Data.Migrations
{
    /// <inheritdoc />
    public partial class AdShop : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ad_blocks",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    starts_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    ends_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    note = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_ad_blocks", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "rate_cards",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    name = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: false),
                    description = table.Column<string>(type: "character varying(400)", maxLength: 400, nullable: true),
                    price = table.Column<decimal>(type: "numeric(18,6)", precision: 18, scale: 6, nullable: false),
                    kind = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    bot_ids = table.Column<Guid[]>(type: "uuid[]", nullable: false),
                    channel_id = table.Column<Guid>(type: "uuid", nullable: true),
                    chat_id = table.Column<long>(type: "bigint", nullable: true),
                    chat_title = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: true),
                    chat_username = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    stays_hours = table.Column<int>(type: "integer", nullable: true),
                    pin_hours = table.Column<int>(type: "integer", nullable: true),
                    days = table.Column<int>(type: "integer", nullable: true),
                    joins = table.Column<int>(type: "integer", nullable: true),
                    text_need = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    text_limit = table.Column<int>(type: "integer", nullable: false),
                    media_need = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    allow_photo = table.Column<bool>(type: "boolean", nullable: false),
                    allow_video = table.Column<bool>(type: "boolean", nullable: false),
                    link_need = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    questions = table.Column<string>(type: "jsonb", nullable: false),
                    active = table.Column<bool>(type: "boolean", nullable: false),
                    position = table.Column<int>(type: "integer", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_rate_cards", x => x.id);
                    table.ForeignKey(
                        name: "fk_rate_cards_channels_channel_id",
                        column: x => x.channel_id,
                        principalTable: "channels",
                        principalColumn: "id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateTable(
                name: "slot_patterns",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    weekdays = table.Column<int[]>(type: "integer[]", nullable: false),
                    times = table.Column<int[]>(type: "integer[]", nullable: false),
                    capacity = table.Column<int>(type: "integer", nullable: false),
                    rate_card_ids = table.Column<Guid[]>(type: "uuid[]", nullable: false),
                    starts_on = table.Column<DateOnly>(type: "date", nullable: false),
                    ends_on = table.Column<DateOnly>(type: "date", nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_slot_patterns", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "ad_slots",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    pattern_id = table.Column<Guid>(type: "uuid", nullable: true),
                    starts_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    capacity = table.Column<int>(type: "integer", nullable: false),
                    taken = table.Column<int>(type: "integer", nullable: false),
                    rate_card_ids = table.Column<Guid[]>(type: "uuid[]", nullable: false),
                    edited = table.Column<bool>(type: "boolean", nullable: false),
                    removed = table.Column<bool>(type: "boolean", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_ad_slots", x => x.id);
                    table.CheckConstraint("ck_ad_slots_taken", "capacity >= 1 AND taken >= 0 AND taken <= capacity");
                    table.ForeignKey(
                        name: "fk_ad_slots_slot_patterns_pattern_id",
                        column: x => x.pattern_id,
                        principalTable: "slot_patterns",
                        principalColumn: "id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateTable(
                name: "ad_bookings",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    slot_id = table.Column<Guid>(type: "uuid", nullable: false),
                    rate_card_id = table.Column<Guid>(type: "uuid", nullable: false),
                    state = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    hold_until = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    order_id = table.Column<Guid>(type: "uuid", nullable: true),
                    note = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    released_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    released_for = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_ad_bookings", x => x.id);
                    table.ForeignKey(
                        name: "fk_ad_bookings_ad_slots_slot_id",
                        column: x => x.slot_id,
                        principalTable: "ad_slots",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_ad_bookings_rate_cards_rate_card_id",
                        column: x => x.rate_card_id,
                        principalTable: "rate_cards",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "ix_ad_blocks_starts_at_ends_at",
                table: "ad_blocks",
                columns: new[] { "starts_at", "ends_at" });

            migrationBuilder.CreateIndex(
                name: "ix_ad_bookings_hold_until",
                table: "ad_bookings",
                column: "hold_until",
                filter: "released_at IS NULL AND hold_until IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "ix_ad_bookings_order_id",
                table: "ad_bookings",
                column: "order_id");

            migrationBuilder.CreateIndex(
                name: "ix_ad_bookings_rate_card_id",
                table: "ad_bookings",
                column: "rate_card_id");

            migrationBuilder.CreateIndex(
                name: "ix_ad_bookings_slot_id",
                table: "ad_bookings",
                column: "slot_id",
                filter: "released_at IS NULL");

            migrationBuilder.CreateIndex(
                name: "ix_ad_slots_pattern_id_starts_at",
                table: "ad_slots",
                columns: new[] { "pattern_id", "starts_at" },
                unique: true,
                filter: "pattern_id IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "ix_ad_slots_starts_at",
                table: "ad_slots",
                column: "starts_at");

            migrationBuilder.CreateIndex(
                name: "ix_rate_cards_channel_id",
                table: "rate_cards",
                column: "channel_id");

            migrationBuilder.CreateIndex(
                name: "ix_rate_cards_position",
                table: "rate_cards",
                column: "position");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ad_blocks");

            migrationBuilder.DropTable(
                name: "ad_bookings");

            migrationBuilder.DropTable(
                name: "ad_slots");

            migrationBuilder.DropTable(
                name: "rate_cards");

            migrationBuilder.DropTable(
                name: "slot_patterns");
        }
    }
}
