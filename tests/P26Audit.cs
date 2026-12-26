using System.Diagnostics;
using System.Text.Json;
using EmblemGrowth;
using FEFWRNGSolver.Domain;
using static EmblemGrowth.Engine;
using static EmblemGrowth.OutfitPlanner;

static class P26Audit
{
    static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);
    static JsonElement Read(object value) => JsonSerializer.SerializeToElement(value, Web);

    public static void Run()
    {
        VerifyTimelineExhaustive();
        VerifyTrainingCurveExact();
        VerifyMultiCursorAndCancel();
        RunBenchmarks();
    }

    static void VerifyTimelineExhaustive()
    {
        var data = GrowthRateMasterData.Default;
        var roster = data.ClassRoster;
        int j0 = 6, j1 = 9, j2 = 30;
        var realRates = ToScreen(data.Calculate(new("PID_ディートリヒ", roster[j0].Id))).Select(x => (int)x).ToArray();
        var rng = new Random(260126);
        int checkedCases = 0;

        for (int n = 0; n < 36; n++)
        {
            uint startSeed = (uint)rng.Next(1, 2000000000);
            int startLv = 14;
            int len = 4 + (n % 2);
            int endLv = startLv + len;
            int[] weights = Enumerable.Range(0, 9).Select(_ => 1 + rng.Next(4)).ToArray();
            bool capped = n % 3 == 0;
            bool unlimited = n % 2 == 0;
            int[] initStats = capped ? [30, 18, 12, 18, 16, 14, 12, 14, 14] : new int[9];
            int[] caps = capped ? [32, 20, 14, 20, 18, 16, 14, 16, 16] : Enumerable.Repeat(99, 9).ToArray();
            int[] initStock = [2, n % 4 == 0 ? 0 : 1, 0, 0];
            int[] supply1 = [0, n % 4 == 0 ? 1 : 0, 1, 0, 0];
            var cur = new Config(j0, "", 0, 0, realRates);
            var kit = new Kit([j0], [], 1, 6, 0, 1, 0, [], 1, [j1]);
            var lim = capped ? new Limits(initStats, caps, initStock, 0, new int[9]) : new Limits(null, null, initStock, 0, null);
            var basis = new Input(3, startLv, startSeed, 2, cur, kit, weights, 3, lim);
            var points = new[]
            {
                new TimelinePlanner.Milestone(startLv + 2, 1, 8, [roster[j2].Id], supply1),
                new TimelinePlanner.Milestone(startLv + 3, 3, 8, [], [0, 0, 0, 0, 0])
            };
            var req = new TimelinePlanner.Request(basis, endLv, unlimited, points);
            var actual = Read(TimelinePlanner.Calculate(req));
            int actualScore = actual.GetProperty("score").GetInt32();
            int actualExams = actual.GetProperty("exams").GetInt32();
            int actualChanges = actual.GetProperty("changes").GetInt32();
            if (actual.GetProperty("limited").GetBoolean())
                throw new Exception($"Unexpected beam truncation on small oracle case {n}");

            var rateMap = new Dictionary<int, int[]>
            {
                [j0] = cur.Rates,
                [j1] = Resolve(basis, j1, null, startLv).Rates,
                [j2] = Resolve(basis, j2, null, startLv).Rates
            };
            var tiers = new Dictionary<int, int>
            {
                [j0] = Certificate(roster[j0]),
                [j1] = Certificate(roster[j1]),
                [j2] = Certificate(roster[j2])
            };
            var best = (Score: -1, NegExams: int.MinValue, NegChanges: int.MinValue);

            void Dfs(int l, uint seed, ulong owned, int lastJob, int exams, int changes, int score, int[] panel, int[] stock)
            {
                if (l == len)
                {
                    var cand = (score, -exams, -changes);
                    if (cand.CompareTo(best) > 0) best = cand;
                    return;
                }
                int lv = startLv + l;
                var curStock = (int[])stock.Clone();
                if (lv == startLv + 2)
                    for (int t = 0; t < 4; t++) curStock[t] += supply1[t];
                byte floor = lv >= startLv + 3 ? (byte)0 : (byte)2;
                int[] avail = lv >= startLv + 2 ? [j0, j1, j2] : [j0, j1];
                foreach (int job in avail)
                {
                    ulong bit = 1UL << job;
                    bool needExam = (owned & bit) == 0;
                    uint sNext = seed;
                    var nextStock = curStock;
                    if (needExam)
                    {
                        int tier = tiers[job];
                        if (!unlimited && (exams >= basis.Tickets || (tier is >= 0 and <= 3 && curStock[tier] <= 0)))
                            continue;
                        if (!unlimited && tier is >= 0 and <= 3)
                        {
                            nextStock = (int[])curStock.Clone();
                            nextStock[tier]--;
                        }
                        CertificationExam.GetMinimumPassRate(sNext, out sNext);
                    }
                    var step = Level(sNext, rateMap[job], floor, capped ? panel : null, capped ? caps : null);
                    var nextPanel = (int[])panel.Clone();
                    int add = 0;
                    for (int k = 0; k < 9; k++)
                    {
                        nextPanel[k] += step.Gains[k];
                        add += step.Gains[k] * weights[k];
                    }
                    Dfs(l + 1, step.Next, owned | bit, job, exams + (needExam ? 1 : 0),
                        changes + (job == lastJob ? 0 : 1), score + add, nextPanel, nextStock);
                }
            }

            Dfs(0, startSeed, 1UL << j0, j0, 0, 0, 0, (int[])initStats.Clone(), (int[])initStock.Clone());
            if (actualScore != best.Score || -actualExams != best.NegExams || -actualChanges != best.NegChanges)
                throw new Exception($"Timeline oracle mismatch case={n}: actual=({actualScore},{actualExams},{actualChanges}) expected=({best.Score},{-best.NegExams},{-best.NegChanges})");
            checkedCases++;
        }
        Console.WriteLine($"PASS Timeline exhaustive oracle {checkedCases}/{checkedCases} cases");
    }

    static void VerifyTrainingCurveExact()
    {
        var cur = new Config(6, "", 0, 0, [60, 45, 30, 65, 70, 40, 30, 55, 65]);
        var kit = new Kit([6, 12, 13], [], 1, 5, 0, 5, 0, []);
        var lim = new Limits([28, 10, 10, 10, 10, 10, 10, 10, 10], Enumerable.Repeat(99, 9).ToArray(), null, 0, new int[9]);
        int[] weights = [1, 4, 1, 4, 2, 1, 1, 1, 1];
        for (int i = 0; i < 32; i++)
        {
            uint seed = 100u + (uint)(i * 7919);
            int maxB = 1 + (i % 6);
            int swaps = i % 3;
            int[] parts = i % 2 == 0 ? [2, 1] : [1, 1, 1];
            var curLim = i % 3 == 0 ? lim with { Caps = [30, 12, 12, 13, 12, 12, 12, 12, 12] } : lim;
            var basisCap = new Input(3, 14, seed, 2, cur, kit, weights, maxB, curLim);
            var curve = TrainingPlanner.Curve(new(basisCap, 17, [31, 12, 0, 13, 0, 0, 0, 0, 0], [1, 3], parts, swaps));
            for (int b = 0; b <= maxB; b++)
            {
                var single = TrainingPlanner.Calculate(new(basisCap with { Tickets = b }, 17, [31, 12, 0, 13, 0, 0, 0, 0, 0], [1, 3], parts, swaps));
                if (JsonSerializer.Serialize(curve[b].Best) != JsonSerializer.Serialize(single.Best) || curve[b].Limited != single.Limited)
                    throw new Exception($"TrainingPlanner.Curve mismatch at case={i} budget={b}");
            }
        }
        Console.WriteLine("PASS TrainingPlanner.Curve bit-exact equality 32/32 cases");
    }

    static void VerifyMultiCursorAndCancel()
    {
        var data = GrowthRateMasterData.Default;
        var choices = Enumerable.Range(0, data.ClassRoster.Length)
            .Where(j => Allowed(data.UnitRoster[0], data.ClassRoster[j], 5))
            .Take(20).Select(j => new Config(j, "", 0, 0, Enumerable.Repeat(55, 9).ToArray())).ToArray();
        var p1 = new Input(0, 1, 1266728945, 2, choices[0], new([0], [], 5, 0, 0, 98, 0, []), Enumerable.Repeat(1, 9).ToArray(), 0, null);
        choices = choices.Select(c => Resolve(p1, c.Job, null, 1)).ToArray();
        var p2 = p1 with { Seed = 1266728946 };
        var room = Enumerable.Repeat(999, 9).ToArray();
        // Interleave two different FreePlanner cursors (LRU retains both!)
        var a1 = Read(FreePlanner.Refine(p1, choices, room, 98 * 128, 98));
        var b1 = Read(FreePlanner.Refine(p2, choices, room, 98 * 128, 98));
        var a2 = Read(FreePlanner.Refine(p1, choices, room, 98 * 128, 98, false, a1.GetProperty("cursor").GetString()));
        var b2 = Read(FreePlanner.Refine(p2, choices, room, 98 * 128, 98, false, b1.GetProperty("cursor").GetString()));
        if (a2.GetProperty("work").GetInt32() <= a1.GetProperty("work").GetInt32() ||
            b2.GetProperty("work").GetInt32() <= b1.GetProperty("work").GetInt32())
            throw new Exception("LRU multi-cursor resume failed");

        // Verify CancellationToken stops planners cleanly
        var cancelled = new CancellationToken(true);
        int canceledCount = 0;
        try { TimelinePlanner.Calculate(new(p1 with { Level = 14, Kit = new([0], [], 1, 6, 0, 1, 0, []) }, 25, false, []), cancelled); }
        catch (OperationCanceledException) { canceledCount++; }
        try { FreePlanner.Refine(p1, choices, room, 98 * 128, 98, false, null, cancelled); }
        catch (OperationCanceledException) { canceledCount++; }
        try { FreePlanner.Scan(p1, choices, room, 1024, 0, cancelled); }
        catch (OperationCanceledException) { canceledCount++; }
        if (canceledCount != 3) throw new Exception("CancellationToken check failed");
        Console.WriteLine("PASS FreePlanner 4-slot LRU multi-cursor resume & CancellationToken (3/3)");
    }

    static void RunBenchmarks()
    {
        var data = GrowthRateMasterData.Default;
        var roster = data.ClassRoster;
        int[] weights = [1, 4, 1, 4, 2, 1, 1, 1, 1];
        var realRates = ToScreen(data.Calculate(new("PID_ディートリヒ", roster[6].Id))).Select(x => (int)x).ToArray();
        var mounts = data.Animals.Keys.Take(6).Select(id => new Mount(id, 4)).ToArray();
        var cur = new Config(6, "", 0, 0, realRates);
        var allJobs = Enumerable.Range(0, roster.Length).Where(i => Allowed(data.UnitRoster[3], roster[i], 5)).ToArray();
        var limCap = new Limits([28, 16, 10, 16, 14, 12, 10, 11, 12], [44, 34, 28, 34, 32, 30, 26, 28, 30], [8, 4, 3, 2], 0, new int[9]);

        var basis40 = new Input(3, 14, 1266728945, 2, cur,
            new Kit([6, 9, 12, 13], mounts, 1, 8, 2, 1, 0, [], 1, allJobs.Take(18).ToArray()),
            weights, 8, limCap);
        var req40 = new TimelinePlanner.Request(basis40, 54, false, [
            new(23, 1, 8, [roster[30].Id], [0, 1, 2, 0, 0]),
            new(35, 3, 10, [], [0, 0, 1, 1, 0])
        ]);

        var basis85 = new Input(3, 14, 1266728945, 2, cur,
            new Kit([6, 9, 12, 13], mounts, 5, 10, 4, 1, 0, [], 1, allJobs),
            weights, 12, new Limits(null, null, [8, 4, 4, 4], 0, null));
        var req85 = new TimelinePlanner.Request(basis85, 99, false, []);

        var teamMembers = Enumerable.Range(0, 4).Select(i => new TeamOptimizer.MemberRequest(
            "p" + i, "m" + i, i == 0, 0, 16, 3, 14, 1266728945u + (uint)i, 2, cur,
            new Kit([6, 12, 13], [], 1, 5, 0, 5, 0, []), weights,
            new Limits([28, 10, 10, 10, 10, 10, 10, 10, 10], Enumerable.Repeat(99, 9).ToArray(), null, 0, new int[9]),
            5, [32, 13, 0, 14, 0, 0, 0, 0, 0], [1, 3], [1, 1, 1, 1, 1], 0)).ToArray();
        var teamIn = new TeamOptimizer.Input([16, 0, 0, 0], 0, teamMembers);

        static void Bench(string label, Func<object> action)
        {
            action();
            var times = new List<double>();
            long lastAlloc = 0;
            for (int i = 0; i < 5; i++)
            {
                long a0 = GC.GetAllocatedBytesForCurrentThread();
                var sw = Stopwatch.StartNew();
                action();
                sw.Stop();
                lastAlloc = GC.GetAllocatedBytesForCurrentThread() - a0;
                times.Add(sw.Elapsed.TotalMilliseconds);
            }
            times.Sort();
            Console.WriteLine($"BENCH {label}: median={times[2]:F1}ms alloc={lastAlloc / 1048576.0:F2} MiB");
        }

        Bench("timeline_40lv_capped_mounts", () => TimelinePlanner.Calculate(req40));
        Bench("timeline_85lv_fullroster_mounts", () => TimelinePlanner.Calculate(req85));
        Bench("team_4m_16exam_targets", () => TeamOptimizer.Calculate(teamIn));
    }
}
