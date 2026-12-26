using EmblemGrowth;
using static EmblemGrowth.OutfitPlanner;

static class P29Audit
{
    public static void Run()
    {
        VerifyStatusPanelOcr();
        VerifyCrossStageTeamExhaustive();
    }

    static ScreenshotRecognizer.GlyphCell RenderNumberMask(string digits, bool noiseGlare = false)
    {
        var templates = new Dictionary<char, string>
        {
            ['0'] = "01110100011001110101110011000101110",
            ['1'] = "00100011000010000100001000010001110",
            ['2'] = "01110100010000100110010001000011111",
            ['3'] = "11110000010000101110000010000111110",
            ['4'] = "00010001100101010010111110001000010",
            ['5'] = "11111100001111000001000011000101110",
            ['6'] = "01110100001111010001100011000101110",
            ['7'] = "11111000010001000100010000100001000",
            ['8'] = "01110100011000101110100011000101110",
            ['9'] = "01110100011000101111000010000101110"
        };
        int w = 36, h = 24;
        var mask = new int[w * h];
        if (noiseGlare)
        {
            for (int i = 0; i < mask.Length; i++) mask[i] = 1;
            return new(w, h, mask, 0.95);
        }
        int xOff = 3;
        foreach (char ch in digits)
        {
            var t = templates[ch];
            for (int gy = 0; gy < 7; gy++)
            for (int gx = 0; gx < 5; gx++)
            {
                if (t[gy * 5 + gx] == '1')
                {
                    for (int dy = 0; dy < 2; dy++)
                    for (int dx = 0; dx < 2; dx++)
                        mask[(4 + gy * 2 + dy) * w + (xOff + gx * 2 + dx)] = 1;
                }
            }
            xOff += 13;
        }
        int hi = mask.Count(v => v > 0);
        return new(w, h, mask, (double)hi / mask.Length);
    }

    static void VerifyStatusPanelOcr()
    {
        int[] expectedStats = [38, 24, 15, 29, 27, 21, 16, 22, 19];
        int[] expectedCaps = [62, 46, 38, 48, 45, 42, 36, 40, 44];
        var statCells = expectedStats.Select(v => RenderNumberMask(v.ToString())).ToArray();
        var capCells = expectedCaps.Select(v => RenderNumberMask(v.ToString())).ToArray();

        var clean = ScreenshotRecognizer.AnalyzeStatusPanel(new("clean_status.png", 1280, 720, statCells, capCells));
        for (int i = 0; i < 9; i++)
        {
            if (clean.Stats[i] != expectedStats[i])
                throw new Exception($"Status OCR stat[{i}] mismatch: actual={clean.Stats[i]} expected={expectedStats[i]}");
            if (clean.Caps![i] != expectedCaps[i])
                throw new Exception($"Status OCR cap[{i}] mismatch: actual={clean.Caps[i]} expected={expectedCaps[i]}");
        }
        if (clean.LowConfidenceCount != 0 || clean.Warnings.Length != 0)
            throw new Exception("Unexpected warnings on clean status panel OCR");

        // Glare/blur cell must be rejected as -1 (never guessed!)
        statCells[3] = RenderNumberMask("29", noiseGlare: true);
        capCells[0] = RenderNumberMask("10"); // cap < stat triggers warning
        var noisy = ScreenshotRecognizer.AnalyzeStatusPanel(new("noisy_status.png", 1280, 720, statCells, capCells));
        if (noisy.Stats[3] != -1 || noisy.LowConfidenceCount < 1 || !noisy.Warnings.Any(w => w.Contains("大于上限")))
            throw new Exception("Status OCR glare/sanity check failed");

        Console.WriteLine("PASS StatusPanel OCR clean 9+9 recognition, glare unknown rejection & sanity check");
    }

    static void VerifyCrossStageTeamExhaustive()
    {
        var rng = new Random(290129);
        int[] baseRates = [60, 45, 30, 65, 70, 40, 30, 55, 65];
        int[] weights = [1, 4, 1, 4, 2, 1, 1, 1, 1];
        var cur = new Config(6, "", 0, 0, baseRates);
        var kit = new Kit([6, 12], [], 1, 5, 0, 5, 0, []);
        int checkedCases = 0;

        for (int n = 0; n < 24; n++)
        {
            int curStock = 1 + (n % 4);       // 1..4 available NOW
            int futStock = 1 + ((n / 4) % 4); // 1..4 arriving in future window
            int mCount = 4;
            var members = new TeamOptimizer.MemberRequest[mCount];
            for (int i = 0; i < mCount; i++)
            {
                int stageOffset = i < 2 ? 0 : 1; // 2 immediate members, 2 future-window members
                members[i] = new TeamOptimizer.MemberRequest(
                    "p" + i, "队员" + i, i == (n % mCount), 0, 4, 3, 14,
                    (uint)(100000 + n * 131 + i * 17), 2, cur, kit, weights, null, 3,
                    null, null, null, 0, stageOffset);
            }
            var input = new TeamOptimizer.Input([curStock, 0, 0, 0], 0, members, [futStock, 0, 0, 0, 0]);
            var rep = TeamOptimizer.Calculate(input);

            // Build curves independently and exhaustively enumerate all feasible combinations
            var curves = new TeamOptimizer.CurvePoint[mCount][];
            for (int i = 0; i < mCount; i++)
                curves[i] = TeamOptimizer.BuildCurve(members[i], curStock + (members[i].StageOffset > 0 ? futStock : 0));

            foreach (var (kind, summary) in new[] { ("conservative", rep.Conservative), ("priority", rep.Priority), ("balanced", rep.Balanced) })
            {
                int examPenalty = kind == "balanced" ? 2 : 0;
                // Verify feasibility constraints on returned plan
                int actualU0 = summary.Allocations.Where((a, idx) => members[idx].StageOffset == 0).Sum(a => a.AllocatedExams);
                int actualU1 = summary.Allocations.Where((a, idx) => members[idx].StageOffset > 0).Sum(a => a.AllocatedExams);
                if (actualU0 > curStock || actualU0 + actualU1 > curStock + futStock)
                    throw new Exception($"Cross-stage feasibility violation case={n} kind={kind}: u0={actualU0}/{curStock}, total={actualU0 + actualU1}/{curStock + futStock}");

                // Brute-force optimal objective across all Cartesian combinations (c0, c1, c2, c3)
                int bestNet = int.MinValue, bestExams = int.MaxValue, bestRaw = int.MinValue, bestPrio = int.MinValue;
                bool BetterCand(int net, int ex, int raw, int prio)
                {
                    if (kind == "priority")
                    {
                        if (net != bestNet) return net > bestNet;
                        if (prio != bestPrio) return prio > bestPrio;
                        if (ex != bestExams) return ex < bestExams;
                        return raw > bestRaw;
                    }
                    if (kind == "conservative")
                    {
                        if (ex != bestExams) return ex < bestExams;
                        if (net != bestNet) return net > bestNet;
                        return raw > bestRaw;
                    }
                    if (net != bestNet) return net > bestNet;
                    if (ex != bestExams) return ex < bestExams;
                    return raw > bestRaw;
                }

                for (int c0 = 0; c0 < curves[0].Length; c0++)
                for (int c1 = 0; c1 < curves[1].Length; c1++)
                {
                    int u0 = curves[0][c0].Exams + curves[1][c1].Exams;
                    if (u0 > curStock) continue;
                    for (int c2 = 0; c2 < curves[2].Length; c2++)
                    for (int c3 = 0; c3 < curves[3].Length; c3++)
                    {
                        int u1 = curves[2][c2].Exams + curves[3][c3].Exams;
                        if (u0 + u1 > curStock + futStock) continue;
                        var pts = new[] { curves[0][c0], curves[1][c1], curves[2][c2], curves[3][c3] };
                        int ex = u0 + u1;
                        int raw = pts.Sum(p => p.Score);
                        int net = pts.Sum(p => p.ExtraScore - p.Exams * examPenalty);
                        int prio = pts.Where((_, idx) => members[idx].Priority).Sum(p => p.ExtraScore);
                        if (BetterCand(net, ex, raw, prio))
                        {
                            bestNet = net; bestExams = ex; bestRaw = raw; bestPrio = prio;
                        }
                    }
                }
                int actNet = summary.TotalScore - summary.TotalExams * examPenalty;
                if (summary.TotalExams != bestExams || summary.TotalScore != bestRaw || actNet != bestNet)
                    throw new Exception($"Cross-stage TeamOptimizer mismatch case={n} kind={kind}: actual=({actNet},{summary.TotalExams},{summary.TotalScore}) expected=({bestNet},{bestExams},{bestRaw})");
            }
            checkedCases++;
        }
        Console.WriteLine($"PASS TeamOptimizer cross-stage 2-window exhaustive oracle {checkedCases}/{checkedCases} cases x 3 strategies");
    }
}
