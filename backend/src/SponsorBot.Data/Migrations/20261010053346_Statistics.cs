using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace SponsorBot.Data.Migrations
{
    /// <inheritdoc />
    public partial class Statistics : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "active_hour",
                table: "bot_users",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "stat_events",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    bot_id = table.Column<Guid>(type: "uuid", nullable: false),
                    kind = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    user_id = table.Column<long>(type: "bigint", nullable: true),
                    content_id = table.Column<Guid>(type: "uuid", nullable: true),
                    ref_id = table.Column<Guid>(type: "uuid", nullable: true),
                    source = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_stat_events", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "stat_hours",
                columns: table => new
                {
                    hour = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    bot_id = table.Column<Guid>(type: "uuid", nullable: false),
                    metric = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    key = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    value = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_stat_hours", x => new { x.hour, x.bot_id, x.metric, x.key });
                });

            migrationBuilder.CreateTable(
                name: "user_days",
                columns: table => new
                {
                    day = table.Column<DateOnly>(type: "date", nullable: false),
                    bot_id = table.Column<Guid>(type: "uuid", nullable: false),
                    user_id = table.Column<long>(type: "bigint", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_user_days", x => new { x.day, x.bot_id, x.user_id });
                });

            migrationBuilder.CreateIndex(
                name: "ix_campaign_joins_joined_at",
                table: "campaign_joins",
                column: "joined_at");

            migrationBuilder.CreateIndex(
                name: "ix_stat_events_at",
                table: "stat_events",
                column: "at");

            migrationBuilder.CreateIndex(
                name: "ix_stat_hours_bot_id_hour",
                table: "stat_hours",
                columns: new[] { "bot_id", "hour" });

            // Statistics start with the history the earlier tables kept: people's first visits, deliveries, gates
            // (90 days of them), gate joins and blocks. Starts and active hours before today were never recorded, so
            // a person's first and last visits stand in for them. The roll-up picks all of it up on its first run.
            migrationBuilder.Sql("""
                INSERT INTO stat_events (at, bot_id, kind, user_id, source)
                SELECT first_seen_at, bot_id, 'user', user_id,
                       CASE WHEN first_source ~ '^[A-Za-z0-9]{6,16}-[A-Za-z0-9_]{1,32}$'
                            THEN substring(first_source FROM position('-' IN first_source) + 1) END
                FROM bot_users;

                INSERT INTO stat_events (at, bot_id, kind, user_id, source)
                SELECT first_seen_at, bot_id, 'start', user_id,
                       CASE WHEN first_source ~ '^[A-Za-z0-9]{6,16}-[A-Za-z0-9_]{1,32}$'
                            THEN substring(first_source FROM position('-' IN first_source) + 1) END
                FROM bot_users WHERE starts > 0;

                INSERT INTO stat_events (at, bot_id, kind, user_id)
                SELECT first_seen_at, bot_id, 'active', user_id FROM bot_users
                UNION ALL
                SELECT last_seen_at, bot_id, 'active', user_id FROM bot_users
                WHERE date_trunc('hour', last_seen_at) <> date_trunc('hour', first_seen_at);

                INSERT INTO stat_events (at, bot_id, kind, user_id)
                SELECT blocked_at, bot_id, 'block', user_id FROM bot_users WHERE blocked_at IS NOT NULL;

                INSERT INTO stat_events (at, bot_id, kind, user_id, content_id, source)
                SELECT created_at, bot_id, 'open', user_id, content_id, source FROM gates
                UNION ALL
                SELECT created_at, bot_id, 'gate', user_id, content_id, source FROM gates
                UNION ALL
                SELECT passed_at, bot_id, 'pass', user_id, content_id, source FROM gates WHERE passed_at IS NOT NULL;

                -- A delivery that didn't follow a gate was a link opened by someone already in every channel.
                INSERT INTO stat_events (at, bot_id, kind, user_id, content_id, source)
                SELECT d.created_at, d.bot_id, 'open', d.user_id, d.content_id, d.source FROM deliveries d
                WHERE NOT EXISTS (
                    SELECT 1 FROM gates g
                    WHERE g.bot_id = d.bot_id AND g.user_id = d.user_id AND g.content_id = d.content_id
                      AND g.passed_at BETWEEN d.created_at - interval '1 minute' AND d.created_at + interval '1 minute');

                INSERT INTO stat_events (at, bot_id, kind, user_id, content_id, source)
                SELECT created_at, bot_id, 'deliver', user_id, content_id, source FROM deliveries;

                INSERT INTO stat_events (at, bot_id, kind, user_id, ref_id)
                SELECT at, bot_id, 'join', user_id, channel_id FROM channel_joins;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "stat_events");

            migrationBuilder.DropTable(
                name: "stat_hours");

            migrationBuilder.DropTable(
                name: "user_days");

            migrationBuilder.DropIndex(
                name: "ix_campaign_joins_joined_at",
                table: "campaign_joins");

            migrationBuilder.DropColumn(
                name: "active_hour",
                table: "bot_users");
        }
    }
}
