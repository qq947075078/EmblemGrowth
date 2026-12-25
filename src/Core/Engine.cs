using FEFWRNGSolver.Domain;

namespace EmblemGrowth;

// Public arrays follow the Chinese game screen. Only this boundary uses internal stat IDs.
public static class Engine
{
    public const long Space = 1L << 31;
    static readonly int[] Screen = [0,1,2,4,3,6,7,5,8];
    public static T[] ToScreen<T>(IReadOnlyList<T> values) => Screen.Select(i => values[i]).ToArray();
    static T[] Internal<T>(T[] values)
    {
        if (values.Length != 9) throw new ArgumentException("需要九项属性");
        var result = new T[9];
        for(int i=0; i<9; i++) result[Screen[i]]=values[i];
        return result;
    }
    static short[] Validate(int[] rates)
    {
        if(rates.Any(r=>r is <0 or >200)) throw new ArgumentException("成长率范围为 0–200%");
        return Internal(rates).Select(x=>(short)x).ToArray();
    }

    public record Hit(uint Start, uint Current);
    public record Result(long Total, Hit[] Samples, long Scanned, bool Complete);
    public record ActionStep(bool Exam, uint Seed, uint Next, int[] Gains, int Pass, bool Alternate=false, int ChoiceIndex=0);
    public record Route(ActionStep[] Steps, int Score, int[] Total);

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
        int[]? alternate=null,int swaps=0)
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
    public static Route PlanMulti(uint seed,int[][] candidates,byte floor,int levels,int tickets,int[] weights,int swaps)
    {
        if(candidates==null || candidates.Length==0) throw new ArgumentException("至少需要一组当前配置");
        if(candidates.Length==1 || swaps<=0)
            return Plan(seed,candidates[0],floor,levels,tickets,weights,null,0);
        if(levels is <1 or >98 || tickets is <0 or >40 || weights.Length!=9 ||
           weights.Any(x=>x is <0 or >100) || swaps is <0 or >20)
            throw new ArgumentException("请检查等级、考试次数、换职次数和权重");
        int jobs=candidates.Length;
        swaps=Math.Min(levels,swaps);
        int horizon=levels+tickets;
        var events=new ActionStep[horizon,jobs];
        var gains=new int[horizon,jobs];
        uint curSeed=seed;
        for(int i=0;i<horizon;i++)
        {
            for(int j=0;j<jobs;j++)
            {
                var step=Level(curSeed,candidates[j],floor) with {Alternate=j!=0,ChoiceIndex=j};
                events[i,j]=step;
                int sc=0;
                for(int k=0;k<9;k++)sc+=step.Gains[k]*weights[k];
                gains[i,j]=sc;
            }
            curSeed=events[i,0].Next;
        }

        // dp[l, t, left, j] = optimal Choice starting at level l, exams used t, swaps remaining left, currently in job j.
        var dp=new MultiChoice[levels+1,tickets+1,swaps+1,jobs];
        for(int l=levels-1;l>=0;l--)
        for(int t=tickets;t>=0;t--)
        for(int left=0;left<=swaps;left++)
        {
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
