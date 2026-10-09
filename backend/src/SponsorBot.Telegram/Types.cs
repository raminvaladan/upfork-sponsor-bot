using System.Text.Json;
using System.Text.Json.Serialization;

namespace SponsorBot.Telegram;

// The few Bot API types Sponsor Bot reads. Field names follow the Bot API (snake_case on the wire).
// Updates themselves are stored raw; these records are only for the parts the code looks at.

public sealed record TgUser(long Id, bool IsBot, string FirstName, string? LastName = null, string? Username = null,
    string? LanguageCode = null, bool? IsPremium = null);

public sealed record TgChat(long Id, string Type, string? Title = null, string? Username = null,
    string? FirstName = null, string? LastName = null);

public sealed record TgMessage(long MessageId, TgChat Chat, long Date, TgUser? From = null, string? Text = null);

public sealed record TgChatMember(string Status, TgUser User, bool? CanInviteUsers = null, bool? CanPostMessages = null,
    bool? CanDeleteMessages = null, bool? CanEditMessages = null, bool? CanPinMessages = null, bool? IsMember = null);

public sealed record TgChatInviteLink(string InviteLink, string? Name = null, bool? CreatesJoinRequest = null);

public sealed record TgChatPhoto(string SmallFileId, string SmallFileUniqueId, string BigFileId, string BigFileUniqueId);

/// <summary>What getChat answers: the chat with its photo and, for admins with the right, its primary invite link.</summary>
public sealed record TgChatFullInfo(long Id, string Type, string? Title = null, string? Username = null,
    TgChatPhoto? Photo = null, string? InviteLink = null, bool? JoinByRequest = null);

public sealed record TgChatMemberUpdated(TgChat Chat, TgUser From, long Date, TgChatMember OldChatMember,
    TgChatMember NewChatMember, TgChatInviteLink? InviteLink = null, bool? ViaJoinRequest = null);

public sealed record TgCallbackQuery(string Id, TgUser From, TgMessage? Message = null, string? Data = null);

public sealed record TgChatJoinRequest(TgChat Chat, TgUser From, long Date, TgChatInviteLink? InviteLink = null);

public sealed record TgUpdate(long UpdateId, TgMessage? Message = null, TgCallbackQuery? CallbackQuery = null,
    TgChatMemberUpdated? MyChatMember = null, TgChatMemberUpdated? ChatMember = null,
    TgChatJoinRequest? ChatJoinRequest = null, TgMessage? ChannelPost = null);

public sealed record TgWebhookInfo(string Url, int PendingUpdateCount, string? IpAddress = null, long? LastErrorDate = null,
    string? LastErrorMessage = null, long? LastSynchronizationErrorDate = null, int? MaxConnections = null,
    string[]? AllowedUpdates = null);

public sealed record TgPhotoSize(string FileId, string FileUniqueId, int Width, int Height, long? FileSize = null);

public sealed record TgUserProfilePhotos(int TotalCount, TgPhotoSize[][] Photos);

public sealed record TgFile(string FileId, string FileUniqueId, long? FileSize = null, string? FilePath = null);

public sealed record TgResponseParameters(int? RetryAfter = null, long? MigrateToChatId = null);

public static class TelegramJson
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };
}

/// <summary>The member statuses the Bot API reports.</summary>
public static class MemberStatus
{
    public const string Creator = "creator";
    public const string Administrator = "administrator";
    public const string Member = "member";
    public const string Restricted = "restricted";
    public const string Left = "left";
    public const string Kicked = "kicked";
}
