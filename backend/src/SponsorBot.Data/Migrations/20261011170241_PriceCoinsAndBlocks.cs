using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SponsorBot.Data.Migrations
{
    /// <inheritdoc />
    public partial class PriceCoinsAndBlocks : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "coin",
                table: "rate_cards",
                type: "character varying(8)",
                maxLength: 8,
                nullable: false,
                defaultValue: "Usdt");

            migrationBuilder.AddColumn<int>(
                name: "max_blocks",
                table: "rate_cards",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "blocks",
                table: "ad_orders",
                type: "integer",
                nullable: false,
                defaultValue: 1);

            migrationBuilder.AddColumn<string>(
                name: "coin",
                table: "ad_orders",
                type: "character varying(8)",
                maxLength: 8,
                nullable: false,
                defaultValue: "Usdt");

            migrationBuilder.AddColumn<int>(
                name: "joins",
                table: "ad_orders",
                type: "integer",
                nullable: true);

            // A sponsorship by joins ordered so far bought one block: its card's joins.
            migrationBuilder.Sql("""
                UPDATE ad_orders o SET joins = c.joins
                FROM rate_cards c
                WHERE c.id = o.rate_card_id AND o.kind = 'GateSponsorship' AND c.joins IS NOT NULL
                """);

            // Amounts in the bot's texts now name their coin: an owner's rewritten "{price} USDT" becomes "{price} {coin}"
            // (and the TRX quote's variable is {or_coin} now), so a card priced in TRX never reads as USDT.
            migrationBuilder.Sql("""
                UPDATE bot_settings SET texts = replace(replace(replace(replace(replace(replace(texts::text,
                    '{price} USDT', '{price} {coin}'), '{total} USDT', '{total} {coin}'), '{amount} USDT', '{amount} {coin}'),
                    '{due} USDT', '{due} {coin}'), '{paid} USDT', '{paid} {coin}'), '{or_trx}', '{or_coin}')::jsonb
                WHERE texts IS NOT NULL
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "coin",
                table: "rate_cards");

            migrationBuilder.DropColumn(
                name: "max_blocks",
                table: "rate_cards");

            migrationBuilder.DropColumn(
                name: "blocks",
                table: "ad_orders");

            migrationBuilder.DropColumn(
                name: "coin",
                table: "ad_orders");

            migrationBuilder.DropColumn(
                name: "joins",
                table: "ad_orders");
        }
    }
}
