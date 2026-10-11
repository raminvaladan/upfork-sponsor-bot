namespace SponsorBot.Host.Infrastructure;

/// <summary>The one error shape the panel understands: a code to branch on, a sentence to show, and per-field messages.</summary>
public sealed record ApiError(string Code, string Message, IReadOnlyDictionary<string, string>? Fields = null);

public static class ApiResults
{
    public static IResult Error(int status, string code, string message) =>
        Results.Json(new ApiError(code, message), statusCode: status);

    public static IResult Invalid(IReadOnlyDictionary<string, string> fields) =>
        Results.Json(new ApiError("invalid", Words.T("Check the highlighted fields.", "فیلدهای مشخص‌شده را بررسی کنید."), fields),
            statusCode: StatusCodes.Status400BadRequest);
}

/// <summary>Collects field errors while validating a request body.</summary>
public sealed class FieldErrors
{
    private readonly Dictionary<string, string> _errors = new(StringComparer.Ordinal);

    public FieldErrors Check(string field, string? error)
    {
        if (error is not null && !_errors.ContainsKey(field)) _errors[field] = error;
        return this;
    }

    public bool Any => _errors.Count > 0;

    public IResult ToResult() => ApiResults.Invalid(_errors);
}
