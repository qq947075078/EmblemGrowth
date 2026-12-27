using System.Net.Http.Headers;
using System.Text.Json;

namespace EmblemGrowth;

internal static class PlannerChatClient
{
    private const int MaxRequestBytes = 512 * 1024;
    private const int MaxResponseBytes = 1024 * 1024;
    private const string TimeoutMessage = "AI 请求超时，请稍后重试";
    private const string InvalidResponse = "AI 服务返回的格式异常，请检查接口和模型";
    private static readonly HttpClient Client = new(CreateHandler()) { Timeout = Timeout.InfiniteTimeSpan };

    // Only locally authored messages may cross the native bridge.
    private sealed class ChatException(string message) : InvalidOperationException(message) { }

    internal static HttpClientHandler CreateHandler() => new()
    {
        AllowAutoRedirect = false,
        UseCookies = false
    };

    internal static string NormalizeEndpoint(string endpoint)
    {
        endpoint = endpoint?.Trim(' ') ?? "";
        if (endpoint.Length > 2048 || endpoint.Any(char.IsControl) || endpoint.IndexOfAny(['?', '#', '\\']) >= 0 ||
            !endpoint.StartsWith("https://", StringComparison.OrdinalIgnoreCase) ||
            !Uri.TryCreate(endpoint, UriKind.Absolute, out var uri) || !uri.IsWellFormedOriginalString() ||
            uri.Host.Length == 0 || uri.UserInfo.Length != 0 ||
            endpoint.StartsWith("https://@", StringComparison.OrdinalIgnoreCase) ||
            Uri.UnescapeDataString(endpoint).Any(char.IsControl))
            throw new ChatException("请输入有效的 HTTPS 接口地址，不能包含账号、查询参数或片段");

        string normalized = uri.AbsoluteUri;
        if (uri.AbsolutePath == "/") normalized += "v1/chat/completions";
        else if (uri.AbsolutePath.TrimEnd('/').EndsWith("/v1", StringComparison.Ordinal))
            normalized = normalized.TrimEnd('/') + "/chat/completions";
        if (normalized.Length > 2048) throw new ChatException("HTTPS 接口地址过长，请检查后重试");
        return normalized;
    }

    internal static string CheckModel(string model)
    {
        model = model?.Trim(' ') ?? "";
        if (model.Length is 0 or > 256 || model.Any(c => char.IsWhiteSpace(c) || char.IsControl(c)))
            throw new ChatException("请输入有效的模型名称，不能包含空白或控制字符");
        return model;
    }

    internal static Task<string> CompleteAsync(string endpoint, string model, string key, string system,
        string user, CancellationToken token, string? sessionId = null) =>
        CompleteAsync(Client, endpoint, model, key, system, user, token, sessionId);

    internal static async Task<string> CompleteAsync(HttpClient client, string endpoint, string model, string key,
        string system, string user, CancellationToken token, string? sessionId = null)
    {
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(token);
        deadline.CancelAfter(TimeSpan.FromSeconds(60));
        try
        {
            token.ThrowIfCancellationRequested();
            endpoint = NormalizeEndpoint(endpoint);
            model = CheckModel(model);
            if (string.IsNullOrEmpty(key) || key.Length > 8192 || key.Any(c => c is < '!' or > '~'))
                throw new ChatException("请检查 API 密钥，不能包含空格或换行");
            if (system.Length > MaxRequestBytes || user.Length > MaxRequestBytes)
                throw new ChatException("发送内容过长，请精简后重试");
            var body = JsonSerializer.SerializeToUtf8Bytes(new
            {
                model,
                stream = false,
                messages = new[] { new { role = "system", content = system }, new { role = "user", content = user } }
            });
            if (body.Length > MaxRequestBytes) throw new ChatException("发送内容过长，请精简后重试");

            using var request = new HttpRequestMessage(HttpMethod.Post, endpoint);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", key);
            if (request.RequestUri!.IdnHost.Equals("opencode.ai", StringComparison.OrdinalIgnoreCase))
            {
                sessionId ??= Guid.NewGuid().ToString("N");
                if (sessionId.Any(char.IsWhiteSpace) ||
                    !Guid.TryParseExact(sessionId, "N", out _) && !Guid.TryParseExact(sessionId, "D", out _))
                    throw new ChatException("AI 会话编号无效，请重新开始会话");
                request.Headers.Add("x-opencode-session", sessionId);
            }
            request.Content = new ByteArrayContent(body);
            request.Content.Headers.ContentType = new MediaTypeHeaderValue("application/json");
            using var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, deadline.Token)
                .ConfigureAwait(false);
            if (!response.IsSuccessStatusCode)
                throw new ChatException((int)response.StatusCode switch
                {
                    >= 300 and < 400 => "AI 接口要求跳转，已停止请求，请填写最终地址",
                    401 or 403 => "AI 服务验证失败，请检查 API 密钥和模型权限",
                    402 => "AI 服务额度不足，请检查账户余额",
                    408 or 504 => TimeoutMessage,
                    429 => "请求过于频繁或额度不足，请稍后重试或检查账户额度",
                    >= 500 => "AI 服务暂时不可用，请稍后重试",
                    _ => "AI 请求失败，请检查接口地址和模型名称"
                });

            // The same deadline and byte limit apply even without a Content-Length header.
            await response.Content.LoadIntoBufferAsync(MaxResponseBytes, deadline.Token).ConfigureAwait(false);
            var bytes = await response.Content.ReadAsByteArrayAsync(deadline.Token).ConfigureAwait(false);
            deadline.Token.ThrowIfCancellationRequested();
            return ReadContent(bytes);
        }
        catch (ChatException) { throw; }
        catch (Exception) when (token.IsCancellationRequested)
        {
            throw new OperationCanceledException("AI 请求已取消", token);
        }
        catch (Exception ex) when (ex is OperationCanceledException || deadline.IsCancellationRequested)
        {
            throw new ChatException(TimeoutMessage);
        }
        catch (HttpRequestException ex) when (ex.HttpRequestError == HttpRequestError.ConfigurationLimitExceeded)
        {
            throw new ChatException("AI 返回内容过长，请精简问题后重试");
        }
        catch (JsonException) { throw new ChatException(InvalidResponse); }
        catch (Exception) { throw new ChatException("无法连接 AI 服务，请检查网络和接口地址"); }
    }

    private static string ReadContent(byte[] bytes)
    {
        static JsonElement Field(JsonElement node, string name) =>
            node.ValueKind == JsonValueKind.Object && node.TryGetProperty(name, out var value) ? value : default;
        static string? Text(JsonElement node) => node.ValueKind == JsonValueKind.String ? node.GetString() : null;

        using var doc = JsonDocument.Parse(bytes, new JsonDocumentOptions { AllowDuplicateProperties = false });
        var choices = Field(doc.RootElement, "choices");
        if (choices.ValueKind != JsonValueKind.Array || choices.GetArrayLength() == 0)
            throw new ChatException(InvalidResponse);
        var choice = choices[0];
        var message = Field(choice, "message");
        var reason = Text(Field(choice, "finish_reason"));
        if (reason == "content_filter" || !string.IsNullOrWhiteSpace(Text(Field(message, "refusal"))))
            throw new ChatException("模型拒绝了本次请求，请调整问题后重试");
        if (reason == "length") throw new ChatException("模型回复被截断，请精简问题后重试");
        var content = Text(Field(message, "content"));
        if (string.IsNullOrWhiteSpace(content)) throw new ChatException(InvalidResponse);
        return content;
    }
}
