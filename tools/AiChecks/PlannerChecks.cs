using System.Text.Json;
using System.Text.Json.Nodes;
using EmblemGrowth;
using Microsoft.Maui.Storage;
using Offline = EmblemGrowth.HttpClientHandler;

static class PlannerChecks
{
    const string Endpoint = "https://provider.invalid/v1/chat/completions";
    const string Other = "https://other.invalid/v1/chat/completions";
    const string Key = "mock-secret-123";
    const string Model = "example-1";

    static JsonElement Config(bool remember, string apiKey = Key, string endpoint = Endpoint, string model = Model) =>
        JsonSerializer.SerializeToElement(new { endpoint, model, apiKey, remember });

    static JsonElement Ask(string request)
    {
        var turn = JsonNode.Parse(AiSkills.Probe)!;
        turn["request"] = request;
        return JsonSerializer.SerializeToElement(new { turn, session = Guid.NewGuid().ToString("N") });
    }

    static void Reply(string content)
    {
        var json = JsonSerializer.Serialize(new { choices = new[] { new { message = new { content } } } });
        Offline.Respond = (_, _) => Task.FromResult(new HttpResponseMessage { Content = new StringContent(json) });
    }

    internal static async Task Run(Action<bool, string> check)
    {
        using var handler = PlannerChatClient.CreateHandler();
        check(handler.GetType() == typeof(Offline), "offline planner transport");
        var storage = SecureStorage.Default;
        var planner = new AiPlanner();
        Task<object> Call(string op, JsonElement input = default) => planner.HandleAsync(op, input);

        async Task Status(Task<object> pending, bool enabled, bool remember, string? endpoint = null, string? model = null)
        {
            var status = JsonSerializer.SerializeToElement(await pending);
            check(status.EnumerateObject().Count() == 4 && !status.GetRawText().Contains(Key), "status excludes secrets");
            check(status.GetProperty("enabled").GetBoolean() == enabled &&
                status.GetProperty("remember").GetBoolean() == remember, "connection flags");
            if (endpoint != null) check(status.GetProperty("endpoint").GetString() == endpoint, "connection endpoint");
            if (model != null) check(status.GetProperty("model").GetString() == model, "connection model");
        }
        async Task Reject(Task<object> pending, string reason)
        {
            try { await pending; }
            catch (InvalidOperationException e)
            {
                check(e.Message.Contains(reason), "expected rejection for " + reason);
                check(e.InnerException == null && !new[] { Key, "private-", Endpoint, Other }.Any(e.ToString().Contains),
                    "safe planner error");
                return;
            }
            throw new Exception("Expected rejection for " + reason);
        }

        await Status(Call("aiStatus"), false, false, "https://opencode.ai/inference/go/openai/v1/chat/completions",
            "deepseek-v4.1-flash");
        await Reject(Call("aiTest"), "设置");
        await Reject(Call("aiAsk", Ask("到35级")), "设置");
        await Reject(Call("aiConfigure", Config(false, "")), "密钥");
        await Reject(Call("aiConfigure", Config(true, Key + "\r\nother")), "密钥");
        await Reject(Call("aiConfigure", Config(true, model: Key)), "密钥");
        await Reject(Call("aiConfigure", Config(true, endpoint: Endpoint + "/" + Key)), "密钥");
        await Reject(Call("aiConfigure", Config(true, endpoint: "http://other.invalid")), "HTTPS");
        await Status(Call("aiConfigure", Config(false, endpoint: "https://provider.invalid/v1")), true, false, Endpoint, Model);
        check(storage.Records.Count == 0, "session-only config");
        await Status(new AiPlanner().HandleAsync("aiStatus", default), false, false);

        await Status(Call("aiConfigure", Config(true, "", model: "example-2")), true, true, Endpoint, "example-2");
        var saved = storage.Records.Single();
        check(saved.Value.Contains(Key), "same-endpoint key reused");
        planner = new AiPlanner();
        await Status(Call("aiStatus"), true, true, Endpoint, "example-2");
        foreach (var target in new[] { Other, Endpoint + "/different" })
            await Reject(Call("aiConfigure", Config(true, "", target)), "密钥");
        storage.WriteError = true;
        await Reject(Call("aiConfigure", Config(true, endpoint: Other)), "保存");
        storage.WriteError = false;
        check(storage.Records.Single().Equals(saved), "failed change keeps saved credentials");
        await Status(Call("aiStatus"), true, true, Endpoint, "example-2");
        storage.RemoveError = true;
        await Reject(Call("aiConfigure", Config(false, "")), "清除");
        storage.RemoveError = false;
        storage.RefuseRemove = true;
        await Reject(Call("aiConfigure", Config(false, "")), "清除");
        check(storage.Records.Single().Equals(saved), "false remove retains saved data");
        await Status(Call("aiStatus"), true, true, Endpoint, "example-2");
        storage.RefuseRemove = false;
        await Status(Call("aiConfigure", Config(false, "")), true, false, Endpoint, Model);
        check(storage.Records.Count == 0, "opting out removes persisted credentials");
        await Status(new AiPlanner().HandleAsync("aiStatus", default), false, false);
        await Reject(Call("aiAsk", Ask("不要发送 " + Key)), "密钥");
        check(Offline.Calls == 0, "configuration and unsafe prompt do not send requests");

        await Reject(Call("aiTest"), "网络");
        check(Offline.Calls == 1, "offline failure without retry");
        Reply("""{"skill":"clarify","question":"目标等级是多少？"}""");
        await Reject(Call("aiTest"), "测试目标");
        var answer = JsonSerializer.SerializeToElement(await Call("aiAsk", Ask("规划一下")));
        check(answer.GetProperty("skill").GetString() == "clarify", "validated question returned");
        Reply("""{"skill":"clarify","question":"mock-secret-123"}""");
        await Reject(Call("aiAsk", Ask("规划一下")), "敏感");
        Reply("""{"skill":"clarify","question":"\u006dock-secret-123"}""");
        await Reject(Call("aiAsk", Ask("规划一下")), "敏感");
        Reply("""{"skill":"plan","targetLevel":35,"tickets":3,"swaps":3,"mode":"smart","weights":[0,10,0,10,10,0,0,1,0],"excludeJobs":[]}""");
        check(await Call("aiTest") is true, "probe success without exposing response");

        Offline.Respond = async (_, token) =>
        {
            await Task.Delay(Timeout.InfiniteTimeSpan, token);
            throw new Exception("Expected cancellation");
        };
        var active = Call("aiTest");
        await Reject(Call("aiConfigure", Config(true)), "进行");
        await Reject(Call("aiTest"), "进行");
        check(await Call("aiStop") is true, "cancellation allowed while busy");
        try { await active.WaitAsync(TimeSpan.FromSeconds(3)); throw new Exception("Expected cancellation"); }
        catch (OperationCanceledException) { check(active.IsCanceled, "request canceled"); }

        const string replacement = "private-new-token";
        await Status(Call("aiConfigure", Config(true, replacement, Other)), true, true, Other, Model);
        check(!storage.Records.Single().Value.Contains(Key), "old token replaced");
        string? requestedEndpoint = null, bearer = null;
        Offline.Respond = (request, _) =>
        {
            requestedEndpoint = request.RequestUri!.AbsoluteUri;
            bearer = request.Headers.Authorization?.Parameter;
            return Task.FromResult(new HttpResponseMessage(System.Net.HttpStatusCode.Unauthorized));
        };
        await Reject(Call("aiTest"), "密钥");
        check(requestedEndpoint == Other && bearer == replacement, "only the replacement token reaches the new endpoint");
        storage.RemoveError = true;
        await Reject(Call("aiClear"), "清除");
        check(storage.Records.Count == 1, "failed deletion reported");
        storage.RemoveError = false;
        storage.RefuseRemove = true;
        await Reject(Call("aiClear"), "清除");
        check(storage.Records.Count == 1, "false remove cannot silently clear a stored key");
        storage.RefuseRemove = false;
        await Status(Call("aiClear"), false, false);
        check(storage.Records.Count == 0, "clear persisted data");
        storage.RefuseRemove = true;
        await Status(Call("aiClear"), false, false);
        storage.RefuseRemove = false;
        await Reject(Call("aiConfigure", Config(false, "", Other)), "密钥");

        foreach (var bad in new[]
        {
            "private-invalid-json", "{}", saved.Value.Replace("https:", "http:"), saved.Value.Replace(Key, ""),
            saved.Value.Replace($"\"{Key}\"", "null"), saved.Value.Replace(Key, "bad\\nkey"),
            saved.Value.Replace(Key, new string('k', 8193)), saved.Value.Replace("example-2", Key),
            saved.Value.Replace(Endpoint, Endpoint + "/" + Key)
        })
        {
            storage.Records[saved.Key] = bad;
            planner = new AiPlanner();
            await Reject(Call("aiStatus"), "读取");
            await Status(Call("aiClear"), false, false);
            check(storage.Records.Count == 0, "corrupt record can be cleared");
        }
        planner = new AiPlanner();
        storage.ReadError = true;
        await Reject(Call("aiStatus"), "读取");
        storage.ReadError = false;
        await Status(Call("aiStatus"), false, false);
    }
}
