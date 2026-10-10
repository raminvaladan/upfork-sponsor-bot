using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SponsorBot.Data.Migrations
{
    /// <inheritdoc />
    public partial class AdPayments : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "ad_run_id",
                table: "outbox",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "can_pin_messages",
                table: "channels",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "done_at",
                table: "ad_orders",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "last_paid_at",
                table: "ad_orders",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "paid",
                table: "ad_orders",
                type: "numeric(18,6)",
                precision: 18,
                scale: 6,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "paid_at",
                table: "ad_orders",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "pay_by",
                table: "ad_orders",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "pay_to",
                table: "ad_orders",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "refund_due",
                table: "ad_orders",
                type: "numeric(18,6)",
                precision: 18,
                scale: 6,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "refund_note",
                table: "ad_orders",
                type: "character varying(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "refunded_at",
                table: "ad_orders",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "refunded_by",
                table: "ad_orders",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "reminders",
                table: "ad_orders",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.CreateTable(
                name: "ad_payments",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    order_id = table.Column<Guid>(type: "uuid", nullable: true),
                    order_number = table.Column<long>(type: "bigint", nullable: true),
                    bot_id = table.Column<Guid>(type: "uuid", nullable: false),
                    user_id = table.Column<long>(type: "bigint", nullable: false),
                    txid = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    network = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    state = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    problem = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: true),
                    note = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: true),
                    amount = table.Column<decimal>(type: "numeric(18,6)", precision: 18, scale: 6, nullable: false),
                    from_address = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    to_address = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    block_time = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    checks = table.Column<int>(type: "integer", nullable: false),
                    submitted_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    next_check_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    checked_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    decided_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    credited_by = table.Column<Guid>(type: "uuid", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_ad_payments", x => x.id);
                    table.ForeignKey(
                        name: "fk_ad_payments_ad_orders_order_id",
                        column: x => x.order_id,
                        principalTable: "ad_orders",
                        principalColumn: "id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateTable(
                name: "ad_runs",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    order_id = table.Column<Guid>(type: "uuid", nullable: false),
                    slot_id = table.Column<Guid>(type: "uuid", nullable: false),
                    kind = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    starts_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    state = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    stays_hours = table.Column<int>(type: "integer", nullable: true),
                    pin_hours = table.Column<int>(type: "integer", nullable: true),
                    days = table.Column<int>(type: "integer", nullable: true),
                    joins = table.Column<int>(type: "integer", nullable: true),
                    bot_id = table.Column<Guid>(type: "uuid", nullable: true),
                    chat_id = table.Column<long>(type: "bigint", nullable: true),
                    chat_title = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: true),
                    chat_username = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    message_id = table.Column<long>(type: "bigint", nullable: true),
                    outbox_id = table.Column<long>(type: "bigint", nullable: true),
                    started_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    pin_until = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    unpinned_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    ends_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    ended_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    campaign_id = table.Column<Guid>(type: "uuid", nullable: true),
                    audience = table.Column<int>(type: "integer", nullable: true),
                    reached = table.Column<int>(type: "integer", nullable: true),
                    problem = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_ad_runs", x => x.id);
                    table.ForeignKey(
                        name: "fk_ad_runs_ad_orders_order_id",
                        column: x => x.order_id,
                        principalTable: "ad_orders",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_ad_runs_campaigns_campaign_id",
                        column: x => x.campaign_id,
                        principalTable: "campaigns",
                        principalColumn: "id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateIndex(
                name: "ix_outbox_ad_run_id_status",
                table: "outbox",
                columns: new[] { "ad_run_id", "status" },
                filter: "ad_run_id IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "ix_ad_orders_status_pay_by",
                table: "ad_orders",
                columns: new[] { "status", "pay_by" });

            migrationBuilder.CreateIndex(
                name: "ix_ad_payments_decided_at",
                table: "ad_payments",
                column: "decided_at");

            migrationBuilder.CreateIndex(
                name: "ix_ad_payments_order_id",
                table: "ad_payments",
                column: "order_id");

            migrationBuilder.CreateIndex(
                name: "ix_ad_payments_state_next_check_at",
                table: "ad_payments",
                columns: new[] { "state", "next_check_at" });

            migrationBuilder.CreateIndex(
                name: "ix_ad_payments_txid",
                table: "ad_payments",
                column: "txid",
                unique: true,
                filter: "state <> 'Rejected'");

            migrationBuilder.CreateIndex(
                name: "ix_ad_runs_campaign_id",
                table: "ad_runs",
                column: "campaign_id");

            migrationBuilder.CreateIndex(
                name: "ix_ad_runs_order_id",
                table: "ad_runs",
                column: "order_id");

            migrationBuilder.CreateIndex(
                name: "ix_ad_runs_state_starts_at",
                table: "ad_runs",
                columns: new[] { "state", "starts_at" });

            // Until a channel is checked again, a bot that may post there is taken to be able to pin too (Telegram gives
            // both with "Edit messages of others" in most channels); the next check puts in the real right.
            migrationBuilder.Sql("UPDATE channels SET can_pin_messages = can_post_messages;");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ad_payments");

            migrationBuilder.DropTable(
                name: "ad_runs");

            migrationBuilder.DropIndex(
                name: "ix_outbox_ad_run_id_status",
                table: "outbox");

            migrationBuilder.DropIndex(
                name: "ix_ad_orders_status_pay_by",
                table: "ad_orders");

            migrationBuilder.DropColumn(
                name: "ad_run_id",
                table: "outbox");

            migrationBuilder.DropColumn(
                name: "can_pin_messages",
                table: "channels");

            migrationBuilder.DropColumn(
                name: "done_at",
                table: "ad_orders");

            migrationBuilder.DropColumn(
                name: "last_paid_at",
                table: "ad_orders");

            migrationBuilder.DropColumn(
                name: "paid",
                table: "ad_orders");

            migrationBuilder.DropColumn(
                name: "paid_at",
                table: "ad_orders");

            migrationBuilder.DropColumn(
                name: "pay_by",
                table: "ad_orders");

            migrationBuilder.DropColumn(
                name: "pay_to",
                table: "ad_orders");

            migrationBuilder.DropColumn(
                name: "refund_due",
                table: "ad_orders");

            migrationBuilder.DropColumn(
                name: "refund_note",
                table: "ad_orders");

            migrationBuilder.DropColumn(
                name: "refunded_at",
                table: "ad_orders");

            migrationBuilder.DropColumn(
                name: "refunded_by",
                table: "ad_orders");

            migrationBuilder.DropColumn(
                name: "reminders",
                table: "ad_orders");
        }
    }
}
