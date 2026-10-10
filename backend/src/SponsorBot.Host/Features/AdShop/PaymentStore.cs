using System.Text.Json;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using QRCoder;
using SponsorBot.Core.AdShop;
using SponsorBot.Core.Workspace;
using SponsorBot.Data;
using SponsorBot.Tron;

namespace SponsorBot.Host.Features.AdShop;

/// <summary>
/// The shop's payment settings, kept in app_settings like its rules. The TronGrid key is encrypted with the install's
/// key ring before it's stored, and only its last four characters ever leave the server.
/// </summary>
public sealed class PaymentStore(SponsorBotDbContext db, IDataProtectionProvider provider)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly IDataProtector _protector = provider.CreateProtector("SponsorBot.Payments.v1");

    public async Task<PaymentSettings> GetAsync(CancellationToken ct)
    {
        var row = await db.AppSettings.AsNoTracking().SingleOrDefaultAsync(s => s.Key == PaymentSettings.Key, ct);
        return row is null ? PaymentSettings.Default : JsonSerializer.Deserialize<PaymentSettings>(row.Value, Json) ?? PaymentSettings.Default;
    }

    /// <summary>Stages the new settings; the caller saves.</summary>
    public async Task SetAsync(PaymentSettings settings, DateTimeOffset now, CancellationToken ct)
    {
        var json = JsonSerializer.Serialize(settings, Json);
        var row = await db.AppSettings.SingleOrDefaultAsync(s => s.Key == PaymentSettings.Key, ct);
        if (row is null)
        {
            db.AppSettings.Add(new AppSetting { Key = PaymentSettings.Key, Value = json, UpdatedAt = now });
        }
        else
        {
            row.Value = json;
            row.UpdatedAt = now;
        }
    }

    public string Protect(string apiKey) => _protector.Protect(apiKey);

    /// <summary>The TronGrid key in the clear, or null when there's none (or the key ring that sealed it is gone).</summary>
    public string? ApiKey(PaymentSettings settings)
    {
        if (settings.ApiKeyProtected is not { Length: > 0 } sealedKey) return null;
        try
        {
            return _protector.Unprotect(sealedKey);
        }
        catch (global::System.Security.Cryptography.CryptographicException)
        {
            return null;
        }
    }

    public static TronNetwork Network(PaymentSettings settings) =>
        settings.Network == PaymentSettings.Nile ? TronNetwork.Nile : TronNetwork.Mainnet;

    /// <summary>The address as a QR code (PNG), for the payment message: wallets scan it to fill the address in.</summary>
    public static byte[] QrPng(string address)
    {
        using var generator = new QRCodeGenerator();
        using var data = generator.CreateQrCode(address, QRCodeGenerator.ECCLevel.M);
        return new PngByteQRCode(data).GetGraphic(12, [10, 10, 10], [255, 255, 255], drawQuietZones: true);
    }
}
