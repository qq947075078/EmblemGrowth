using System.Net;
using System.Text.Json;
using static EmblemGrowth.PlannerChatClient;

const string OpenCode = "https://opencode.ai/inference/go/openai/v1/chat/completions";
const string Host = "https://provider.invalid";
const string Model = "vendor/model-1:free";
const string Key = "mock-token-123";
const string SystemText = "system-only";
const string UserText = "private-question\n\"请规划\"";
const string Remote = "untrusted-server-message";
const string Response = """
    {"choices":[{"message":{"reasoning_content":"hidden","refusal":null,"content":"{\"plan\":\"目标\"}"}}]}
    """;

int checks = 0;
void Check(bool ok, string what)
{
    if (!ok) throw new Exception(what);
    checks++;
}

using var handler = CreateHandler();
Check(!handler.AllowAutoRedirect && !handler.UseCookies && !handler.UseDefaultCredentials, "private HTTP settings");
Check(NormalizeEndpoint(OpenCode) == OpenCode, "exact URL");
Check(NormalizeEndpoint("  " + Host + " ") == Host + "/v1/chat/completions", "host only");
Check(NormalizeEndpoint(Host + "/v1/") == Host + "/v1/chat/completions", "v1 base");
Check(NormalizeEndpoint("https://opencode.ai/inference/go/openai/v1") == OpenCode, "nested v1 base");
Check(NormalizeEndpoint(Host + ":8443/Custom/") == Host + ":8443/Custom/", "custom HTTPS URL");
Check(NormalizeEndpoint(NormalizeEndpoint(Host + "/v1")) == Host + "/v1/chat/completions", "stable saved URL");
Check(CheckModel(" " + Model + " ") == Model, "trim model");

var mock = new MockHandler();
using var client = new HttpClient(mock);
Task<string> Call(string url = OpenCode, string model = Model, string key = Key, string user = UserText,
    CancellationToken token = default, string? session = null) =>
    CompleteAsync(client, url, model, key, SystemText, user, token, session);

async Task Reject(Task<string> task, string expected, bool canceled = false)
{
    try { await task; }
    catch (Exception e)
    {
        Check(canceled ? e is OperationCanceledException : e is InvalidOperationException, "exception type");
        Check(e.Message.Contains(expected), "expected " + expected + ", got " + e.Message);
        Check(e.InnerException == null && !new[] { Host, OpenCode, Remote, Key, SystemText, "private-question" }
            .Any(e.ToString().Contains), "sanitized exception");
        return;
    }
    throw new Exception("expected failure for " + expected);
}

foreach (var url in new[] { "", "http://provider.invalid", "//provider.invalid", "https://",
    "https://@provider.invalid", "https://name:pw@provider.invalid", Host + "?key=" + Key, Host + "#",
    Host + "/\n", Host + "/%0d%0a", Host + "\\other", Host + "/a b", Host + "/" + new string('x', 2015) + "/v1" })
    await Reject(Call(url), "HTTPS");
foreach (var model in new[] { "", " ", "m a", "m\n", "m\0", new string('a', 257) })
    await Reject(Call(model: model), "模型");
foreach (var key in new[] { "", "a b", Key + "\r\nExtra: value", "密钥" })
    await Reject(Call(key: key), "密钥");
foreach (var session in new[] { "", "bad", Guid.NewGuid() + "\r\n" })
    await Reject(Call(session: session), "会话");
await Reject(Call(user: new string('a', 512 * 1024)), "过长");
await Reject(Call(token: new CancellationToken(true)), "取消", true);
Check(mock.Calls == 0, "invalid input and cancellation never reach the network");

var sessions = new List<string?>();
string? body = null;
mock.Respond = async (request, token) =>
{
    Check(request.Method == HttpMethod.Post && request.RequestUri!.Scheme == "https", "HTTPS POST");
    if (sessions.Count == 0) Check(request.RequestUri!.AbsoluteUri == OpenCode, "exact endpoint on wire");
    Check(request.Headers.Authorization?.ToString() == "Bearer " + Key, "per-request auth");
    Check(!request.Headers.Contains("Cookie") && request.Content!.Headers.ContentType?.MediaType == "application/json",
        "request headers");
    sessions.Add(request.Headers.TryGetValues("x-opencode-session", out var values) ? values.Single() : null);
    body = await request.Content!.ReadAsStringAsync(token);
    return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(Response) };
};
Check(await Call() == """{"plan":"目标"}""", "only assistant content");
using (var doc = JsonDocument.Parse(body!))
{
    var root = doc.RootElement;
    Check(root.EnumerateObject().Count() == 3 && root.GetProperty("model").GetString() == Model &&
        !root.GetProperty("stream").GetBoolean() && !body!.Contains(Key), "minimal nonstreaming request");
    var messages = root.GetProperty("messages");
    Check(messages.GetArrayLength() == 2 &&
        messages[0].GetProperty("role").GetString() == "system" && messages[0].GetProperty("content").GetString() == SystemText &&
        messages[1].GetProperty("role").GetString() == "user" && messages[1].GetProperty("content").GetString() == UserText,
        "exact two-message prompt");
}
await Call();
Check(sessions[0] != sessions[1] && sessions.All(s => Guid.TryParseExact(s, "N", out _)), "fresh session IDs");
var id = Guid.NewGuid().ToString("N");
await Call(session: id);
await Call(session: id);
Check(sessions[2] == id && sessions[3] == id, "session reuse");
await Call(Host, session: id);
await Call("https://opencode.ai.example.invalid", session: id);
await Call("https://other.opencode.ai", session: id);
Check(sessions.Skip(4).All(s => s == null) && !client.DefaultRequestHeaders.Any(), "provider isolation");

foreach (var (status, expected) in new[] { (301, "跳转"), (307, "跳转"), (400, "接口"), (401, "密钥"),
    (402, "额度"), (403, "权限"), (404, "模型"), (408, "超时"), (429, "频繁"), (500, "不可用") })
{
    int before = mock.Calls;
    mock.Respond = (_, _) => Task.FromResult(new HttpResponseMessage((HttpStatusCode)status)
    {
        Headers = { Location = new Uri(Host) },
        Content = new StringContent(Remote + Key),
        ReasonPhrase = Remote
    });
    await Reject(Call(), expected);
    Check(mock.Calls == before + 1, "no follow or retry");
}

void Reply(HttpContent content) => mock.Respond = (_, _) =>
    Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = content });
foreach (var invalid in new[] { Remote, "{}", """{"choices":[]}""", """{"choices":[],"choices":[{"message":{"content":"duplicate"}}]}""", """{"choices":[{"message":{"content":[]}}]}""",
    """{"choices":[{"message":{"reasoning":"hidden","content":null}}]}""" })
{
    Reply(new StringContent(invalid));
    await Reject(Call(), "格式");
}
Reply(new StringContent("""{"choices":[{"message":{"refusal":"untrusted-server-message","content":"ignored"}}]}"""));
await Reject(Call(), "拒绝");
Reply(new StringContent("""{"choices":[{"finish_reason":"content_filter"}]}"""));
await Reject(Call(), "拒绝");
Reply(new StringContent("""{"choices":[{"finish_reason":"length","message":{"content":"partial"}}]}"""));
await Reject(Call(), "截断");

Reply(new StringContent(Response + new string(' ', 1024 * 1024 - System.Text.Encoding.UTF8.GetByteCount(Response))));
Check(await Call() == """{"plan":"目标"}""", "exact response size limit");
var oversize = new byte[1024 * 1024 + 1];
Reply(new ByteArrayContent(oversize));
await Reject(Call(), "过长");
Reply(new StreamContent(new NonSeekable(oversize)));
await Reject(Call(), "过长");
mock.Respond = (_, _) => throw new HttpRequestException(Host + Remote + Key + SystemText + UserText);
await Reject(Call(), "网络");
mock.Respond = (_, _) => throw new InvalidOperationException(Remote + Key);
await Reject(Call(), "网络");
mock.Respond = (_, _) => throw new TaskCanceledException(Remote);
await Reject(Call(), "超时");
using var source = new CancellationTokenSource();
mock.Respond = (_, _) => { source.Cancel(); throw new OperationCanceledException(Remote); };
await Reject(Call(token: source.Token), "取消", true);
using var reading = new CancellationTokenSource();
var stalled = new StalledContent();
Reply(stalled);
var pending = Call(token: reading.Token);
await stalled.Started.Task.WaitAsync(TimeSpan.FromSeconds(3));
reading.Cancel();
await Reject(pending.WaitAsync(TimeSpan.FromSeconds(3)), "取消", true);

SkillChecks.Run(Check);
await PlannerChecks.Run(Check);
Console.WriteLine($"AI transport, skill and configuration checks passed ({checks} assertions, all HTTP calls mocked)");

sealed class StalledContent : HttpContent
{
    public TaskCompletionSource Started { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
    protected override bool TryComputeLength(out long length) { length = 0; return false; }
    protected override Task SerializeToStreamAsync(Stream stream, TransportContext? context) =>
        throw new Exception("Missing timeout token");
    protected override Task SerializeToStreamAsync(Stream stream, TransportContext? context, CancellationToken token)
    {
        Started.TrySetResult();
        return Task.Delay(Timeout.InfiniteTimeSpan, token);
    }
}

sealed class NonSeekable(byte[] bytes) : MemoryStream(bytes)
{
    public override bool CanSeek => false;
}

sealed class MockHandler : HttpMessageHandler
{
    public int Calls { get; private set; }
    public Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> Respond { get; set; } =
        (_, _) => throw new Exception("Unexpected HTTP request");

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken token)
    {
        Calls++;
        return Respond(request, token);
    }
}
