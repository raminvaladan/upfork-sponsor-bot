using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SponsorBot.Data.Migrations
{
    /// <inheritdoc />
    public partial class TrxPayments : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "coin",
                table: "ad_payments",
                type: "character varying(8)",
                maxLength: 8,
                nullable: false,
                defaultValue: "Usdt");

            migrationBuilder.AddColumn<decimal>(
                name: "coin_amount",
                table: "ad_payments",
                type: "numeric(18,6)",
                precision: 18,
                scale: 6,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<decimal>(
                name: "trx_rate",
                table: "ad_orders",
                type: "numeric(18,6)",
                precision: 18,
                scale: 6,
                nullable: true);

            // Every payment so far was USDT: its coin amount is its amount.
            migrationBuilder.Sql("UPDATE ad_payments SET coin_amount = amount");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "coin",
                table: "ad_payments");

            migrationBuilder.DropColumn(
                name: "coin_amount",
                table: "ad_payments");

            migrationBuilder.DropColumn(
                name: "trx_rate",
                table: "ad_orders");
        }
    }
}
