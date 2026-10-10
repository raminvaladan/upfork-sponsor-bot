using System.Globalization;
using System.Text;

namespace SponsorBot.Host.Infrastructure;

/// <summary>
/// CSV the way spreadsheets read it: a UTF-8 byte order mark (or Excel garbles titles in Persian, Arabic or Russian),
/// commas, CRLF line ends, quotes where a cell needs them, times in the workspace's zone, and any text a spreadsheet
/// would run as a formula (=, +, -, @ at the start: channel titles and names come from strangers) made plain text.
/// </summary>
public sealed class Csv(TimeZoneInfo zone)
{
    private readonly StringBuilder _text = new();

    public Csv Row(params object?[] cells)
    {
        _text.AppendJoin(',', cells.Select(Cell)).Append("\r\n");
        return this;
    }

    public string Text => _text.ToString();

    public IResult ToResult(string fileName)
    {
        var bytes = Encoding.UTF8.GetPreamble().Concat(Encoding.UTF8.GetBytes(Text)).ToArray();
        return Results.File(bytes, "text/csv; charset=utf-8", fileName);
    }

    public string Cell(object? value) => value switch
    {
        null => "",
        string s => Quote(Defuse(s)),
        DateTimeOffset at => TimeZoneInfo.ConvertTime(at, zone).ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture),
        DateOnly day => day.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
        bool flag => flag ? "yes" : "no",
        Enum e => Quote(Defuse(e.ToString())),
        IFormattable number => number.ToString(null, CultureInfo.InvariantCulture),
        _ => Quote(Defuse(value.ToString() ?? "")),
    };

    /// <summary>Text starting like a formula gets an apostrophe in front, which spreadsheets show as plain text.</summary>
    public static string Defuse(string text) =>
        text.Length > 0 && text[0] is '=' or '+' or '-' or '@' or '\t' or '\r' ? "'" + text : text;

    public static string Quote(string text) =>
        text.IndexOfAny([',', '"', '\n', '\r']) >= 0 || text.StartsWith(' ') || text.EndsWith(' ')
            ? "\"" + text.Replace("\"", "\"\"") + "\""
            : text;
}
