using System.Numerics;
using System.Runtime.CompilerServices;
using System.Runtime.Intrinsics;
using System.Runtime.Intrinsics.Arm;
using System.Runtime.Intrinsics.X86;

namespace EmblemGrowth;

/// <summary>
/// Bit-exact high-throughput solver for FEFWRNGSolver's 31-bit GrowthRandom + GrowthRoll space.
/// Combines exact reciprocal multiplication (zero integer divisions for mod 1,000,000),
/// redundant-step elimination, rotating-register unrolling, early attempt-0 rejection,
/// and SIMD / 4-way branchless interleaved pipelines (LLVM auto-vectorizable on Android AOT).
/// </summary>
internal sealed class FastRollTable
{
    private const uint Mult = 1812433253u;
    // ceil(2^50 / 1_000_000) = 1_125_899_907. Exact for all 31-bit unsigned integers [0, 2^31 - 1]:
    // max error (2147 + 1) * 157_376 = 338_043_648 < 1_125_899_907.
    private const uint Recip1MU32 = 1125899907u;
    private const ulong Recip1M = 1125899907UL;
    private const uint OneMillion = 1_000_000u;

    [InlineArray(9)]
    internal struct UInt9 { private uint _e0; }
    [InlineArray(9)]
    internal struct Int9 { private int _e0; }

    public readonly int DrawCount;
    public readonly int GuaranteedMask;
    public readonly int BaseGrown;
    public readonly int Target;
    public readonly int MinAccepted;
    internal readonly Int9 Bits;
    internal readonly UInt9 Thresholds;
    internal readonly Int9 Weights;
    internal readonly Int9 GrownDelta;

    public FastRollTable(ReadOnlySpan<short> internalRates, byte floor)
    {
        int count = 0;
        int eligible = 0;
        int guaranteed = 0;
        Int9 bits = default;
        UInt9 thresholds = default;
        Int9 weights = default;
        Int9 grownDelta = default;

        for (int i = 0; i < internalRates.Length; i++)
        {
            int rate = internalRates[i];
            if (rate <= 0) continue;
            eligible++;
            int bit = 1 << i;
            if (rate >= 100) guaranteed |= bit;
            int rem = rate % 100;
            if (rem > 0)
            {
                bits[count] = bit;
                thresholds[count] = (uint)(rem * 10_000);
                weights[count] = rate * 100;
                // Only stats below 100% add a new distinct grown stat to PopCount(GuaranteedMask | bonusMask).
                grownDelta[count] = rate >= 100 ? 0 : 1;
                count++;
            }
        }
        DrawCount = count;
        GuaranteedMask = guaranteed;
        BaseGrown = BitOperations.PopCount((uint)guaranteed);
        Target = Math.Min((int)floor, eligible);
        MinAccepted = Math.Max(1, Target);
        Bits = bits;
        Thresholds = thresholds;
        Weights = weights;
        GrownDelta = grownDelta;
    }

    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    internal static uint Mod1M(uint x)
    {
        uint q = (uint)(((ulong)x * Recip1M) >> 50);
        return x - q * OneMillion;
    }

    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    private static void InitState(uint seed, out uint x, out uint y, out uint z, out uint w)
    {
        x = Mult * (seed ^ (seed >> 30));
        y = Mult * (x ^ (x >> 30)) + 1u;
        z = Mult * (y ^ (y >> 30)) + 2u;
        w = Mult * (z ^ (z >> 30)) + 3u;
    }

    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    private static uint Step31(ref uint x, ref uint y, ref uint z, ref uint w)
    {
        uint t = x ^ (x << 11);
        uint next = w ^ (w >> 19) ^ t ^ (t >> 8);
        x = y;
        y = z;
        z = w;
        w = next;
        return next & 0x7FFFFFFFu;
    }

    // In-place rotating Xorshift128 step: consumes oldest lane `oldest` and newest lane `newest`,
    // overwrites `oldest` with the new state, and returns the 31-bit random output.
    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    private static uint Rotate31(ref uint oldest, uint newest)
    {
        uint t = oldest ^ (oldest << 11);
        uint next = newest ^ (newest >> 19) ^ t ^ (t >> 8);
        oldest = next;
        return next & 0x7FFFFFFFu;
    }

    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    public static uint NextSeedOnly(uint seed)
    {
        InitState(seed, out uint x, out _, out _, out uint w);
        uint t = x ^ (x << 11);
        return (w ^ (w >> 19) ^ t ^ (t >> 8)) & 0x7FFFFFFFu;
    }

    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    public int RollBonusMask(uint seed, out uint nextSeed)
    {
        InitState(seed, out uint x, out uint y, out uint z, out uint w);
        int count = DrawCount;
        if (count == 0)
        {
            nextSeed = Step31(ref x, ref y, ref z, ref w);
            return 0;
        }

        ReadOnlySpan<uint> thresholds = Thresholds;
        ReadOnlySpan<int> bits = Bits;

        // First draw on attempt 0 uses the exact same RNG output as nextSeed.
        uint first = Step31(ref x, ref y, ref z, ref w);
        nextSeed = first;

        int bonusMask = Mod1M(first) < thresholds[0] ? bits[0] : 0;
        for (int i = 1; i < count; i++)
        {
            uint r = Step31(ref x, ref y, ref z, ref w);
            if (Mod1M(r) < thresholds[i])
                bonusMask |= bits[i];
        }
        int grown = BitOperations.PopCount((uint)(GuaranteedMask | bonusMask));
        if (grown >= MinAccepted)
            return bonusMask;

        return FinishRerolls(x, y, z, w);
    }

    [MethodImpl(MethodImplOptions.NoInlining)]
    internal int FinishRerolls(uint x, uint y, uint z, uint w)
    {
        int count = DrawCount;
        int guaranteed = GuaranteedMask;
        int minAccepted = MinAccepted;
        ReadOnlySpan<uint> thresholds = Thresholds;
        ReadOnlySpan<int> bits = Bits;
        ReadOnlySpan<int> weights = Weights;
        int bonusMask = 0;
        int grown = 0;

        for (int attempt = 1; attempt < 4; attempt++)
        {
            bonusMask = 0;
            for (int i = 0; i < count; i++)
            {
                uint r = Step31(ref x, ref y, ref z, ref w);
                if (Mod1M(r) < thresholds[i])
                    bonusMask |= bits[i];
            }
            grown = BitOperations.PopCount((uint)(guaranteed | bonusMask));
            if (grown >= minAccepted)
                return bonusMask;
        }

        int target = Target;
        while (grown < target)
        {
            int remaining = ~(guaranteed | bonusMask);
            int totalWeight = 0;
            for (int i = 0; i < count; i++)
                if ((remaining & bits[i]) != 0)
                    totalWeight += weights[i];

            int ticket = (int)Step31(ref x, ref y, ref z, ref w) % totalWeight;
            for (int i = 0; i < count; i++)
            {
                int bit = bits[i];
                if ((remaining & bit) == 0) continue;
                int weight = weights[i];
                if (ticket < weight)
                {
                    bonusMask |= bit;
                    grown++;
                    break;
                }
                ticket -= weight;
            }
        }
        return bonusMask;
    }

    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    internal bool MatchTail(uint state, ReadOnlySpan<int> masks, ReadOnlySpan<int> required, int startRow, out uint finalState)
    {
        for (int j = startRow; j < masks.Length; j++)
        {
            int m = masks[j];
            if (m == 0)
            {
                state = NextSeedOnly(state);
                continue;
            }
            int bonus = RollBonusMask(state, out state);
            if ((bonus & m) != required[j])
            {
                finalState = state;
                return false;
            }
        }
        finalState = state;
        return true;
    }

    public static bool ForceScalarForBenchmark { get; set; }

    public void SearchRange(
        long start,
        long stop,
        int[] masks,
        int[] required,
        ref long matches,
        List<Engine.Hit> found,
        CancellationToken token)
    {
        if (DrawCount == 0 || masks[0] == 0)
        {
            SearchRangeGeneric(start, stop, masks, required, ref matches, found, token);
            return;
        }

        long i = start;
        if (!ForceScalarForBenchmark)
        {
            if (Avx2.IsSupported && stop - i >= 8)
            {
                i = SearchRangeAvx2(i, stop, masks, required, ref matches, found, token);
            }
            else if (AdvSimd.Arm64.IsSupported && stop - i >= 4)
            {
                i = SearchRangeAdvSimd(i, stop, masks, required, ref matches, found, token);
            }
        }

        if (stop - i >= 4)
        {
            i = (DrawCount == 9 && GuaranteedMask == 0)
                ? SearchRangeScalar4Count9(i, stop, masks, required, ref matches, found, token)
                : SearchRangeScalar4(i, stop, masks, required, ref matches, found, token);
        }

        if (i < stop)
        {
            SearchRangeGeneric(i, stop, masks, required, ref matches, found, token);
        }
    }

    private void SearchRangeGeneric(
        long start,
        long stop,
        int[] masks,
        int[] required,
        ref long matches,
        List<Engine.Hit> found,
        CancellationToken token)
    {
        for (long i = start; i < stop; i++)
        {
            if ((i & 8191) == 0) token.ThrowIfCancellationRequested();
            if (MatchTail((uint)i, masks, required, 0, out uint endState))
            {
                if (++matches <= 16) found.Add(new((uint)i, endState));
            }
        }
    }

    // Zero-bounds-check, zero-move rotating-register 4-way kernel for the 95%+ common case (9 fractional stats).
    // Straight-line integer math with no exception edges enables LLVM -O2 auto-vectorization to ARM64 NEON on Mono AOT.
    private long SearchRangeScalar4Count9(
        long start,
        long stop,
        int[] masks,
        int[] required,
        ref long matches,
        List<Engine.Hit> found,
        CancellationToken token)
    {
        int mask0 = masks[0];
        int req0 = required[0];
        int baseGrown = BaseGrown;
        int minAccepted = MinAccepted;

        uint th0 = Thresholds[0], th1 = Thresholds[1], th2 = Thresholds[2], th3 = Thresholds[3], th4 = Thresholds[4],
             th5 = Thresholds[5], th6 = Thresholds[6], th7 = Thresholds[7], th8 = Thresholds[8];
        int bt0 = Bits[0], bt1 = Bits[1], bt2 = Bits[2], bt3 = Bits[3], bt4 = Bits[4],
            bt5 = Bits[5], bt6 = Bits[6], bt7 = Bits[7], bt8 = Bits[8];

        int seenMask = (bt0 | bt1 | bt2 | bt3 | bt4) & mask0;
        int seenReq = req0 & seenMask;

        long limit = stop - 3;
        long i = start;
        for (; i < limit; i += 4)
        {
            if (((i - start) & 8188) == 0) token.ThrowIfCancellationRequested();

            uint s0 = (uint)i, s1 = (uint)(i + 1), s2 = (uint)(i + 2), s3 = (uint)(i + 3);

            uint x0 = Mult * (s0 ^ (s0 >> 30)), x1 = Mult * (s1 ^ (s1 >> 30)), x2 = Mult * (s2 ^ (s2 >> 30)), x3 = Mult * (s3 ^ (s3 >> 30));
            uint y0 = Mult * (x0 ^ (x0 >> 30)) + 1u, y1 = Mult * (x1 ^ (x1 >> 30)) + 1u, y2 = Mult * (x2 ^ (x2 >> 30)) + 1u, y3 = Mult * (x3 ^ (x3 >> 30)) + 1u;
            uint z0 = Mult * (y0 ^ (y0 >> 30)) + 2u, z1 = Mult * (y1 ^ (y1 >> 30)) + 2u, z2 = Mult * (y2 ^ (y2 >> 30)) + 2u, z3 = Mult * (y3 ^ (y3 >> 30)) + 2u;
            uint w0 = Mult * (z0 ^ (z0 >> 30)) + 3u, w1 = Mult * (z1 ^ (z1 >> 30)) + 3u, w2 = Mult * (z2 ^ (z2 >> 30)) + 3u, w3 = Mult * (z3 ^ (z3 >> 30)) + 3u;

            int b0 = 0, b1 = 0, b2 = 0, b3 = 0;
            int g0 = baseGrown, g1 = baseGrown, g2 = baseGrown, g3 = baseGrown;
            int h0, h1, h2, h3;

            // Draw 0: (x, y, z, w) -> overwrites x; new state order is (y, z, w, x); r0..3 are also nextSeed!
            uint next0 = Rotate31(ref x0, w0), next1 = Rotate31(ref x1, w1), next2 = Rotate31(ref x2, w2), next3 = Rotate31(ref x3, w3);
            h0 = Mod1M(next0) < th0 ? 1 : 0; h1 = Mod1M(next1) < th0 ? 1 : 0; h2 = Mod1M(next2) < th0 ? 1 : 0; h3 = Mod1M(next3) < th0 ? 1 : 0;
            b0 |= -h0 & bt0; g0 += h0; b1 |= -h1 & bt0; g1 += h1; b2 |= -h2 & bt0; g2 += h2; b3 |= -h3 & bt0; g3 += h3;

            // Draw 1: overwrites y; state order (z, w, x, y)
            uint r0 = Rotate31(ref y0, x0), r1 = Rotate31(ref y1, x1), r2 = Rotate31(ref y2, x2), r3 = Rotate31(ref y3, x3);
            h0 = Mod1M(r0) < th1 ? 1 : 0; h1 = Mod1M(r1) < th1 ? 1 : 0; h2 = Mod1M(r2) < th1 ? 1 : 0; h3 = Mod1M(r3) < th1 ? 1 : 0;
            b0 |= -h0 & bt1; g0 += h0; b1 |= -h1 & bt1; g1 += h1; b2 |= -h2 & bt1; g2 += h2; b3 |= -h3 & bt1; g3 += h3;

            // Draw 2: overwrites z; state order (w, x, y, z)
            r0 = Rotate31(ref z0, y0); r1 = Rotate31(ref z1, y1); r2 = Rotate31(ref z2, y2); r3 = Rotate31(ref z3, y3);
            h0 = Mod1M(r0) < th2 ? 1 : 0; h1 = Mod1M(r1) < th2 ? 1 : 0; h2 = Mod1M(r2) < th2 ? 1 : 0; h3 = Mod1M(r3) < th2 ? 1 : 0;
            b0 |= -h0 & bt2; g0 += h0; b1 |= -h1 & bt2; g1 += h1; b2 |= -h2 & bt2; g2 += h2; b3 |= -h3 & bt2; g3 += h3;

            // Draw 3: overwrites w; state order (x, y, z, w)
            r0 = Rotate31(ref w0, z0); r1 = Rotate31(ref w1, z1); r2 = Rotate31(ref w2, z2); r3 = Rotate31(ref w3, z3);
            h0 = Mod1M(r0) < th3 ? 1 : 0; h1 = Mod1M(r1) < th3 ? 1 : 0; h2 = Mod1M(r2) < th3 ? 1 : 0; h3 = Mod1M(r3) < th3 ? 1 : 0;
            b0 |= -h0 & bt3; g0 += h0; b1 |= -h1 & bt3; g1 += h1; b2 |= -h2 & bt3; g2 += h2; b3 |= -h3 & bt3; g3 += h3;

            // Draw 4: overwrites x; state order (y, z, w, x)
            r0 = Rotate31(ref x0, w0); r1 = Rotate31(ref x1, w1); r2 = Rotate31(ref x2, w2); r3 = Rotate31(ref x3, w3);
            h0 = Mod1M(r0) < th4 ? 1 : 0; h1 = Mod1M(r1) < th4 ? 1 : 0; h2 = Mod1M(r2) < th4 ? 1 : 0; h3 = Mod1M(r3) < th4 ? 1 : 0;
            b0 |= -h0 & bt4; g0 += h0; b1 |= -h1 & bt4; g1 += h1; b2 |= -h2 & bt4; g2 += h2; b3 |= -h3 & bt4; g3 += h3;

            if (g0 >= minAccepted && (b0 & seenMask) != seenReq &&
                g1 >= minAccepted && (b1 & seenMask) != seenReq &&
                g2 >= minAccepted && (b2 & seenMask) != seenReq &&
                g3 >= minAccepted && (b3 & seenMask) != seenReq)
            {
                continue;
            }

            // Draw 5: overwrites y; state order (z, w, x, y)
            r0 = Rotate31(ref y0, x0); r1 = Rotate31(ref y1, x1); r2 = Rotate31(ref y2, x2); r3 = Rotate31(ref y3, x3);
            h0 = Mod1M(r0) < th5 ? 1 : 0; h1 = Mod1M(r1) < th5 ? 1 : 0; h2 = Mod1M(r2) < th5 ? 1 : 0; h3 = Mod1M(r3) < th5 ? 1 : 0;
            b0 |= -h0 & bt5; g0 += h0; b1 |= -h1 & bt5; g1 += h1; b2 |= -h2 & bt5; g2 += h2; b3 |= -h3 & bt5; g3 += h3;

            // Draw 6: overwrites z; state order (w, x, y, z)
            r0 = Rotate31(ref z0, y0); r1 = Rotate31(ref z1, y1); r2 = Rotate31(ref z2, y2); r3 = Rotate31(ref z3, y3);
            h0 = Mod1M(r0) < th6 ? 1 : 0; h1 = Mod1M(r1) < th6 ? 1 : 0; h2 = Mod1M(r2) < th6 ? 1 : 0; h3 = Mod1M(r3) < th6 ? 1 : 0;
            b0 |= -h0 & bt6; g0 += h0; b1 |= -h1 & bt6; g1 += h1; b2 |= -h2 & bt6; g2 += h2; b3 |= -h3 & bt6; g3 += h3;

            // Draw 7: overwrites w; state order (x, y, z, w)
            r0 = Rotate31(ref w0, z0); r1 = Rotate31(ref w1, z1); r2 = Rotate31(ref w2, z2); r3 = Rotate31(ref w3, z3);
            h0 = Mod1M(r0) < th7 ? 1 : 0; h1 = Mod1M(r1) < th7 ? 1 : 0; h2 = Mod1M(r2) < th7 ? 1 : 0; h3 = Mod1M(r3) < th7 ? 1 : 0;
            b0 |= -h0 & bt7; g0 += h0; b1 |= -h1 & bt7; g1 += h1; b2 |= -h2 & bt7; g2 += h2; b3 |= -h3 & bt7; g3 += h3;

            // Draw 8: overwrites x; final state order is (y, z, w, x)
            r0 = Rotate31(ref x0, w0); r1 = Rotate31(ref x1, w1); r2 = Rotate31(ref x2, w2); r3 = Rotate31(ref x3, w3);
            h0 = Mod1M(r0) < th8 ? 1 : 0; h1 = Mod1M(r1) < th8 ? 1 : 0; h2 = Mod1M(r2) < th8 ? 1 : 0; h3 = Mod1M(r3) < th8 ? 1 : 0;
            b0 |= -h0 & bt8; g0 += h0; b1 |= -h1 & bt8; g1 += h1; b2 |= -h2 & bt8; g2 += h2; b3 |= -h3 & bt8; g3 += h3;

            if (g0 < minAccepted) b0 = FinishRerolls(y0, z0, w0, x0);
            if ((b0 & mask0) == req0 && MatchTail(next0, masks, required, 1, out uint end0))
                if (++matches <= 16) found.Add(new(s0, end0));

            if (g1 < minAccepted) b1 = FinishRerolls(y1, z1, w1, x1);
            if ((b1 & mask0) == req0 && MatchTail(next1, masks, required, 1, out uint end1))
                if (++matches <= 16) found.Add(new(s1, end1));

            if (g2 < minAccepted) b2 = FinishRerolls(y2, z2, w2, x2);
            if ((b2 & mask0) == req0 && MatchTail(next2, masks, required, 1, out uint end2))
                if (++matches <= 16) found.Add(new(s2, end2));

            if (g3 < minAccepted) b3 = FinishRerolls(y3, z3, w3, x3);
            if ((b3 & mask0) == req0 && MatchTail(next3, masks, required, 1, out uint end3))
                if (++matches <= 16) found.Add(new(s3, end3));
        }
        return i;
    }

    private long SearchRangeScalar4(
        long start,
        long stop,
        int[] masks,
        int[] required,
        ref long matches,
        List<Engine.Hit> found,
        CancellationToken token)
    {
        int count = DrawCount;
        int mask0 = masks[0];
        int req0 = required[0];
        int baseGrown = BaseGrown;
        int minAccepted = MinAccepted;
        UInt9 thresholds = Thresholds;
        Int9 bits = Bits;
        Int9 grownDelta = GrownDelta;

        int midCheck = count >= 7 ? 4 : -1;
        int seenMask = 0;
        if (midCheck >= 0)
        {
            for (int d = 0; d <= midCheck; d++) seenMask |= bits[d];
            seenMask &= mask0;
        }
        int seenReq = req0 & seenMask;

        long limit = stop - 3;
        long i = start;
        for (; i < limit; i += 4)
        {
            if (((i - start) & 8188) == 0) token.ThrowIfCancellationRequested();

            uint s0 = (uint)i, s1 = (uint)(i + 1), s2 = (uint)(i + 2), s3 = (uint)(i + 3);
            uint x0 = Mult * (s0 ^ (s0 >> 30)), x1 = Mult * (s1 ^ (s1 >> 30)), x2 = Mult * (s2 ^ (s2 >> 30)), x3 = Mult * (s3 ^ (s3 >> 30));
            uint y0 = Mult * (x0 ^ (x0 >> 30)) + 1u, y1 = Mult * (x1 ^ (x1 >> 30)) + 1u, y2 = Mult * (x2 ^ (x2 >> 30)) + 1u, y3 = Mult * (x3 ^ (x3 >> 30)) + 1u;
            uint z0 = Mult * (y0 ^ (y0 >> 30)) + 2u, z1 = Mult * (y1 ^ (y1 >> 30)) + 2u, z2 = Mult * (y2 ^ (y2 >> 30)) + 2u, z3 = Mult * (y3 ^ (y3 >> 30)) + 2u;
            uint w0 = Mult * (z0 ^ (z0 >> 30)) + 3u, w1 = Mult * (z1 ^ (z1 >> 30)) + 3u, w2 = Mult * (z2 ^ (z2 >> 30)) + 3u, w3 = Mult * (z3 ^ (z3 >> 30)) + 3u;

            int b0 = 0, b1 = 0, b2 = 0, b3 = 0;
            int g0 = baseGrown, g1 = baseGrown, g2 = baseGrown, g3 = baseGrown;
            uint next0 = 0, next1 = 0, next2 = 0, next3 = 0;
            bool allDead = false;

            for (int d = 0; d < count; d++)
            {
                uint thresh = thresholds[d];
                int bit = bits[d];
                int gd = grownDelta[d];

                uint r0 = Step31(ref x0, ref y0, ref z0, ref w0);
                uint r1 = Step31(ref x1, ref y1, ref z1, ref w1);
                uint r2 = Step31(ref x2, ref y2, ref z2, ref w2);
                uint r3 = Step31(ref x3, ref y3, ref z3, ref w3);

                if (d == 0) { next0 = r0; next1 = r1; next2 = r2; next3 = r3; }

                int h0 = Mod1M(r0) < thresh ? 1 : 0;
                int h1 = Mod1M(r1) < thresh ? 1 : 0;
                int h2 = Mod1M(r2) < thresh ? 1 : 0;
                int h3 = Mod1M(r3) < thresh ? 1 : 0;

                b0 |= -h0 & bit; g0 += h0 & gd;
                b1 |= -h1 & bit; g1 += h1 & gd;
                b2 |= -h2 & bit; g2 += h2 & gd;
                b3 |= -h3 & bit; g3 += h3 & gd;

                if (d == midCheck &&
                    g0 >= minAccepted && (b0 & seenMask) != seenReq &&
                    g1 >= minAccepted && (b1 & seenMask) != seenReq &&
                    g2 >= minAccepted && (b2 & seenMask) != seenReq &&
                    g3 >= minAccepted && (b3 & seenMask) != seenReq)
                {
                    allDead = true;
                    break;
                }
            }

            if (allDead) continue;

            if (g0 < minAccepted) b0 = FinishRerolls(x0, y0, z0, w0);
            if ((b0 & mask0) == req0 && MatchTail(next0, masks, required, 1, out uint end0))
                if (++matches <= 16) found.Add(new(s0, end0));

            if (g1 < minAccepted) b1 = FinishRerolls(x1, y1, z1, w1);
            if ((b1 & mask0) == req0 && MatchTail(next1, masks, required, 1, out uint end1))
                if (++matches <= 16) found.Add(new(s1, end1));

            if (g2 < minAccepted) b2 = FinishRerolls(x2, y2, z2, w2);
            if ((b2 & mask0) == req0 && MatchTail(next2, masks, required, 1, out uint end2))
                if (++matches <= 16) found.Add(new(s2, end2));

            if (g3 < minAccepted) b3 = FinishRerolls(x3, y3, z3, w3);
            if ((b3 & mask0) == req0 && MatchTail(next3, masks, required, 1, out uint end3))
                if (++matches <= 16) found.Add(new(s3, end3));
        }
        return i;
    }

    private long SearchRangeAvx2(
        long start,
        long stop,
        int[] masks,
        int[] required,
        ref long matches,
        List<Engine.Hit> found,
        CancellationToken token)
    {
        int count = DrawCount;
        var vMult = Vector256.Create(Mult);
        var vRecip = Vector256.Create(Recip1MU32);
        var vOneM = Vector256.Create(OneMillion);
        var vOddMask = Vector256.Create(0xFFFF_FFFF_0000_0000UL);
        var v31 = Vector256.Create(0x7FFFFFFFu);
        var v1 = Vector256.Create(1u);
        var v2 = Vector256.Create(2u);
        var v3 = Vector256.Create(3u);
        var vOffsets = Vector256.Create(0u, 1u, 2u, 3u, 4u, 5u, 6u, 7u);

        var vMask0 = Vector256.Create((uint)masks[0]);
        var vReq0 = Vector256.Create((uint)required[0]);
        var vBaseGrown = Vector256.Create(BaseGrown);
        var vMinAccepted = Vector256.Create(MinAccepted);

        UInt9 thresholds = Thresholds;
        Int9 bits = Bits;
        Int9 grownDelta = GrownDelta;

        int midCheck = count >= 7 ? 4 : -1;
        uint seenMaskScalar = 0;
        if (midCheck >= 0)
        {
            for (int d = 0; d <= midCheck; d++) seenMaskScalar |= (uint)bits[d];
            seenMaskScalar &= (uint)masks[0];
        }
        var vSeenMask = Vector256.Create(seenMaskScalar);
        var vSeenReq = Vector256.Create((uint)required[0] & seenMaskScalar);

        long limit = stop - 7;
        long i = start;
        for (; i < limit; i += 8)
        {
            if (((i - start) & 8184) == 0) token.ThrowIfCancellationRequested();

            var s = Avx2.Add(Vector256.Create((uint)i), vOffsets);
            var x = Avx2.MultiplyLow(vMult, Avx2.Xor(s, Avx2.ShiftRightLogical(s, 30)));
            var y = Avx2.Add(Avx2.MultiplyLow(vMult, Avx2.Xor(x, Avx2.ShiftRightLogical(x, 30))), v1);
            var z = Avx2.Add(Avx2.MultiplyLow(vMult, Avx2.Xor(y, Avx2.ShiftRightLogical(y, 30))), v2);
            var w = Avx2.Add(Avx2.MultiplyLow(vMult, Avx2.Xor(z, Avx2.ShiftRightLogical(z, 30))), v3);

            var bonus = Vector256<uint>.Zero;
            var grown = vBaseGrown;
            var nextSeeds = Vector256<uint>.Zero;
            bool dead = false;

            for (int d = 0; d < count; d++)
            {
                var t = Avx2.Xor(x, Avx2.ShiftLeftLogical(x, 11));
                var next = Avx2.Xor(Avx2.Xor(w, Avx2.ShiftRightLogical(w, 19)), Avx2.Xor(t, Avx2.ShiftRightLogical(t, 8)));
                x = y; y = z; z = w; w = next;
                var r = Avx2.And(next, v31);
                if (d == 0) nextSeeds = r;

                var evenQ = Avx2.ShiftRightLogical(Avx2.Multiply(r, vRecip), 50);
                var oddR = Avx2.ShiftRightLogical(r.AsUInt64(), 32).AsUInt32();
                var oddQ = Avx2.And(Avx2.ShiftRightLogical(Avx2.Multiply(oddR, vRecip), 18), vOddMask);
                var q = Avx2.Or(evenQ, oddQ).AsUInt32();
                var rem = Avx2.Subtract(r, Avx2.MultiplyLow(q, vOneM));

                var hit = Avx2.CompareGreaterThan(Vector256.Create((int)thresholds[d]), rem.AsInt32());
                bonus = Avx2.Or(bonus, Avx2.And(hit.AsUInt32(), Vector256.Create((uint)bits[d])));
                if (grownDelta[d] != 0) grown = Avx2.Subtract(grown, hit);

                if (d == midCheck)
                {
                    var eqMid = Avx2.CompareEqual(Avx2.And(bonus, vSeenMask), vSeenReq).AsInt32();
                    var underMid = Avx2.CompareGreaterThan(vMinAccepted, grown);
                    if (Avx2.MoveMask(Avx2.Or(eqMid, underMid).AsByte()) == 0)
                    {
                        dead = true;
                        break;
                    }
                }
            }

            if (dead) continue;

            var eq = Avx2.CompareEqual(Avx2.And(bonus, vMask0), vReq0).AsInt32();
            var under = Avx2.CompareGreaterThan(vMinAccepted, grown);
            int aliveMask = Avx2.MoveMask(Avx2.Or(eq, under).AsByte());
            if (aliveMask == 0) continue;

            int matchedDirect = Avx2.MoveMask(Avx2.AndNot(under, eq).AsByte());
            int needReroll = Avx2.MoveMask(under.AsByte());

            for (int lane = 0; lane < 8; lane++)
            {
                int laneBit = 1 << (lane * 4);
                if ((matchedDirect & laneBit) != 0)
                {
                    uint seed = (uint)i + (uint)lane;
                    uint ns = nextSeeds.GetElement(lane);
                    if (MatchTail(ns, masks, required, 1, out uint endState))
                        if (++matches <= 16) found.Add(new(seed, endState));
                }
                else if ((needReroll & laneBit) != 0)
                {
                    uint seed = (uint)i + (uint)lane;
                    int rerolled = FinishRerolls(
                        x.GetElement(lane),
                        y.GetElement(lane),
                        z.GetElement(lane),
                        w.GetElement(lane));
                    if ((rerolled & masks[0]) == required[0])
                    {
                        uint ns = nextSeeds.GetElement(lane);
                        if (MatchTail(ns, masks, required, 1, out uint endState))
                            if (++matches <= 16) found.Add(new(seed, endState));
                    }
                }
            }
        }
        return i;
    }

    private long SearchRangeAdvSimd(
        long start,
        long stop,
        int[] masks,
        int[] required,
        ref long matches,
        List<Engine.Hit> found,
        CancellationToken token)
    {
        int count = DrawCount;
        var vMult = Vector128.Create(Mult);
        var vRecip64 = Vector64.Create(Recip1MU32);
        var vRecip128 = Vector128.Create(Recip1MU32);
        var vOneM = Vector128.Create(OneMillion);
        var v31 = Vector128.Create(0x7FFFFFFFu);
        var v1 = Vector128.Create(1u);
        var v2 = Vector128.Create(2u);
        var v3 = Vector128.Create(3u);
        var vOffsets = Vector128.Create(0u, 1u, 2u, 3u);

        var vMask0 = Vector128.Create((uint)masks[0]);
        var vReq0 = Vector128.Create((uint)required[0]);
        var vBaseGrown = Vector128.Create((uint)BaseGrown);
        var vMinAccepted = Vector128.Create((uint)MinAccepted);

        UInt9 thresholds = Thresholds;
        Int9 bits = Bits;
        Int9 grownDelta = GrownDelta;

        int midCheck = count >= 7 ? 4 : -1;
        uint seenMaskScalar = 0;
        if (midCheck >= 0)
        {
            for (int d = 0; d <= midCheck; d++) seenMaskScalar |= (uint)bits[d];
            seenMaskScalar &= (uint)masks[0];
        }
        var vSeenMask = Vector128.Create(seenMaskScalar);
        var vSeenReq = Vector128.Create((uint)required[0] & seenMaskScalar);

        long limit = stop - 3;
        long i = start;
        for (; i < limit; i += 4)
        {
            if (((i - start) & 8188) == 0) token.ThrowIfCancellationRequested();

            var s = AdvSimd.Add(Vector128.Create((uint)i), vOffsets);
            var x = AdvSimd.Multiply(vMult, AdvSimd.Xor(s, AdvSimd.ShiftRightLogical(s, 30)));
            var y = AdvSimd.Add(AdvSimd.Multiply(vMult, AdvSimd.Xor(x, AdvSimd.ShiftRightLogical(x, 30))), v1);
            var z = AdvSimd.Add(AdvSimd.Multiply(vMult, AdvSimd.Xor(y, AdvSimd.ShiftRightLogical(y, 30))), v2);
            var w = AdvSimd.Add(AdvSimd.Multiply(vMult, AdvSimd.Xor(z, AdvSimd.ShiftRightLogical(z, 30))), v3);

            var bonus = Vector128<uint>.Zero;
            var grown = vBaseGrown;
            var nextSeeds = Vector128<uint>.Zero;
            bool dead = false;

            for (int d = 0; d < count; d++)
            {
                var t = AdvSimd.Xor(x, AdvSimd.ShiftLeftLogical(x, 11));
                var next = AdvSimd.Xor(
                    AdvSimd.Xor(w, AdvSimd.ShiftRightLogical(w, 19)),
                    AdvSimd.Xor(t, AdvSimd.ShiftRightLogical(t, 8)));
                x = y; y = z; z = w; w = next;
                var r = AdvSimd.And(next, v31);
                if (d == 0) nextSeeds = r;

                var lo = AdvSimd.ShiftRightLogical(AdvSimd.MultiplyWideningLower(r.GetLower(), vRecip64), 50);
                var hi = AdvSimd.ShiftRightLogical(AdvSimd.MultiplyWideningUpper(r, vRecip128), 50);
                var q = AdvSimd.Arm64.UnzipEven(lo.AsUInt32(), hi.AsUInt32());
                var rem = AdvSimd.Subtract(r, AdvSimd.Multiply(q, vOneM));

                var hit = AdvSimd.CompareLessThan(rem, Vector128.Create(thresholds[d]));
                bonus = AdvSimd.Or(bonus, AdvSimd.And(hit, Vector128.Create((uint)bits[d])));
                if (grownDelta[d] != 0) grown = AdvSimd.Subtract(grown, hit);

                if (d == midCheck)
                {
                    var eqMid = AdvSimd.CompareEqual(AdvSimd.And(bonus, vSeenMask), vSeenReq);
                    var underMid = AdvSimd.CompareLessThan(grown, vMinAccepted);
                    if (AdvSimd.Arm64.MaxAcross(AdvSimd.Or(eqMid, underMid)).ToScalar() == 0)
                    {
                        dead = true;
                        break;
                    }
                }
            }

            if (dead) continue;

            var eq = AdvSimd.CompareEqual(AdvSimd.And(bonus, vMask0), vReq0);
            var under = AdvSimd.CompareLessThan(grown, vMinAccepted);
            if (AdvSimd.Arm64.MaxAcross(AdvSimd.Or(eq, under)).ToScalar() == 0)
                continue;

            for (int lane = 0; lane < 4; lane++)
            {
                bool isUnder = under.GetElement(lane) != 0;
                if (!isUnder)
                {
                    if (eq.GetElement(lane) != 0)
                    {
                        uint seed = (uint)i + (uint)lane;
                        uint ns = nextSeeds.GetElement(lane);
                        if (MatchTail(ns, masks, required, 1, out uint endState))
                            if (++matches <= 16) found.Add(new(seed, endState));
                    }
                }
                else
                {
                    uint seed = (uint)i + (uint)lane;
                    int rerolled = FinishRerolls(
                        x.GetElement(lane),
                        y.GetElement(lane),
                        z.GetElement(lane),
                        w.GetElement(lane));
                    if ((rerolled & masks[0]) == required[0])
                    {
                        uint ns = nextSeeds.GetElement(lane);
                        if (MatchTail(ns, masks, required, 1, out uint endState))
                            if (++matches <= 16) found.Add(new(seed, endState));
                    }
                }
            }
        }
        return i;
    }

    public void DiagnoseRange(
        long start,
        long stop,
        int[] mask,
        int[] required,
        short[] internalRates,
        int[][] obsRows,
        int[] counts,
        CancellationToken token)
    {
        int n = mask.Length;
        bool canSwap0 = obsRows[0][3] != obsRows[0][4];
        int base3 = internalRates[3] / 100;
        int base4 = internalRates[4] / 100;
        int obs0_3 = obsRows[0][3];
        int obs0_4 = obsRows[0][4];

        bool MatchesExact(uint state, int first)
        {
            for (int r = first; r < n; r++)
            {
                int m = mask[r];
                if (m == 0)
                {
                    state = NextSeedOnly(state);
                    continue;
                }
                if ((RollBonusMask(state, out state) & m) != required[r])
                    return false;
            }
            return true;
        }

        void InspectFromRow1(uint state)
        {
            for (int r = 1; r < n; r++)
            {
                int bonus = RollBonusMask(state, out uint nextState);
                int diff = (bonus & mask[r]) ^ required[r];
                if (diff == 0)
                {
                    state = nextState;
                    continue;
                }
                int key = -1;
                if ((diff & (diff - 1)) == 0)
                    key = BitOperations.TrailingZeroCount(diff);
                else if (diff == 24 && obsRows[r][3] != obsRows[r][4] &&
                         base3 + ((bonus >> 3) & 1) == obsRows[r][3] &&
                         base4 + ((bonus >> 4) & 1) == obsRows[r][4])
                    key = 9;
                if (key >= 0 && MatchesExact(nextState, r + 1))
                    counts[11 * r + key]++;
                if (MatchesExact(nextState, r))
                    counts[11 * r + 10]++;
                break;
            }
        }

        [MethodImpl(MethodImplOptions.AggressiveInlining)]
        void HandleRow0(int bonus0, uint next0)
        {
            int diff = (bonus0 & mask[0]) ^ required[0];
            if (diff == 0)
            {
                InspectFromRow1(next0);
                return;
            }
            int key = -1;
            if ((diff & (diff - 1)) == 0)
                key = BitOperations.TrailingZeroCount(diff);
            else if (diff == 24 && canSwap0 &&
                     base3 + ((bonus0 >> 3) & 1) == obs0_3 &&
                     base4 + ((bonus0 >> 4) & 1) == obs0_4)
                key = 9;
            if (key >= 0 && MatchesExact(next0, 1))
                counts[key]++;
        }

        int count = DrawCount;
        int baseGrown = BaseGrown;
        int minAccepted = MinAccepted;
        UInt9 thresholds = Thresholds;
        Int9 bits = Bits;
        Int9 grownDelta = GrownDelta;
        long i = start;
        if (count > 0)
        {
            long limit = stop - 3;
            for (; i < limit; i += 4)
            {
                if (((i - start) & 4092) == 0) token.ThrowIfCancellationRequested();

                uint s0 = (uint)i, s1 = (uint)(i + 1), s2 = (uint)(i + 2), s3 = (uint)(i + 3);
                uint x0 = Mult * (s0 ^ (s0 >> 30)), x1 = Mult * (s1 ^ (s1 >> 30)), x2 = Mult * (s2 ^ (s2 >> 30)), x3 = Mult * (s3 ^ (s3 >> 30));
                uint y0 = Mult * (x0 ^ (x0 >> 30)) + 1u, y1 = Mult * (x1 ^ (x1 >> 30)) + 1u, y2 = Mult * (x2 ^ (x2 >> 30)) + 1u, y3 = Mult * (x3 ^ (x3 >> 30)) + 1u;
                uint z0 = Mult * (y0 ^ (y0 >> 30)) + 2u, z1 = Mult * (y1 ^ (y1 >> 30)) + 2u, z2 = Mult * (y2 ^ (y2 >> 30)) + 2u, z3 = Mult * (y3 ^ (y3 >> 30)) + 2u;
                uint w0 = Mult * (z0 ^ (z0 >> 30)) + 3u, w1 = Mult * (z1 ^ (z1 >> 30)) + 3u, w2 = Mult * (z2 ^ (z2 >> 30)) + 3u, w3 = Mult * (z3 ^ (z3 >> 30)) + 3u;

                int b0 = 0, b1 = 0, b2 = 0, b3 = 0;
                int g0 = baseGrown, g1 = baseGrown, g2 = baseGrown, g3 = baseGrown;
                uint next0 = 0, next1 = 0, next2 = 0, next3 = 0;

                for (int d = 0; d < count; d++)
                {
                    uint thresh = thresholds[d];
                    int bit = bits[d];
                    int gd = grownDelta[d];
                    uint r0 = Step31(ref x0, ref y0, ref z0, ref w0);
                    uint r1 = Step31(ref x1, ref y1, ref z1, ref w1);
                    uint r2 = Step31(ref x2, ref y2, ref z2, ref w2);
                    uint r3 = Step31(ref x3, ref y3, ref z3, ref w3);
                    if (d == 0) { next0 = r0; next1 = r1; next2 = r2; next3 = r3; }

                    int h0 = Mod1M(r0) < thresh ? 1 : 0;
                    int h1 = Mod1M(r1) < thresh ? 1 : 0;
                    int h2 = Mod1M(r2) < thresh ? 1 : 0;
                    int h3 = Mod1M(r3) < thresh ? 1 : 0;
                    b0 |= -h0 & bit; g0 += h0 & gd;
                    b1 |= -h1 & bit; g1 += h1 & gd;
                    b2 |= -h2 & bit; g2 += h2 & gd;
                    b3 |= -h3 & bit; g3 += h3 & gd;
                }

                if (g0 < minAccepted) b0 = FinishRerolls(x0, y0, z0, w0);
                HandleRow0(b0, next0);

                if (g1 < minAccepted) b1 = FinishRerolls(x1, y1, z1, w1);
                HandleRow0(b1, next1);

                if (g2 < minAccepted) b2 = FinishRerolls(x2, y2, z2, w2);
                HandleRow0(b2, next2);

                if (g3 < minAccepted) b3 = FinishRerolls(x3, y3, z3, w3);
                HandleRow0(b3, next3);
            }
        }

        for (; i < stop; i++)
        {
            if ((i & 4095) == 0) token.ThrowIfCancellationRequested();
            int b = RollBonusMask((uint)i, out uint next);
            HandleRow0(b, next);
        }
    }
}
