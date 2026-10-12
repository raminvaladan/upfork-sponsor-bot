using System.Security.Cryptography;
using System.Text;

namespace SponsorBot.Host.Features.Setup;

/// <summary>
/// The one-time code that proves whoever finishes first-run setup has the server, so a stranger who finds the panel's
/// address before its owner does can't take it. install.sh writes it to deploy/.env as SETUP_CODE (read here as
/// <c>Setup:Code</c>) and prints it; <c>manage.sh setup-code</c> shows it again. A production server started without one
/// makes its own and writes it to the log. Development and the tests run without a code.
/// </summary>
public sealed class SetupCode
{
    private const string Alphabet = "abcdefghjkmnpqrstuvwxyz23456789";

    public SetupCode(IConfiguration config, IHostEnvironment environment)
    {
        if (config["Setup:Code"] is { Length: > 0 } configured && Normalize(configured).Length > 0)
            Expected = configured.Trim();
        else if (environment.IsProduction())
        {
            Expected = New();
            Generated = true;
        }
    }

    /// <summary>The code setup asks for, or null when it asks for none.</summary>
    public string? Expected { get; }

    /// <summary>True when no code was configured and this process made one up (it says so in the log).</summary>
    public bool Generated { get; }

    public bool Required => Expected is not null;

    /// <summary>Spaces, dashes and capitals don't matter: people copy codes off a terminal.</summary>
    public bool Matches(string? given)
    {
        if (Expected is null) return true;
        if (string.IsNullOrWhiteSpace(given)) return false;
        return CryptographicOperations.FixedTimeEquals(
            Encoding.UTF8.GetBytes(Normalize(given)), Encoding.UTF8.GetBytes(Normalize(Expected)));
    }

    /// <summary>Four groups of four letters and digits that can't be mistaken for each other: "k7pm-x3qa-…".</summary>
    public static string New() =>
        string.Join('-', Enumerable.Range(0, 4).Select(_ => RandomNumberGenerator.GetString(Alphabet, 4)));

    private static string Normalize(string code) =>
        new(code.Where(char.IsLetterOrDigit).Select(char.ToLowerInvariant).ToArray());
}
