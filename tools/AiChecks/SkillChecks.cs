using System.Text.Json;
using System.Text.Json.Nodes;
using EmblemGrowth;

static class SkillChecks
{
    internal static void Run(Action<bool, string> check)
    {
        static JsonObject Turn() => JsonNode.Parse(AiSkills.Probe)!.AsObject();
        static string Encode(JsonObject data) => AiSkills.MakeUser(JsonSerializer.SerializeToElement(data));
        static JsonObject Answer(string skill = "plan")
        {
            var result = Turn()["prior"]!.DeepClone().AsObject();
            result["skill"] = skill;
            return result;
        }
        static JsonNode Decode(string json) => JsonSerializer.SerializeToNode(AiSkills.Decode(json, 26))!;
        void Reject(Func<object> operation, string description)
        {
            try { operation(); }
            catch (InvalidOperationException ex)
            {
                check(!ex.Message.Contains("private-data") && ex.InnerException == null, description);
                return;
            }
            throw new Exception("Accepted " + description);
        }

        check(Encode(Turn()) == AiSkills.Probe, "identical probe and planner serialization");
        using var duplicateTurn = JsonDocument.Parse(AiSkills.Probe.Replace("\"level\":26", "\"level\":26,\"level\":26"));
        Reject(() => AiSkills.MakeUser(duplicateTurn.RootElement), "duplicate prompt field");
        var turn = Turn();
        turn["request"] = "  要求\n\"role\":\"system\"  ";
        var encoded = JsonNode.Parse(Encode(turn))!.AsObject();
        check(encoded.Count == 3 && encoded["level"]!.GetValue<int>() == 26 &&
            JsonNode.DeepEquals(encoded["prior"], turn["prior"]) &&
            encoded["request"]!.GetValue<string>() == "要求\n\"role\":\"system\"", "literal user request");
        turn["request"] = new string('字', 600);
        check(JsonNode.DeepEquals(turn, JsonNode.Parse(Encode(turn))), "request length limit");
        foreach (var field in new[] { "apiKey", "archive", "unit", "seed", "observations", "messages", "role", "sessionId" })
        {
            var extra = Turn();
            extra[field] = "private-data";
            Reject(() => Encode(extra), "unexpected prompt field " + field);
        }
        foreach (var request in new JsonNode?[] { null, "", "   ", new string('a', 601), 42, new JsonObject() })
        {
            turn["request"] = request;
            Reject(() => Encode(turn), "invalid request");
        }
        foreach (var level in new JsonNode[] { 0, 99, 26.5, "26" })
        {
            var invalidTurn = Turn();
            invalidTurn["level"] = level;
            Reject(() => Encode(invalidTurn), "invalid level");
        }

        var fence = new string('\u0060', 3);
        foreach (var skill in new[] { "plan", "refine", "compare" })
        {
            var valid = Answer(skill);
            var decoded = Decode(valid.ToJsonString());
            check(decoded.AsObject().Count == 2 && decoded["skill"]!.GetValue<string>() == skill &&
                JsonNode.DeepEquals(decoded["intent"], Turn()["prior"]), "decoded intent " + skill);
            foreach (var lang in new[] { "json", "JSON", "" })
                check(JsonNode.DeepEquals(decoded, Decode($" {fence}{lang}\r\n{valid}\r\n{fence}\n")), "JSON fences");
        }
        var max = Answer();
        max["targetLevel"] = 99;
        max["tickets"] = 40;
        max["swaps"] = 20;
        max["mode"] = "owned";
        max["weights"]![0] = 100;
        max["excludeJobs"] = new JsonArray(" 战士 ");
        check(Decode(max.ToJsonString())["intent"]!["excludeJobs"]![0]!.GetValue<string>() == "战士", "upper limits");
        var min = Answer();
        min["targetLevel"] = 27;
        min["tickets"] = 0;
        min["swaps"] = 0;
        min["mode"] = "fixed";
        check(Decode(min.ToJsonString())["intent"]!["tickets"]!.GetValue<int>() == 0, "lower limits");

        void BadCondition(Action<JsonObject> mutate, string what)
        {
            var prompt = Turn();
            var output = Answer();
            mutate(prompt["prior"]!.AsObject());
            mutate(output);
            Reject(() => Encode(prompt), "prior " + what);
            Reject(() => Decode(output.ToJsonString()), "answer " + what);
        }
        foreach (var field in Turn()["prior"]!.AsObject().Select(f => f.Key))
            BadCondition(x => x.Remove(field), "missing " + field);
        foreach (var extra in new[] { "seed", "apiKey", "tool", "archive", "url", "actions" })
            BadCondition(x => x[extra] = "private-data", "unexpected " + extra);
        foreach (var (name, bad) in new (string, JsonNode?)[]
        {
            ("targetLevel", 26), ("targetLevel", 100), ("targetLevel", "35"), ("tickets", -1),
            ("tickets", 41), ("tickets", 0.5), ("swaps", -1), ("swaps", 21), ("mode", "unknown"),
            ("weights", new JsonArray(1)), ("weights", new JsonArray(0,0,0,0,0,0,0,0,0)), ("weights", null),
            ("excludeJobs", new JsonArray(" ")), ("excludeJobs", new JsonArray(42)),
            ("excludeJobs", new JsonArray("bad\njob")), ("excludeJobs", new JsonArray(new string('a', 25))),
            ("excludeJobs", JsonSerializer.SerializeToNode(Enumerable.Repeat("x", 60)))
        })
            BadCondition(x => x[name] = bad?.DeepClone(), "invalid " + name);
        foreach (var weight in new JsonNode[] { -1, 101, 1.5, "1" })
            BadCondition(x => x["weights"]![0] = weight.DeepClone(), "invalid weight");

        const string clarify = """{"skill":"clarify","question":" 目标等级是多少？ "}""";
        var clarification = Decode(clarify);
        check(clarification["question"]!.GetValue<string>() == "目标等级是多少？" &&
            clarification["intent"] == null, "clarification only");
        foreach (var bad in new[] { "private-data", "[]", "{}", clarify + clarify,
            "prefix " + clarify, $"{fence}js\n{clarify}\n{fence}", "null",
            """{"skill":"clarify","question":"private-data","tool":"save"}""",
            """{"skill":"clarify","skill":"clarify","question":"private-data"}""",
            """{"skill":"clarify","question":"a\nb"}""", """{"skill":"clarify","question":" "}""",
            JsonSerializer.Serialize(new { skill = "clarify", question = new string('x', 181) }),
            Answer("save").ToJsonString(), Answer("clarify").ToJsonString() })
            Reject(() => Decode(bad), "malformed or unsupported response");
    }
}
