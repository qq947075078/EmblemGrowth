using FEFWRNGSolver.Domain;

namespace EmblemGrowth;

// Public arrays follow the Chinese game screen. Only this boundary uses internal stat IDs.
public static class Engine
{
    public const long Space = 1L << 31;
    static readonly int[] Screen = [0,1,2,4,3,6,7,5,8];
    public static T[] ToScreen<T>(IReadOnlyList<T> values) => Screen.Select(i => values[i]).ToArray();
    internal static T[] Internal<T>(T[] values)
    {
        if (values.Length != 9) throw new ArgumentException("需要九项属性");
        var result = new T[9];
        for(int i=0; i<9; i++) result[Screen[i]]=values[i];
        return result;
    }
    internal static short[] Validate(int[] rates)
    {
        if(rates.Any(r=>r is <0 or >200)) throw new ArgumentException("成长率范围为 0–200%");
        return Internal(rates).Select(x=>(short)x).ToArray();
    }

    public record Hit(uint Start, uint Current);
    public record Result(long Total, Hit[] Samples, long Scanned, bool Complete);
    public record ActionStep(bool Exam, uint Seed, uint Next, int[] Gains, int Pass, bool Alternate=false, int ChoiceIndex=0);
    public record Route(ActionStep[] Steps, int Score, int[] Total);

    // Zero-allocation 9-stat value tuple in screen order for DP keys and uncapped fast rolling.
    internal readonly record struct Stat9(int S0, int S1, int S2, int S3, int S4, int S5, int S6, int S7, int S8)
    {
        public static Stat9 FromArray(int[] a) => new(a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7], a[8]);
        public int[] ToArray() => [S0, S1, S2, S3, S4, S5, S6, S7, S8];
        public void CopyTo(int[] dst)
        {
            dst[0]=S0;dst[1]=S1;dst[2]=S2;dst[3]=S3;dst[4]=S4;dst[5]=S5;dst[6]=S6;dst[7]=S7;dst[8]=S8;
        }
        public bool AnyAtCap(int[] caps) =>
            S0>=caps[0]||S1>=caps[1]||S2>=caps[2]||S3>=caps[3]||S4>=caps[4]||S5>=caps[5]||S6>=caps[6]||S7>=caps[7]||S8>=caps[8];
        public int CapMask(int[] caps) =>
            (S0>=caps[0]?1:0)|(S1>=caps[1]?2:0)|(S2>=caps[2]?4:0)|(S3>=caps[3]?8:0)|
            (S4>=caps[4]?16:0)|(S5>=caps[5]?32:0)|(S6>=caps[6]?64:0)|(S7>=caps[7]?128:0)|(S8>=caps[8]?256:0);
        public Stat9 Add(Stat9 g) => new(S0+g.S0,S1+g.S1,S2+g.S2,S3+g.S3,S4+g.S4,S5+g.S5,S6+g.S6,S7+g.S7,S8+g.S8);
        public Stat9 AddClamped(Stat9 g, int[] caps) => new(
            Math.Min(caps[0],S0+g.S0),Math.Min(caps[1],S1+g.S1),Math.Min(caps[2],S2+g.S2),
            Math.Min(caps[3],S3+g.S3),Math.Min(caps[4],S4+g.S4),Math.Min(caps[5],S5+g.S5),
            Math.Min(caps[6],S6+g.S6),Math.Min(caps[7],S7+g.S7),Math.Min(caps[8],S8+g.S8));
        public Stat9 Sub(Stat9 o) => new(S0-o.S0,S1-o.S1,S2-o.S2,S3-o.S3,S4-o.S4,S5-o.S5,S6-o.S6,S7-o.S7,S8-o.S8);
        public int Dot(int[] w) =>
            S0*w[0]+S1*w[1]+S2*w[2]+S3*w[3]+S4*w[4]+S5*w[5]+S6*w[6]+S7*w[7]+S8*w[8];
    }

    internal sealed class FastChoiceRoll
    {
        readonly FastRollTable table;
        readonly short[] internalRates;
        readonly byte floor;
        readonly int b0,b1,b2,b3,b4,b5,b6,b7,b8;
        public FastChoiceRoll(int[] screenRates, byte floor)
        {
            internalRates = Validate(screenRates);
            this.floor = floor;
            table = new FastRollTable(internalRates, floor);
            b0=screenRates[0]/100;b1=screenRates[1]/100;b2=screenRates[2]/100;
            b3=screenRates[3]/100;b4=screenRates[4]/100;b5=screenRates[5]/100;
            b6=screenRates[6]/100;b7=screenRates[7]/100;b8=screenRates[8]/100;
        }
        // Screen = [0,1,2,4,3,6,7,5,8] maps screen index -> internal bit index.
        public Stat9 RollUncapped(uint seed, out uint nextSeed)
        {
            int mask = table.RollBonusMask(seed, out nextSeed);
            return new(
                b0 + ((mask >> 0) & 1),
                b1 + ((mask >> 1) & 1),
                b2 + ((mask >> 2) & 1),
                b3 + ((mask >> 4) & 1),
                b4 + ((mask >> 3) & 1),
                b5 + ((mask >> 6) & 1),
                b6 + ((mask >> 7) & 1),
                b7 + ((mask >> 5) & 1),
                b8 + ((mask >> 8) & 1));
        }
        // Zero-allocation capped roll using stack-only GrowthRoll when one or more stats are at cap.
        public Stat9 RollWithCapMask(uint seed, int capMask, out uint nextSeed)
        {
            if (capMask == 0) return RollUncapped(seed, out nextSeed);
            Span<short> eligible = stackalloc short[9];
            eligible[0] = (capMask & 1) == 0 ? internalRates[0] : (short)0;
            eligible[1] = (capMask & 2) == 0 ? internalRates[1] : (short)0;
            eligible[2] = (capMask & 4) == 0 ? internalRates[2] : (short)0;
            eligible[4] = (capMask & 8) == 0 ? internalRates[4] : (short)0;
            eligible[3] = (capMask & 16) == 0 ? internalRates[3] : (short)0;
            eligible[6] = (capMask & 32) == 0 ? internalRates[6] : (short)0;
            eligible[7] = (capMask & 64) == 0 ? internalRates[7] : (short)0;
            eligible[5] = (capMask & 128) == 0 ? internalRates[5] : (short)0;
            eligible[8] = (capMask & 256) == 0 ? internalRates[8] : (short)0;
            int mask = new GrowthRoll(eligible, floor).RollBonusMask(seed, out nextSeed);
            return new(
                ((capMask & 1) == 0 ? b0 : 0) + ((mask >> 0) & 1),
                ((capMask & 2) == 0 ? b1 : 0) + ((mask >> 1) & 1),
                ((capMask & 4) == 0 ? b2 : 0) + ((mask >> 2) & 1),
                ((capMask & 8) == 0 ? b3 : 0) + ((mask >> 4) & 1),
                ((capMask & 16) == 0 ? b4 : 0) + ((mask >> 3) & 1),
                ((capMask & 32) == 0 ? b5 : 0) + ((mask >> 6) & 1),
                ((capMask & 64) == 0 ? b6 : 0) + ((mask >> 7) & 1),
                ((capMask & 128) == 0 ? b7 : 0) + ((mask >> 5) & 1),
                ((capMask & 256) == 0 ? b8 : 0) + ((mask >> 8) & 1));
        }
    }

    // Supports missing observations (-1). Exact state evolution assumes equal rates,
    // no intervening exam and no capped stats throughout the observation window.
    public static Result Search(int[] rates, int[][] history, byte floor, long end, int threads,
                                Action<long>? progress=null, CancellationToken token=default, long begin=0)
    {
        if(begin<0 || end<=begin || end>Space || floor is not (0 or 2) || history.Length is <1 or >98)
            throw new ArgumentException("请检查搜索范围、保底及记录数");
        var internalRates=Validate(rates);
        var fast=new FastRollTable(internalRates,floor);
        var required=new int[history.Length];
        var masks=new int[history.Length];
        for(int j=0;j<history.Length;j++)
        {
            var actual=Internal(history[j]);
            for(int k=0;k<9;k++)
            {
                if(actual[k]==-1) continue;
                int bit=actual[k]-internalRates[k]/100;
                if(bit<0 || bit>1 || (bit==1 && internalRates[k]%100==0))
                    throw new ArgumentException($"第 {j+1} 条记录与成长率矛盾，请核对 +2、封顶或职业");
                required[j]|=bit<<k;
                masks[j]|=1<<k;
            }
        }
        if(masks.All(m=>m==0)) throw new ArgumentException("请填写已知涨点");
        long scanned=0,total=0;
        var samples=new List<Hit>();
        const int size=262144;
        int degree=threads<=0?Environment.ProcessorCount:Math.Clamp(threads,1,32);
        var options=new ParallelOptions{MaxDegreeOfParallelism=degree,CancellationToken=token};
        Parallel.For(0L,(end-begin+size-1)/size,options,chunk=>{
            long start=begin+size*chunk,stop=Math.Min(start+size,end);
            long matches=0;
            var found=new List<Hit>();
            fast.SearchRange(start,stop,masks,required,ref matches,found,token);
            lock(samples)
            {
                total+=matches;
                if(found.Count>0)
                {
                    samples.AddRange(found);
                    samples.Sort((a,b)=>a.Start.CompareTo(b.Start));
                    if(samples.Count>16)samples.RemoveRange(16,samples.Count-16);
                }
                scanned+=stop-start;
                progress?.Invoke(scanned);
            }
        });
        return new(total,samples.ToArray(),scanned,begin==0 && end==Space);
    }

    public static ActionStep Level(uint seed,int[] rates,byte floor,int[]? current=null,int[]? caps=null)
    {
        if(seed>=Space || floor is not(0 or 2))throw new ArgumentException("种子或保底超出范围");
        var step=RandomLevelUp.Calculate(seed,Validate(rates),Internal(current??new int[9]),
            Internal(caps??Enumerable.Repeat(int.MaxValue,9).ToArray()),floor);
        return new(false,seed,step.NextGrowthSeed,ToScreen(step.StatGains),CertificationExam.GetMinimumPassRate(seed));
    }

    // Both actions advance the seed once. With fixed presets and no stat caps,
    // only remaining resources and current job affect the future at (level, exam).
    public static Route Plan(uint seed,int[] rates,byte floor,int levels,int tickets,int[] weights,
        int[]? alternate=null,int swaps=0,CancellationToken token=default)
    {
        if(levels is <1 or >98 || tickets is <0 or >40 || weights.Length!=9 ||
           weights.Any(x=>x is <0 or >100) || swaps is <0 or >20)
            throw new ArgumentException("请检查等级、考试次数、换职次数和权重");
        swaps=alternate==null?0:Math.Min(levels,swaps);
        int jobs=swaps==0?1:2;
        var events=new ActionStep[levels+tickets,jobs];
        var gains=new int[levels+tickets,jobs];
        for(int i=0;i<levels+tickets;i++)
        {
            token.ThrowIfCancellationRequested();
            for(int j=0;j<jobs;j++)
            {
                var step=Level(seed,j==0?rates:alternate!,floor) with {Alternate=j==1};
                events[i,j]=step;
                for(int k=0;k<9;k++)gains[i,j]+=step.Gains[k]*weights[k];
            }
            seed=events[i,0].Next;
        }

        var dp=new Choice[levels+1,tickets+1,swaps+1,jobs];
        for(int l=levels-1;l>=0;l--)
        for(int t=tickets;t>=0;t--)
        for(int left=0;left<=swaps;left++)
        for(int j=0;j<jobs;j++)
        {
            var next=dp[l+1,t,left,j];
            var best=new Choice(next.Score+gains[l+t,j],next.Exams,next.Changes,Move.Level);
            if(left>0)
            {
                next=dp[l+1,t,left-1,1-j];
                best=best.Better(new(next.Score+gains[l+t,1-j],next.Exams,next.Changes+1,Move.Switch));
            }
            if(t<tickets)
            {
                next=dp[l,t+1,left,j];
                best=best.Better(new(next.Score,next.Exams+1,next.Changes,Move.Exam));
            }
            dp[l,t,left,j]=best;
        }
        int[] sum=new int[9];
        List<ActionStep> steps=[];
        for(int l=0,t=0,left=swaps,j=0;l<levels;)
        {
            var action=dp[l,t,left,j].Action;
            if(action==Move.Exam)
            {
                steps.Add(events[l+t,j] with {Exam=true,Gains=new int[9]});
                t++;
                continue;
            }
            if(action==Move.Switch){j=1-j;left--;}
            var step=events[l+t,j];
            steps.Add(step);
            for(int k=0;k<9;k++)sum[k]+=step.Gains[k];
            l++;
        }
        return new(steps.ToArray(),dp[0,0,swaps,0].Score,sum);
    }

    // Multi-class joint DP: optimizes exam skips AND switching across M candidate loadouts in O(L * T * S * M)
    // using top-2 best-choice tracking per (l+1, t, left-1) slice.
    public static Route PlanMulti(uint seed,int[][] candidates,byte floor,int levels,int tickets,int[] weights,int swaps,int[][][]? bands=null,CancellationToken token=default)
    {
        if(candidates==null || candidates.Length==0) throw new ArgumentException("至少需要一组当前配置");
        if(bands==null&&(candidates.Length==1 || swaps<=0))
            return Plan(seed,candidates[0],floor,levels,tickets,weights,null,0,token);
        if(levels is <1 or >98 || tickets is <0 or >40 || weights.Length!=9 ||
           weights.Any(x=>x is <0 or >100) || swaps is <0 or >20)
            throw new ArgumentException("请检查等级、考试次数、换职次数和权重");
        int jobs=swaps==0?1:candidates.Length;
        if(jobs==1)swaps=0;
        swaps=Math.Min(levels,swaps);
        int horizon=levels+tickets;
        // A seed offset may correspond to different levels if exams were taken.
        // Cache each (rate band, seed offset, job) once, independent of swap count.
        var tables=new Dictionary<int[][],(ActionStep[,] Events,int[,] Scores)>();
        var rows=new (ActionStep[,] Events,int[,] Scores)[levels];
        for(int l=0;l<levels;l++)
        {
            var rates=bands?[l]??candidates;
            if(!tables.TryGetValue(rates,out var table)){
                table=(new ActionStep[horizon,jobs],new int[horizon,jobs]);
                tables.Add(rates,table);
                uint curSeed=seed;
                for(int i=0;i<horizon;i++){
                    for(int j=0;j<jobs;j++){
                        var step=Level(curSeed,rates[j],floor) with {Alternate=j!=0,ChoiceIndex=j};
                        table.Events[i,j]=step;
                        for(int k=0;k<9;k++)table.Scores[i,j]+=step.Gains[k]*weights[k];
                    }
                    curSeed=table.Events[i,0].Next;
                }
            }
            rows[l]=table;
        }

        // dp[l, t, left, j] = optimal Choice starting at level l, exams used t, swaps remaining left, currently in job j.
        var dp=new MultiChoice[levels+1,tickets+1,swaps+1,jobs];
        for(int l=levels-1;l>=0;l--)
        for(int t=tickets;t>=0;t--)
        for(int left=0;left<=swaps;left++)
        {
            if(left==0)token.ThrowIfCancellationRequested();
            var gains=rows[l].Scores;
            // Precompute best1 and best2 switch targets at (l+1, t, left-1) in O(jobs).
            MultiChoice best1=default,best2=default;
            int idx1=-1,idx2=-1;
            if(left>0)
            {
                for(int k=0;k<jobs;k++)
                {
                    var nxt=dp[l+1,t,left-1,k];
                    var cand=new MultiChoice(nxt.Score+gains[l+t,k],nxt.Exams,nxt.Changes+1,k);
                    if(idx1<0 || cand.BetterThan(best1))
                    {
                        best2=best1;idx2=idx1;
                        best1=cand;idx1=k;
                    }
                    else if(idx2<0 || cand.BetterThan(best2))
                    {
                        best2=cand;idx2=k;
                    }
                }
            }

            for(int j=0;j<jobs;j++)
            {
                var stayNext=dp[l+1,t,left,j];
                var best=new MultiChoice(stayNext.Score+gains[l+t,j],stayNext.Exams,stayNext.Changes,j);
                if(left>0)
                {
                    int target=idx1!=j?idx1:idx2;
                    if(target>=0)
                    {
                        var sw=idx1!=j?best1:best2;
                        if(sw.BetterThan(best))best=sw;
                    }
                }
                if(t<tickets)
                {
                    var exNext=dp[l,t+1,left,j];
                    var ex=new MultiChoice(exNext.Score,exNext.Exams+1,exNext.Changes,-1);
                    if(ex.BetterThan(best))best=ex;
                }
                dp[l,t,left,j]=best;
            }
        }

        int[] sum=new int[9];
        List<ActionStep> steps=[];
        for(int l=0,t=0,left=swaps,j=0;l<levels;)
        {
            var events=rows[l].Events;
            int target=dp[l,t,left,j].Target;
            if(target<0)
            {
                steps.Add(events[l+t,j] with {Exam=true,Gains=new int[9]});
                t++;
                continue;
            }
            if(target!=j){j=target;left--;}
            var step=events[l+t,j];
            steps.Add(step);
            for(int k=0;k<9;k++)sum[k]+=step.Gains[k];
            l++;
        }
        return new(steps.ToArray(),dp[0,0,swaps,0].Score,sum);
    }

    readonly record struct MultiChoice(int Score,int Exams,int Changes,int Target)
    {
        public bool BetterThan(MultiChoice other)=>Score>other.Score || Score==other.Score &&
            (Exams<other.Exams || Exams==other.Exams && Changes<other.Changes);
    }

    enum Move { Level, Switch, Exam }
    readonly record struct Choice(int Score,int Exams,int Changes,Move Action)
    {
        // Stable ties prefer fewer exams, then fewer changes, then leveling now.
        public Choice Better(Choice b)=>b.Score>Score || b.Score==Score &&
            (b.Exams<Exams || b.Exams==Exams && b.Changes<Changes) ? b:this;
    }
}
