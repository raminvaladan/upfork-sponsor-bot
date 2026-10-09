using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace SponsorBot.Data.Migrations
{
    /// <inheritdoc />
    public partial class Gate : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Content uploaded before the gate existed goes behind it, like everything new.
            migrationBuilder.AddColumn<bool>(
                name: "gated",
                table: "contents",
                type: "boolean",
                nullable: false,
                defaultValue: true);

            migrationBuilder.CreateTable(
                name: "bot_settings",
                columns: table => new
                {
                    bot_id = table.Column<Guid>(type: "uuid", nullable: false),
                    gate_on = table.Column<bool>(type: "boolean", nullable: false),
                    per_visit = table.Column<int>(type: "integer", nullable: true),
                    order = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    regate = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    regate_hours = table.Column<int>(type: "integer", nullable: false),
                    texts = table.Column<string>(type: "jsonb", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_bot_settings", x => x.bot_id);
                    table.ForeignKey(
                        name: "fk_bot_settings_bots_bot_id",
                        column: x => x.bot_id,
                        principalTable: "bots",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "channel_claims",
                columns: table => new
                {
                    code = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    bot_id = table.Column<Guid>(type: "uuid", nullable: false),
                    expires_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    opened_by = table.Column<long>(type: "bigint", nullable: true),
                    chat_id = table.Column<long>(type: "bigint", nullable: true),
                    chat_title = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: true),
                    chat_username = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    chat_type = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_channel_claims", x => x.code);
                    table.ForeignKey(
                        name: "fk_channel_claims_bots_bot_id",
                        column: x => x.bot_id,
                        principalTable: "bots",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "channels",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    bot_id = table.Column<Guid>(type: "uuid", nullable: false),
                    chat_id = table.Column<long>(type: "bigint", nullable: false),
                    type = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    title = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: false),
                    username = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    member_count = table.Column<int>(type: "integer", nullable: true),
                    has_photo = table.Column<bool>(type: "boolean", nullable: false),
                    bot_status = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    can_invite_users = table.Column<bool>(type: "boolean", nullable: false),
                    can_post_messages = table.Column<bool>(type: "boolean", nullable: false),
                    can_delete_messages = table.Column<bool>(type: "boolean", nullable: false),
                    health = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    health_detail = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: true),
                    invite_link = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: true),
                    custom_join_url = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: true),
                    button_text = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    in_gate = table.Column<bool>(type: "boolean", nullable: false),
                    pinned = table.Column<bool>(type: "boolean", nullable: false),
                    position = table.Column<int>(type: "integer", nullable: false),
                    added_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    checked_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_channels", x => x.id);
                    table.ForeignKey(
                        name: "fk_channels_bots_bot_id",
                        column: x => x.bot_id,
                        principalTable: "bots",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "gates",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    bot_id = table.Column<Guid>(type: "uuid", nullable: false),
                    user_id = table.Column<long>(type: "bigint", nullable: false),
                    content_id = table.Column<Guid>(type: "uuid", nullable: false),
                    source = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: true),
                    channel_ids = table.Column<Guid[]>(type: "uuid[]", nullable: false),
                    missing_at_start = table.Column<Guid[]>(type: "uuid[]", nullable: false),
                    shown = table.Column<Guid[]>(type: "uuid[]", nullable: false),
                    checks = table.Column<int>(type: "integer", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    passed_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_gates", x => x.id);
                    table.ForeignKey(
                        name: "fk_gates_bots_bot_id",
                        column: x => x.bot_id,
                        principalTable: "bots",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_gates_contents_content_id",
                        column: x => x.content_id,
                        principalTable: "contents",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "channel_joins",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    bot_id = table.Column<Guid>(type: "uuid", nullable: false),
                    channel_id = table.Column<Guid>(type: "uuid", nullable: false),
                    user_id = table.Column<long>(type: "bigint", nullable: false),
                    gate_id = table.Column<long>(type: "bigint", nullable: true),
                    at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_channel_joins", x => x.id);
                    table.ForeignKey(
                        name: "fk_channel_joins_channels_channel_id",
                        column: x => x.channel_id,
                        principalTable: "channels",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "channel_photos",
                columns: table => new
                {
                    channel_id = table.Column<Guid>(type: "uuid", nullable: false),
                    data = table.Column<byte[]>(type: "bytea", nullable: false),
                    content_type = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_channel_photos", x => x.channel_id);
                    table.ForeignKey(
                        name: "fk_channel_photos_channels_channel_id",
                        column: x => x.channel_id,
                        principalTable: "channels",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "ix_channel_claims_bot_id_opened_by",
                table: "channel_claims",
                columns: new[] { "bot_id", "opened_by" });

            migrationBuilder.CreateIndex(
                name: "ix_channel_joins_bot_id_at",
                table: "channel_joins",
                columns: new[] { "bot_id", "at" });

            migrationBuilder.CreateIndex(
                name: "ix_channel_joins_channel_id_at",
                table: "channel_joins",
                columns: new[] { "channel_id", "at" });

            migrationBuilder.CreateIndex(
                name: "ix_channels_bot_id_chat_id",
                table: "channels",
                columns: new[] { "bot_id", "chat_id" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "ix_channels_bot_id_position",
                table: "channels",
                columns: new[] { "bot_id", "position" });

            migrationBuilder.CreateIndex(
                name: "ix_gates_bot_id_created_at",
                table: "gates",
                columns: new[] { "bot_id", "created_at" });

            migrationBuilder.CreateIndex(
                name: "ix_gates_bot_id_user_id_created_at",
                table: "gates",
                columns: new[] { "bot_id", "user_id", "created_at" });

            migrationBuilder.CreateIndex(
                name: "ix_gates_content_id",
                table: "gates",
                column: "content_id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "bot_settings");

            migrationBuilder.DropTable(
                name: "channel_claims");

            migrationBuilder.DropTable(
                name: "channel_joins");

            migrationBuilder.DropTable(
                name: "channel_photos");

            migrationBuilder.DropTable(
                name: "gates");

            migrationBuilder.DropTable(
                name: "channels");

            migrationBuilder.DropColumn(
                name: "gated",
                table: "contents");
        }
    }
}
