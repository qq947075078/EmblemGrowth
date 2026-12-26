using System.Diagnostics;
using System.Text.Json;
using EmblemGrowth;
using FEFWRNGSolver.Domain;
using static EmblemGrowth.Engine;
using static EmblemGrowth.OutfitPlanner;

static class P27Audit
{
    static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);
    static JsonElement Read(object value) => JsonSerializer.SerializeToElement(value, Web);

    public static void Run()
    {
        VerifyPanelMultiCappedExhaustive();
        VerifyTimelineTargetsAndExtraExamExhaustive();
        VerifyPanelCancellation();
        RunPanelBenchmarks();
    }

    static void VerifyPanelMultiCappedExhaustive()
    {
        var rng = new Random(270127);
        int checkedCases = 0;
        for (int n = 0; n < 24; n++)
        {
            uint startSeed = (uint)rng.Next(1, 2000000000);
            int levels = 3 + (n % 2);
            int tickets = 1 + (n % 2);
            int swaps = 1 + (n % 2);
            byte floor = n % 3 == 0 ? (byte)0 : (byte)2;
            int jobCount = 3;
            int[][] candidates = new int[jobCount][];
            for (int j = 0; j < jobCount; j++)
                candidates[j] = Enumerable.Range(0, 9).Select(_ => 25 + rng.Next(80)).ToArray();
            int[] weights = Enumerable.Range(0, 9).Select(_ => 1 + rng.Next(5)).ToArray();
            int[] initStats = [30, 18, 14, 18, 16, 15, 14, 15, 14];
            int[] caps = initStats.Select((v, k) => v + 1 + ((k + n) % 2)).ToArray();
            var lim = new Limits(initStats, caps, [10, 10, 10, 10], 0, new int[9]);

            var actual = PanelPlanner.CalculateMulti(startSeed, candidates, floor, levels, tickets, weights, swaps, lim);
            if (actual.Limited)
                throw new Exception($"Unexpected beam truncation on small PanelMulti oracle case {n}");

            // Also verify single/2-job PanelPlanner.Calculate on the first two jobs
            var actualSingle = PanelPlanner.Calculate(startSeed, candidates[0], floor, levels, tickets, weights, candidates[1], swaps, lim);
            if (actualSingle.Limited)
                throw new Exception($"Unexpected beam truncation on small PanelSingle oracle case {n}");

            // Independent zero-pruning brute-force DFS oracle for 3 jobs
            (int Score, int NegUsed, int NegChanges) SolveDfs(int jc)
            {
                var best = (Score: -1, NegUsed: int.MinValue, NegChanges: int.MinValue);
                void Dfs(uint seed, int earned, int used, int changes, int job, int score, int[] panel)
                {
                    if (earned == levels)
                    {
                        var cand = (score, -used, -changes);
                        if (cand.CompareTo(best) > 0) best = cand;
                        return;
                    }
                    for (int j = 0; j < jc; j++)
                    {
                        int nc = changes + (j == job ? 0 : 1);
                        if (nc > swaps) continue;
                        var step = Level(seed, candidates[j], floor, panel, caps);
                        var np = (int[])panel.Clone();
                        int add = 0;
                        for (int k = 0; k < 9; k++)
                        {
                            np[k] += step.Gains[k];
                            add += step.Gains[k] * weights[k];
                        }
                        Dfs(step.Next, earned + 1, used, nc, j, score + add, np);
                    }
                    if (used < tickets)
                    {
                        uint nextSeed = RandomLevelUp.GetNextGrowthSeed(seed);
                        Dfs(nextSeed, earned, used + 1, changes, job, score, panel);
                    }
                }
                Dfs(startSeed, 0, 0, 0, 0, 0, (int[])initStats.Clone());
                return best;
            }

            var best3 = SolveDfs(jobCount);
            int actualUsed = actual.Route.Steps.Count(s => s.Exam);
            int actualChanges = 0, prevJob = 0;
            foreach (var st in actual.Route.Steps)
            {
                if (!st.Exam)
                {
                    if (st.ChoiceIndex != prevJob) actualChanges++;
                    prevJob = st.ChoiceIndex;
                }
            }
            if (actual.Route.Score != best3.Score || -actualUsed != best3.NegUsed || -actualChanges != best3.NegChanges)
                throw new Exception($"PanelMulti capped oracle mismatch case={n}: actual=({actual.Route.Score},{actualUsed},{actualChanges}) expected=({best3.Score},{-best3.NegUsed},{-best3.NegChanges})");

            var best2 = SolveDfs(2);
            int sUsed = actualSingle.Route.Steps.Count(s => s.Exam);
            int sChanges = 0;
            bool prevAlt = false;
            foreach (var st in actualSingle.Route.Steps)
            {
                if (!st.Exam)
                {
                    if (st.Alternate != prevAlt) sChanges++;
                    prevAlt = st.Alternate;
                }
            }
            if (actualSingle.Route.Score != best2.Score || -sUsed != best2.NegUsed || -sChanges != best2.NegChanges)
                throw new Exception($"PanelSingle capped oracle mismatch case={n}: actual=({actualSingle.Route.Score},{sUsed},{sChanges}) expected=({best2.Score},{-best2.NegUsed},{-best2.NegChanges})");

            checkedCases++;
        }
        Console.WriteLine($"PASS PanelPlanner.Calculate & CalculateMulti capped exhaustive oracle {checkedCases}/{checkedCases} cases");
    }

    static void VerifyTimelineTargetsAndExtraExamExhaustive()
    {
        var data = GrowthRateMasterData.Default;
        var roster = data.ClassRoster;
        int j0 = 6, j1 = 9, j2 = 30;
        var realRates = ToScreen(data.Calculate(new("PID_ディートリヒ", roster[j0].Id))).Select(x => (int)x).ToArray();
        var rng = new Random(270227);
        int checkedCases = 0;

        for (int n = 0; n < 24; n++)
        {
            uint startSeed = (uint)rng.Next(1, 2000000000);
            int startLv = 14;
            int len = 3 + (n % 2); // 3 or 4 levels
            int endLv = startLv + len;
            int[] weights = Enumerable.Range(0, 9).Select(_ => 1 + rng.Next(4)).ToArray();
            bool capped = n % 3 == 0;
            bool allowExtra = n % 2 == 0;
            int extraTier = n % 2; // 0 (初阶) or 1 (中阶)
            int[] initStats = [30, 18, 12, 18, 16, 14, 12, 14, 14];
            int[] caps = capped ? [32, 20, 14, 20, 18, 16, 14, 16, 16] : Enumerable.Repeat(99, 9).ToArray();
            int[] targets = [32, 20, 0, 20, 18, 0, 0, 0, 0];
            int[] hard = n % 4 == 0 ? [1, 3] : n % 4 == 1 ? [1] : [];
            int[] initStock = [2, 2, 0, 0];
            int[] supply1 = [0, 0, 1, 0, 0];
            var cur = new Config(j0, "", 0, 0, realRates);
            var kit = new Kit([j0], [], 1, 6, 0, 1, 0, [], 1, [j1]);
            var lim = new Limits(initStats, caps, initStock, 0, new int[9]);
            var basis = new Input(3, startLv, startSeed, 2, cur, kit, weights, 3, lim);
            var points = new[]
            {
                new TimelinePlanner.Milestone(startLv + 2, 1, 8, [roster[j2].Id], supply1)
            };
            var req = new TimelinePlanner.Request(basis, endLv, false, points, targets, hard, allowExtra, extraTier);
            var actual = Read(TimelinePlanner.Calculate(req));
            if (actual.GetProperty("limited").GetBoolean())
                throw new Exception($"Unexpected beam truncation on Timeline P27-02 oracle case {n}");
            int actualHardGap = actual.GetProperty("hardGap").GetInt32();
            int actualGap = actual.GetProperty("gap").GetInt32();
            int actualScore = actual.GetProperty("score").GetInt32();
            int actualExams = actual.GetProperty("exams").GetInt32();
            int actualChanges = actual.GetProperty("changes").GetInt32();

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

            var best = (NegHardGap: int.MinValue, NegGap: int.MinValue, Score: -1, NegExams: int.MinValue, NegChanges: int.MinValue);

            void Dfs(int l, uint seed, ulong owned, int lastJob, int exams, int changes, int score, int[] panel, int[] stock)
            {
                if (l == len)
                {
                    int gap = 0, hGap = 0;
                    for (int i = 0; i < 9; i++) if (targets[i] > 0) gap += Math.Max(0, targets[i] - panel[i]);
                    foreach (int h in hard) hGap += Math.Max(0, targets[h] - panel[h]);
                    var cand = (-hGap, -gap, score, -exams, -changes);
                    if (cand.CompareTo(best) > 0) best = cand;
                    return;
                }
                int lv = startLv + l;
                var curStock = (int[])stock.Clone();
                if (lv == startLv + 2)
                    for (int t = 0; t < 4; t++) curStock[t] += supply1[t];
                int[] avail = lv >= startLv + 2 ? [j0, j1, j2] : [j0, j1];
                int maxSkip = allowExtra ? Math.Min(basis.Tickets - exams, curStock[extraTier]) : 0;
                uint skipSeed = seed;
                for (int skip = 0; skip <= maxSkip; skip++)
                {
                    if (skip > 0) skipSeed = RandomLevelUp.GetNextGrowthSeed(skipSeed);
                    foreach (int job in avail)
                    {
                        ulong bit = 1UL << job;
                        bool needExam = (owned & bit) == 0;
                        uint sNext = skipSeed;
                        var nextStock = (int[])curStock.Clone();
                        if (skip > 0) nextStock[extraTier] -= skip;
                        if (needExam)
                        {
                            int tier = tiers[job];
                            if (exams + skip + 1 > basis.Tickets) continue;
                            if (tier is >= 0 and <= 3)
                            {
                                if (nextStock[tier] <= 0) continue;
                                nextStock[tier]--;
                            }
                            CertificationExam.GetMinimumPassRate(sNext, out sNext);
                        }
                        var step = Level(sNext, rateMap[job], 2, panel, caps);
                        var nextPanel = (int[])panel.Clone();
                        int add = 0;
                        for (int k = 0; k < 9; k++)
                        {
                            nextPanel[k] += step.Gains[k];
                            add += step.Gains[k] * weights[k];
                        }
                        Dfs(l + 1, step.Next, owned | bit, job, exams + skip + (needExam ? 1 : 0),
                            changes + (job == lastJob ? 0 : 1), score + add, nextPanel, nextStock);
                    }
                }
            }

            Dfs(0, startSeed, 1UL << j0, j0, 0, 0, 0, (int[])initStats.Clone(), (int[])initStock.Clone());
            if (-actualHardGap != best.NegHardGap || -actualGap != best.NegGap ||
                actualScore != best.Score || -actualExams != best.NegExams || -actualChanges != best.NegChanges)
                throw new Exception($"Timeline P27-02 oracle mismatch case={n}: actual=({actualHardGap},{actualGap},{actualScore},{actualExams},{actualChanges}) expected=({-best.NegHardGap},{-best.NegGap},{best.Score},{-best.NegExams},{-best.NegChanges})");
            checkedCases++;
        }
        // Also verify legacy JSON deserialization without Targets/Hard/AllowExtraExam fields
        var legacyJson = JsonSerializer.Serialize(new
        {
            basis = new Input(3, 14, 1266728945, 2, new Config(6, "", 0, 0, realRates), new Kit([6], [], 1, 6, 0, 1, 0, [], 1, []), Enumerable.Repeat(1, 9).ToArray(), 2, new Limits(null, null, [2, 1, 0, 0], 0, null)),
            end = 18,
            unlimited = false,
            points = Array.Empty<object>()
        }, Web);
        var legacyReq = JsonSerializer.Deserialize<TimelinePlanner.Request>(legacyJson, Web)!;
        if (legacyReq.Targets != null || legacyReq.Hard != null || legacyReq.AllowExtraExam || legacyReq.ExtraExamTier != 0)
            throw new Exception("Legacy TimelinePlanner JSON defaults mismatch");
        TimelinePlanner.Calculate(legacyReq);
        Console.WriteLine($"PASS TimelinePlanner Targets/Hard/AllowExtraExam exhaustive oracle {checkedCases}/{checkedCases} cases + legacy JSON compat");
    }

    static void VerifyPanelCancellation()
    {
        int[] r1 = [60, 45, 30, 65, 70, 40, 30, 55, 65];
        int[] r2 = [50, 75, 20, 60, 55, 55, 25, 45, 50];
        int[] w = [1, 4, 1, 4, 2, 1, 1, 1, 1];
        var lim = new Limits([28, 16, 12, 16, 15, 14, 12, 14, 14], [40, 30, 25, 30, 28, 26, 24, 26, 26], [20, 20, 20, 20], 0, new int[9]);
        var ct = new CancellationToken(true);
        int cancelled = 0;
        try { PanelPlanner.Calculate(1266728945, r1, 2, 40, 10, w, r2, 10, lim, ct); }
        catch (OperationCanceledException) { cancelled++; }
        try { PanelPlanner.CalculateMulti(1266728945, [r1, r2], 2, 40, 10, w, 10, lim, null, ct); }
        catch (OperationCanceledException) { cancelled++; }
        if (cancelled != 2) throw new Exception("PanelPlanner CancellationToken failed");
        Console.WriteLine("PASS PanelPlanner CancellationToken (2/2)");
    }

    static void RunPanelBenchmarks()
    {
        int[] rMain = [60, 45, 30, 65, 70, 40, 30, 55, 65];
        int[] rAlt = [50, 75, 20, 60, 55, 55, 25, 45, 50];
        int[] weights = [1, 4, 1, 4, 2, 1, 1, 1, 1];
        int[] init = [28, 16, 12, 16, 15, 14, 12, 14, 14];
        int[] caps = [75, 55, 40, 55, 50, 48, 42, 48, 48];
        var lim = new Limits(init, caps, [40, 40, 40, 40], 0, new int[9]);

        var rng = new Random(2727);
        int[][] multiJobs = Enumerable.Range(0, 8)
            .Select(_ => Enumerable.Range(0, 9).Select(__ => 25 + rng.Next(75)).ToArray())
            .ToArray();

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

        Bench("panel_single_98lv_40ex_20sw_capped", () =>
            PanelPlanner.Calculate(1266728945, rMain, 2, 98, 40, weights, rAlt, 20, lim));
        Bench("panel_multi_60lv_20ex_12sw_8jobs_capped", () =>
            PanelPlanner.CalculateMulti(1266728945, multiJobs, 2, 60, 20, weights, 12, lim));
    }
}
