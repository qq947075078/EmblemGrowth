using FEFWRNGSolver.Domain;
using static EmblemGrowth.Engine;

namespace EmblemGrowth;

/// Uses screen order throughout. Exam rewards are settled only when the player
/// confirms the outcome, since the next certificate and its job are not known.
public sealed record Limits(int[]? Stats, int[]? Caps, int[]? Stock, int Tier, int[]? Minimums)
{
    public int Budget(int tickets)
    {
        if(tickets is <0 or >40 || Tier is <0 or >3 ||
           Stock!=null && (Stock.Length!=4 || Stock.Any(n=>n is <0 or >999)))
            throw new ArgumentException("请核对考试预算与证书库存");
        if(Stats!=null || Caps!=null)
        {
            if(Stats?.Length!=9 || Caps?.Length!=9 || Minimums!=null && Minimums.Length!=9)
                throw new ArgumentException("请填写完整九维面板");
            for(int i=0;i<9;i++)
                if(Caps[i] is <1 or >999 || Stats[i]<0 || Stats[i]>Caps[i] ||
                    Minimums!=null && (Minimums[i]<0 || Minimums[i]>Caps[i]))
                    throw new ArgumentException("属性和考试保底不能超出上限");
        }
        return Stock==null?tickets:Math.Min(Stock[Tier],tickets);
    }
}

public static class PanelPlanner
{
    const int Width=192;
    sealed record PathNode(Stat9 Stats, int Earned, int Used, int Changes, bool Other,
        int Score, uint StepSeed, bool IsExam, PathNode? Previous);

    // Paths in one layer consume identical numbers of draws. Equal panel/job/level
    // implies equal future choices, except that fewer changes preserve more options.
    readonly record struct Key(int Earned, bool Other, Stat9 Stats);

    public record Report(Route Route,Route Baseline,bool Limited,int Budget,int FirstCut=0,int CutLayers=0,int PeakStates=0);
    public static Report Calculate(uint seed,int[] rates,byte floor,int levels,int tickets,int[] weights,
        int[]? alternate,int swaps,Limits? limits,CancellationToken token=default)
    {
        token.ThrowIfCancellationRequested();
        int budget=limits?.Budget(tickets)??tickets;
        if(levels is <1 or >98 || budget is <0 or >40 || swaps is <0 or >20 ||
           weights.Length!=9 || weights.Any(x=>x is <0 or >100))
            throw new ArgumentException("请检查规划条件");
        var initial=limits?.Stats;
        var caps=limits?.Caps;
        if(initial==null || caps==null || Enumerable.Range(0,9).All(i=>caps[i]-initial[i]>=2*levels))
            return new(Plan(seed,rates,floor,levels,budget,weights,alternate,swaps,token),
                Plan(seed,rates,floor,levels,0,weights,token:token),false,budget);

        var initStat=Stat9.FromArray(initial);
        var rollMain=new FastChoiceRoll(rates,floor);
        var rollAlt=alternate!=null?new FastChoiceRoll(alternate,floor):null;
        var root=new PathNode(initStat,0,0,0,false,0,0,false,null);

        Route Trace(PathNode n)
        {
            int count=n.Earned+n.Used;
            var chain=new PathNode[count];
            int score=n.Score;
            var cur=n;
            for(int i=count-1;i>=0;i--){chain[i]=cur;cur=cur.Previous!;}
            var steps=new ActionStep[count];
            var panel=initial.ToArray();
            for(int i=0;i<count;i++)
            {
                var nd=chain[i];
                if(nd.IsExam)
                {
                    uint nx=RandomLevelUp.GetNextGrowthSeed(nd.StepSeed);
                    steps[i]=new ActionStep(true,nd.StepSeed,nx,new int[9],
                        CertificationExam.GetMinimumPassRate(nd.StepSeed),nd.Other,0);
                }
                else
                {
                    var st=Level(nd.StepSeed,nd.Other?alternate!:rates,floor,panel,caps) with {Alternate=nd.Other};
                    for(int k=0;k<9;k++)panel[k]+=st.Gains[k];
                    steps[i]=st;
                }
            }
            int[] total=new int[9];
            for(int i=0;i<9;i++)total[i]=panel[i]-initial[i];
            return new(steps,score,total);
        }

        // Compute direct baseline without intermediate ActionStep allocations
        var best=root;
        uint next=seed;
        for(int i=0;i<levels;i++)
        {
            int mask=best.Stats.CapMask(caps);
            var raw=rollMain.RollWithCapMask(next,mask,out uint following);
            var np=best.Stats.AddClamped(raw,caps);
            int score=best.Score+np.Sub(best.Stats).Dot(weights);
            best=new PathNode(np,i+1,0,0,false,score,next,false,best);
            next=following;
        }
        var baseline=Trace(best);
        if(budget==0 && (alternate==null || swaps==0))return new(baseline,baseline,false,budget);

        int depth=0,firstCut=0,cutLayers=0,peakStates=0;
        var frontier=new List<PathNode>(Width){root};
        var layer=new Dictionary<Key,PathNode>(Width*4);
        var capCacheMain=new Dictionary<int,Stat9>(16);
        var capCacheAlt=new Dictionary<int,Stat9>(16);

        while(frontier.Count>0)
        {
            token.ThrowIfCancellationRequested();
            layer.Clear();
            capCacheMain.Clear();
            capCacheAlt.Clear();
            uint following=RandomLevelUp.GetNextGrowthSeed(seed);
            Stat9 uncappedMain=rollMain.RollUncapped(seed,out _);
            Stat9 uncappedAlt=rollAlt!=null?rollAlt.RollUncapped(seed,out _):default;

            void TryKeep(Stat9 np,int earned,int used,int changes,bool other,int score,uint stepSeed,bool isExam,PathNode prev)
            {
                if(earned==levels)
                {
                    if(score>best.Score||(score==best.Score&&(used<best.Used||(used==best.Used&&changes<best.Changes))))
                        best=new PathNode(np,earned,used,changes,other,score,stepSeed,isExam,prev);
                    return;
                }
                var key=new Key(earned,other,np);
                if(!layer.TryGetValue(key,out var old)||changes<old.Changes)
                    layer[key]=new PathNode(np,earned,used,changes,other,score,stepSeed,isExam,prev);
            }

            foreach(var n in frontier)
            {
                int mask=n.Stats.CapMask(caps);
                // Keep current job
                Stat9 gCur;
                if(mask==0) gCur=n.Other?uncappedAlt:uncappedMain;
                else
                {
                    var cache=n.Other?capCacheAlt:capCacheMain;
                    if(!cache.TryGetValue(mask,out gCur))
                        cache[mask]=gCur=(n.Other?rollAlt!:rollMain).RollWithCapMask(seed,mask,out _);
                }
                var npCur=n.Stats.AddClamped(gCur,caps);
                int scoreCur=n.Score+npCur.Sub(n.Stats).Dot(weights);
                TryKeep(npCur,n.Earned+1,n.Used,n.Changes,n.Other,scoreCur,seed,false,n);

                // Swap job
                if(n.Changes<swaps && rollAlt!=null)
                {
                    bool nextOther=!n.Other;
                    Stat9 gSwap;
                    if(mask==0) gSwap=nextOther?uncappedAlt:uncappedMain;
                    else
                    {
                        var cache=nextOther?capCacheAlt:capCacheMain;
                        if(!cache.TryGetValue(mask,out gSwap))
                            cache[mask]=gSwap=(nextOther?rollAlt:rollMain).RollWithCapMask(seed,mask,out _);
                    }
                    var npSwap=n.Stats.AddClamped(gSwap,caps);
                    int scoreSwap=n.Score+npSwap.Sub(n.Stats).Dot(weights);
                    TryKeep(npSwap,n.Earned+1,n.Used,n.Changes+1,nextOther,scoreSwap,seed,false,n);
                }

                // Exam skip
                if(n.Used<budget)
                    TryKeep(n.Stats,n.Earned,n.Used+1,n.Changes,n.Other,n.Score,seed,true,n);
            }

            seed=following;
            depth++;
            peakStates=Math.Max(peakStates,layer.Count);
            if(layer.Count<=Width)
            {
                frontier.Clear();
                frontier.AddRange(layer.Values);
                continue;
            }
            if(++cutLayers==1)firstCut=depth;
            // Preserve each feasible exam count before filling remaining slots.
            var ordered=layer.Values.OrderByDescending(x=>x.Score).ThenBy(x=>x.Changes).ToList();
            frontier.Clear();
            var usedSeen=new HashSet<int>();
            var retained=new HashSet<Key>(Width);
            foreach(var x in ordered)
            {
                if(usedSeen.Add(x.Used))
                {
                    frontier.Add(x);
                    retained.Add(new Key(x.Earned,x.Other,x.Stats));
                    if(frontier.Count==Width)break;
                }
            }
            if(frontier.Count<Width)
            {
                foreach(var x in ordered)
                {
                    if(retained.Add(new Key(x.Earned,x.Other,x.Stats)))
                    {
                        frontier.Add(x);
                        if(frontier.Count==Width)break;
                    }
                }
            }
        }
        return new(Trace(best),baseline,cutLayers>0,budget,firstCut,cutLayers,peakStates);
    }

    sealed record MultiNode(Stat9 Stats,int Earned,int Used,int Changes,int Job,int Score,
        uint StepSeed,bool IsExam,MultiNode? Previous);
    readonly record struct MultiKey(int Earned,int Job,Stat9 Stats);

    public static Report CalculateMulti(uint seed,int[][] candidates,byte floor,int levels,int tickets,
        int[] weights,int swaps,Limits? limits,int[][][]? bands=null,CancellationToken token=default)
    {
        if(candidates==null || candidates.Length==0)throw new ArgumentException("至少需要一组当前配置");
        if(bands==null&&(candidates.Length==1 || swaps<=0))
            return Calculate(seed,candidates[0],floor,levels,tickets,weights,null,0,limits,token);
        token.ThrowIfCancellationRequested();
        int budget=limits?.Budget(tickets)??tickets;
        if(levels is <1 or >98 || budget is <0 or >40 || swaps is <0 or >20 ||
           weights.Length!=9 || weights.Any(x=>x is <0 or >100))
            throw new ArgumentException("请检查规划条件");
        var initial=limits?.Stats;
        var caps=limits?.Caps;
        if(initial==null || caps==null || Enumerable.Range(0,9).All(i=>caps[i]-initial[i]>=2*levels))
            return new(PlanMulti(seed,candidates,floor,levels,budget,weights,swaps,bands,token),
                PlanMulti(seed,candidates,floor,levels,0,weights,0,bands,token),false,budget);

        int jobs=candidates.Length;
        var initStat=Stat9.FromArray(initial);
        // Deduplicate rate bands by reference so FastChoiceRoll tables are built once per distinct band.
        var bandRolls=new FastChoiceRoll[levels][];
        var bandCache=new Dictionary<int[][],FastChoiceRoll[]>(ReferenceEqualityComparer.Instance);
        for(int lv=0;lv<levels;lv++)
        {
            var rateSet=bands?[lv]??candidates;
            if(!bandCache.TryGetValue(rateSet,out var arr))
            {
                arr=new FastChoiceRoll[jobs];
                for(int j=0;j<jobs;j++)arr[j]=new FastChoiceRoll(rateSet[j],floor);
                bandCache[rateSet]=arr;
            }
            bandRolls[lv]=arr;
        }

        var root=new MultiNode(initStat,0,0,0,0,0,0,false,null);

        Route Trace(MultiNode n)
        {
            int count=n.Earned+n.Used;
            var chain=new MultiNode[count];
            int score=n.Score;
            var cur=n;
            for(int i=count-1;i>=0;i--){chain[i]=cur;cur=cur.Previous!;}
            var steps=new ActionStep[count];
            var panel=initial.ToArray();
            int earned=0;
            for(int i=0;i<count;i++)
            {
                var nd=chain[i];
                if(nd.IsExam)
                {
                    uint nx=RandomLevelUp.GetNextGrowthSeed(nd.StepSeed);
                    steps[i]=new ActionStep(true,nd.StepSeed,nx,new int[9],
                        CertificationExam.GetMinimumPassRate(nd.StepSeed),nd.Job!=0,nd.Job);
                }
                else
                {
                    var st=Level(nd.StepSeed,(bands?[earned]??candidates)[nd.Job],floor,panel,caps)
                        with {Alternate=nd.Job!=0,ChoiceIndex=nd.Job};
                    for(int k=0;k<9;k++)panel[k]+=st.Gains[k];
                    steps[i]=st;
                    earned++;
                }
            }
            int[] total=new int[9];
            for(int i=0;i<9;i++)total[i]=panel[i]-initial[i];
            return new(steps,score,total);
        }

        var best=root;
        uint next=seed;
        for(int i=0;i<levels;i++)
        {
            int mask=best.Stats.CapMask(caps);
            var raw=bandRolls[i][0].RollWithCapMask(next,mask,out uint following);
            var np=best.Stats.AddClamped(raw,caps);
            int score=best.Score+np.Sub(best.Stats).Dot(weights);
            best=new MultiNode(np,i+1,0,0,0,score,next,false,best);
            next=following;
        }
        var baseline=Trace(best);

        int depth=0,firstCut=0,cutLayers=0,peakStates=0;
        var frontier=new List<MultiNode>(Width){root};
        var layer=new Dictionary<MultiKey,MultiNode>(Width*4);
        var rollCache=new Dictionary<(FastChoiceRoll,int),Stat9>(jobs*4);

        while(frontier.Count>0)
        {
            token.ThrowIfCancellationRequested();
            layer.Clear();
            rollCache.Clear();
            uint following=RandomLevelUp.GetNextGrowthSeed(seed);

            void TryKeep(Stat9 np,int earned,int used,int changes,int job,int score,uint stepSeed,bool isExam,MultiNode prev)
            {
                if(earned==levels)
                {
                    if(score>best.Score||(score==best.Score&&(used<best.Used||(used==best.Used&&changes<best.Changes))))
                        best=new MultiNode(np,earned,used,changes,job,score,stepSeed,isExam,prev);
                    return;
                }
                var key=new MultiKey(earned,job,np);
                if(!layer.TryGetValue(key,out var old)||changes<old.Changes)
                    layer[key]=new MultiNode(np,earned,used,changes,job,score,stepSeed,isExam,prev);
            }

            foreach(var n in frontier)
            {
                int mask=n.Stats.CapMask(caps);
                var rollsForLv=bandRolls[n.Earned];

                Stat9 RollFor(int j)
                {
                    var fr=rollsForLv[j];
                    var ck=(fr,mask);
                    if(!rollCache.TryGetValue(ck,out var g))
                        rollCache[ck]=g=fr.RollWithCapMask(seed,mask,out _);
                    return g;
                }

                // Current job
                var gCur=RollFor(n.Job);
                var npCur=n.Stats.AddClamped(gCur,caps);
                int scoreCur=n.Score+npCur.Sub(n.Stats).Dot(weights);
                TryKeep(npCur,n.Earned+1,n.Used,n.Changes,n.Job,scoreCur,seed,false,n);

                // Swap to other jobs
                if(n.Changes<swaps)
                {
                    for(int j=0;j<jobs;j++)
                    {
                        if(j==n.Job)continue;
                        var g=RollFor(j);
                        var np=n.Stats.AddClamped(g,caps);
                        int sc=n.Score+np.Sub(n.Stats).Dot(weights);
                        TryKeep(np,n.Earned+1,n.Used,n.Changes+1,j,sc,seed,false,n);
                    }
                }

                // Exam skip
                if(n.Used<budget)
                    TryKeep(n.Stats,n.Earned,n.Used+1,n.Changes,n.Job,n.Score,seed,true,n);
            }

            seed=following;
            depth++;
            peakStates=Math.Max(peakStates,layer.Count);
            if(layer.Count<=Width)
            {
                frontier.Clear();
                frontier.AddRange(layer.Values);
                continue;
            }
            if(++cutLayers==1)firstCut=depth;
            var ordered=layer.Values.OrderByDescending(x=>x.Score).ThenBy(x=>x.Changes).ToList();
            frontier.Clear();
            var usedSeen=new HashSet<int>();
            var retained=new HashSet<MultiKey>(Width);
            foreach(var x in ordered)
            {
                if(usedSeen.Add(x.Used))
                {
                    frontier.Add(x);
                    retained.Add(new MultiKey(x.Earned,x.Job,x.Stats));
                    if(frontier.Count==Width)break;
                }
            }
            if(frontier.Count<Width)
            {
                foreach(var x in ordered)
                {
                    if(retained.Add(new MultiKey(x.Earned,x.Job,x.Stats)))
                    {
                        frontier.Add(x);
                        if(frontier.Count==Width)break;
                    }
                }
            }
        }
        return new(Trace(best),baseline,cutLayers>0,budget,firstCut,cutLayers,peakStates);
    }

    public record Match(int Skips,ActionStep Step);
    public static Match[] Align(uint seed,int[] rates,byte floor,int[] observed,int tickets,
        int[]? alternate,int swaps,Limits? limits)
    {
        if(observed.Length!=9 || observed.Any(x=>x is <0 or >2))
            throw new ArgumentException("请完整填写刚刚实际升级的九项变化");
        var budget=Math.Min(8,limits?.Budget(tickets)??tickets);
        List<Match> matches=[];
        for(int i=0;i<=budget;i++)
        {
            var a=Level(seed,rates,floor,limits?.Stats,limits?.Caps);
            if(a.Gains.SequenceEqual(observed))matches.Add(new(i,a));
            if(alternate!=null && swaps>0)
            {
                var b=Level(seed,alternate,floor,limits?.Stats,limits?.Caps);
                if(b.Gains.SequenceEqual(observed))matches.Add(new(i,b with{Alternate=true}));
            }
            seed=a.Next;
        }
        return matches.ToArray();
    }
}
