using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace SponsorBot.Data;

/// <summary>Lets `dotnet ef` build the model without starting the host.</summary>
internal sealed class DesignTimeFactory : IDesignTimeDbContextFactory<SponsorBotDbContext>
{
    public SponsorBotDbContext CreateDbContext(string[] args)
    {
        var connection = Environment.GetEnvironmentVariable("SPONSORBOT_DB")
            ?? "Host=localhost;Port=5434;Database=sponsorbot;Username=postgres;Password=postgres";
        var options = new DbContextOptionsBuilder<SponsorBotDbContext>().UseNpgsql(connection).Options;
        return new SponsorBotDbContext(options);
    }
}
