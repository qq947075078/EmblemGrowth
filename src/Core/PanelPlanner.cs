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
    sealed record PathNode(int[] Stats, int Earned, int Used, int Changes, bool Other,
        int Score, ActionStep? Step, PathNode? Previous);

    // Paths in one layer consume identical numbers of draws. Equal panel/job/level
    // implies equal future choices, except that fewer changes preserve more options.
    readonly record struct Key(int Earned,bool Other,int H,int S,int M,int V,int T,int D,int R,int L,int C)
    {
        public static Key Of(PathNode x)
        {
            var a=x.Stats;
            return new(x.Earned,x.Other,a[0],a[1],a[2],a[3],a[4],a[5],a[6],a[7],a[8]);
        }
    }
    public record Report(Route Route,Route Baseline,bool Limited,int Budget);
    public static Report Calculate(uint seed,int[] rates,byte floor,int levels,int tickets,int[] weights,
        int[]? alternate,int swaps,Limits? limits)
    {
        int budget=limits?.Budget(tickets)??tickets;
        if(levels is <1 or >98 || budget is <0 or >40 || swaps is <0 or >20 ||
           weights.Length!=9 || weights.Any(x=>x is <0 or >100))
            throw new ArgumentException("请检查规划条件");
        var initial=limits?.Stats;
        var caps=limits?.Caps;
        if(initial==null || caps==null || Enumerable.Range(0,9).All(i=>caps[i]-initial[i]>=2*levels))
            return new(Plan(seed,rates,floor,levels,budget,weights,alternate,swaps),
                Plan(seed,rates,floor,levels,0,weights),false,budget);

        var root=new PathNode(initial,0,0,0,false,0,null,null);
        PathNode Upgrade(PathNode n,uint state,bool other)
        {
            var a=Level(state,other?alternate!:rates,floor,n.Stats,caps) with {Alternate=other};
            int[] panel=new int[9]; int score=n.Score;
            for(int i=0;i<9;i++){
                panel[i]=n.Stats[i]+a.Gains[i];
                score+=a.Gains[i]*weights[i];
            }
            return new(panel,n.Earned+1,n.Used,n.Changes+(other==n.Other?0:1),other,score,a,n);
        }
        Route Trace(PathNode n)
        {
            var steps=new ActionStep[n.Earned+n.Used];
            int[] total=new int[9];
            for(int i=0;i<9;i++)total[i]=n.Stats[i]-initial[i];
            int score=n.Score;
            for(int i=steps.Length-1;i>=0;i--){steps[i]=n.Step!;n=n.Previous!;}
            return new(steps,score,total);
        }
        var best=root;
        uint next=seed;
        for(int i=0;i<levels;i++){best=Upgrade(best,next,false);next=best.Step!.Next;}
        var baseline=Trace(best);
        if(budget==0 && (alternate==null || swaps==0))return new(baseline,baseline,false,budget);
        bool limited=false;
        List<PathNode> frontier=[root];
        while(frontier.Count>0)
        {
            var layer=new Dictionary<Key,PathNode>();
            void Keep(PathNode n)
            {
                if(n.Earned==levels)
                {
                    if((n.Score,-n.Used,-n.Changes).CompareTo((best.Score,-best.Used,-best.Changes))>0)best=n;
                    return;
                }
                var key=Key.Of(n);
                if(!layer.TryGetValue(key,out var old) || n.Changes<old.Changes)layer[key]=n;
            }
            uint following=0;
            foreach(var n in frontier)
            {
                var up=Upgrade(n,seed,n.Other);
                following=up.Step!.Next;
                Keep(up);
                if(n.Changes<swaps && alternate!=null)Keep(Upgrade(n,seed,!n.Other));
                if(n.Used<budget)
                    Keep(n with {Previous=n,Used=n.Used+1,Step=up.Step with{Exam=true,Gains=new int[9]}});
            }
            seed=following;
            if(layer.Count<=Width){frontier=layer.Values.ToList();continue;}
            limited=true;
            // Preserve each feasible exam count before filling remaining slots.
            // Always compare against the unpruned direct path, including at long horizons.
            var ordered=layer.Values.OrderByDescending(x=>x.Score).ThenBy(x=>x.Changes).ToList();
            var anchors=ordered.DistinctBy(x=>x.Used).ToList();
            var retained=anchors.Select(Key.Of).ToHashSet();
            frontier=anchors.Concat(ordered.Where(n=>!retained.Contains(Key.Of(n)))).Take(Width).ToList();
        }
        return new(Trace(best),baseline,limited,budget);
    }

    sealed record MultiNode(int[] Stats,int Earned,int Used,int Changes,int Job,int Score,ActionStep? Step,MultiNode? Previous);
    readonly record struct MultiKey(int Earned,int Job,int H,int S,int M,int V,int T,int D,int R,int L,int C)
    {
        public static MultiKey Of(MultiNode x){var a=x.Stats;return new(x.Earned,x.Job,a[0],a[1],a[2],a[3],a[4],a[5],a[6],a[7],a[8]);}
    }

    public static Report CalculateMulti(uint seed,int[][] candidates,byte floor,int levels,int tickets,
        int[] weights,int swaps,Limits? limits)
    {
        if(candidates==null || candidates.Length==0)throw new ArgumentException("至少需要一组当前配置");
        if(candidates.Length==1 || swaps<=0)
            return Calculate(seed,candidates[0],floor,levels,tickets,weights,null,0,limits);
        int budget=limits?.Budget(tickets)??tickets;
        if(levels is <1 or >98 || budget is <0 or >40 || swaps is <0 or >20 ||
           weights.Length!=9 || weights.Any(x=>x is <0 or >100))
            throw new ArgumentException("请检查规划条件");
        var initial=limits?.Stats;
        var caps=limits?.Caps;
        if(initial==null || caps==null || Enumerable.Range(0,9).All(i=>caps[i]-initial[i]>=2*levels))
            return new(PlanMulti(seed,candidates,floor,levels,budget,weights,swaps),
                Plan(seed,candidates[0],floor,levels,0,weights),false,budget);

        int jobs=candidates.Length;
        var root=new MultiNode(initial,0,0,0,0,0,null,null);
        MultiNode Upgrade(MultiNode n,uint state,int jobIdx)
        {
            var a=Level(state,candidates[jobIdx],floor,n.Stats,caps) with {Alternate=jobIdx!=0,ChoiceIndex=jobIdx};
            int[] panel=new int[9];int score=n.Score;
            for(int i=0;i<9;i++){panel[i]=n.Stats[i]+a.Gains[i];score+=a.Gains[i]*weights[i];}
            return new(panel,n.Earned+1,n.Used,n.Changes+(jobIdx==n.Job?0:1),jobIdx,score,a,n);
        }
        Route Trace(MultiNode n)
        {
            var steps=new ActionStep[n.Earned+n.Used];
            int[] total=new int[9];
            for(int i=0;i<9;i++)total[i]=n.Stats[i]-initial[i];
            int score=n.Score;
            for(int i=steps.Length-1;i>=0;i--){steps[i]=n.Step!;n=n.Previous!;}
            return new(steps,score,total);
        }
        var best=root;
        uint next=seed;
        for(int i=0;i<levels;i++){best=Upgrade(best,next,0);next=best.Step!.Next;}
        var baseline=Trace(best);
        bool limited=false;
        List<MultiNode> frontier=[root];
        while(frontier.Count>0)
        {
            var layer=new Dictionary<MultiKey,MultiNode>();
            void Keep(MultiNode n)
            {
                if(n.Earned==levels)
                {
                    if((n.Score,-n.Used,-n.Changes).CompareTo((best.Score,-best.Used,-best.Changes))>0)best=n;
                    return;
                }
                var key=MultiKey.Of(n);
                if(!layer.TryGetValue(key,out var old) || n.Changes<old.Changes)layer[key]=n;
            }
            uint following=0;
            foreach(var n in frontier)
            {
                var up=Upgrade(n,seed,n.Job);
                following=up.Step!.Next;
                Keep(up);
                if(n.Changes<swaps)
                {
                    for(int j=0;j<jobs;j++)
                        if(j!=n.Job)Keep(Upgrade(n,seed,j));
                }
                if(n.Used<budget)
                    Keep(n with {Previous=n,Used=n.Used+1,Step=up.Step with{Exam=true,Gains=new int[9]}});
            }
            seed=following;
            if(layer.Count<=Width){frontier=layer.Values.ToList();continue;}
            limited=true;
            var ordered=layer.Values.OrderByDescending(x=>x.Score).ThenBy(x=>x.Changes).ToList();
            var anchors=ordered.DistinctBy(x=>x.Used).ToList();
            var retained=anchors.Select(MultiKey.Of).ToHashSet();
            frontier=anchors.Concat(ordered.Where(n=>!retained.Contains(MultiKey.Of(n)))).Take(Width).ToList();
        }
        return new(Trace(best),baseline,limited,budget);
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
