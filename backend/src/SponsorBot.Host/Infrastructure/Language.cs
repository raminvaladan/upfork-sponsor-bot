namespace SponsorBot.Host.Infrastructure;

/// <summary>
/// The API answers in the panel's language: the panel keeps the reader's choice in the sb_lang cookie, which comes
/// along with every /api request, and <see cref="Words"/> carries it through the request. No cookie means English, as
/// the panel itself defaults to.
/// </summary>
public static class Language
{
    public const string Cookie = "sb_lang";

    public static Lang Of(HttpContext http) => Langs.Parse(http.Request.Cookies[Cookie]) ?? Lang.En;

    /// <summary>First in the pipeline, so even the error handler's words follow it.</summary>
    public static IApplicationBuilder UseLanguage(this IApplicationBuilder app) => app.Use(async (http, next) =>
    {
        Words.Current = Of(http);
        await next();
    });
}
