using static EmblemGrowth.Engine;

namespace EmblemGrowth;

public static class GoalPlanner
{
    public record Input(uint Seed,int[] Rates,byte Floor,int[] Parts,int Minimum,int[] Required,
        int[] Weights,int Tickets,Limits? Limits=null,int[]? Waits=null,bool Perfect=false);
    public record Option(int[] Waits,int[][] Gains,int[] Total,int Items,int Points,int Score,int Exams,
        bool Valid,bool Perfect,ActionStep First);
    public record Card(string Kind,Option? Option,int? Needed);
    public record Report(int Budget,bool Limited,bool Impossible,Option Direct,Card[] Cards);
    const int Horizon=40, Width=32;
    static readonly int[] Stats=Enumerable.Range(0,9).ToArray();
    static bool[] Boundaries(Input p)
    {
        if(p.Parts.Length is <1 or >98 || p.Parts.Any(n=>n is <1 or >98) || p.Parts.Sum()>98 ||
            p.Minimum is <0 or >9 || p.Required.Length>9 || p.Required.Any(i=>i is <0 or >8) ||
            p.Weights.Length!=9 || p.Weights.Any(w=>w is <0 or >100) || p.Tickets is <0 or >40)
            throw new ArgumentException("请核对分段、必涨属性、权重和考试预算");
        var starts=new bool[p.Parts.Sum()];
        int l=0;
        foreach(int size in p.Parts){starts[l]=true;l+=size;}
        return starts;
    }
    static bool Eligible(Input p,int[]? panel,int i)=>p.Rates[i]>0 &&
        (panel==null || panel[i]<p.Limits!.Caps![i]);
    static bool Meets(Input p,int[] gains)=>gains.Count(x=>x>0)>=p.Minimum && p.Required.All(i=>gains[i]>0);
    static bool Perfect(Input p,int[]? panel,int[] gains)=>gains.Any(x=>x>0) &&
        Stats.All(i=>!Eligible(p,panel,i)||gains[i]>0);
    static int Score(Input p,int[] gains)
    {
        int result=0;
        for(int i=0;i<9;i++)result+=gains[i]*p.Weights[i];
        return result;
    }
    // Rebuild the next action from the live panel. Exam bonuses only enter after confirmation.
    static Option Trace(Input p,int[] waits)
    {
        uint seed=p.Seed;
        var panel=p.Limits?.Stats?.ToArray();
        int[] total=new int[9];
        List<int[]> rows=[];
        ActionStep? first=null;
        bool valid=true,perfect=true;
        foreach(int n in waits)
        {
            for(int k=0;k<n;k++){
                var exam=Level(seed,p.Rates,p.Floor);
                first??=exam with {Exam=true,Gains=new int[9]};
                seed=exam.Next;
            }
            var a=Level(seed,p.Rates,p.Floor,panel,p.Limits?.Caps);
            first??=a;
            seed=a.Next;rows.Add(a.Gains);
            valid&=Meets(p,a.Gains);
            perfect&=Perfect(p,panel,a.Gains);
            foreach(int i in Stats){
                total[i]+=a.Gains[i];
                if(panel!=null)panel[i]+=a.Gains[i];
            }
        }
        return new(waits,rows.ToArray(),total,rows.Sum(r=>r.Count(x=>x>0)),total.Sum(),Score(p,total),
            waits.Sum(),valid&&(!p.Perfect||perfect),perfect,first!);
    }
    public static Option Replay(Input p)
    {
        var starts=Boundaries(p);
        int budget=p.Limits?.Budget(p.Tickets)??p.Tickets;
        if(p.Waits is not {} w || w.Length!=starts.Length ||
            w.Where((v,i)=>v<0 || v>Horizon || v!=0&&!starts[i]).Any() || w.Sum()>budget)
            throw new ArgumentException("考试超出预算或插入了连续升级段");
        return Trace(p,w);
    }

    sealed record Node(int[]? Panel,int Used,int Score,bool Perfect,Node? Previous);
    readonly record struct Key(bool Perfect,int H,int S,int M,int V,int T,int D,int R,int L,int C)
    {
        public static Key Of(Node n)=>n.Panel is {} a
            ?new(n.Perfect,a[0],a[1],a[2],a[3],a[4],a[5],a[6],a[7],a[8])
            :new(n.Perfect,0,0,0,0,0,0,0,0,0);
    }
    sealed class Bucket : Dictionary<Key,Node>
    {
        public void Keep(Node n){
            var key=Key.Of(n);
            if(!TryGetValue(key,out var old)||old.Score<n.Score)this[key]=n;
        }
        public void Trim(ref bool limited){
            if(Count<=Width)return;
            limited=true;
            var best=Values.OrderByDescending(n=>n.Score).ToArray();
            Clear();
            if(best.FirstOrDefault(n=>n.Perfect) is {} perfect)Keep(perfect);
            foreach(var n in best){Keep(n);if(Count==Width)break;}
        }
    }
    static Bucket[] Layer()=>Enumerable.Range(0,Horizon+1).Select(_=>new Bucket()).ToArray();
    public static Report Calculate(Input p)
    {
        var starts=Boundaries(p);
        int levels=starts.Length,budget=p.Limits?.Budget(p.Tickets)??p.Tickets;
        var direct=Trace(p,new int[levels]);
        var panel=p.Limits?.Stats;
        var caps=p.Limits?.Caps;
        bool impossible=p.Required.Any(i=>!Eligible(p,panel,i)||panel!=null&&caps![i]-panel[i]<levels)
            || Stats.Count(i=>Eligible(p,panel,i))<p.Minimum;
        if(panel!=null && Stats.All(i=>caps![i]-panel[i]>=2*levels))panel=null;
        var layer=Layer();
        bool limited=false;
        if(!impossible)layer[0].Keep(new(panel,0,0,true,null));
        var rolls=new ActionStep[levels+Horizon];
        uint seed=p.Seed;
        for(int i=0;i<rolls.Length;i++){
            rolls[i]=Level(seed,p.Rates,p.Floor);
            seed=rolls[i].Next;
        }
        // At fixed (level, exams) all paths have consumed the same draws. Only a
        // segment boundary can carry its panel forward to a larger exam count.
        for(int l=0;l<levels&&!impossible;l++){
            var next=Layer();
            var carry=new Bucket();
            for(int t=0;t<=Horizon;t++){
                var pool=layer[t];
                if(starts[l]){
                    foreach(var n in pool.Values)carry.Keep(n);
                    pool=carry;
                }
                pool.Trim(ref limited);
                var roll=rolls[l+t];
                foreach(var n in pool.Values){
                    var gains=n.Panel==null?roll.Gains:Level(roll.Seed,p.Rates,p.Floor,n.Panel,caps).Gains;
                    if(!Meets(p,gains))continue;
                    var updated=n.Panel?.ToArray();
                    if(updated!=null)foreach(int i in Stats)updated[i]+=gains[i];
                    next[t].Keep(new(updated,t,n.Score+Score(p,gains),n.Perfect&&Perfect(p,n.Panel,gains),n));
                }
            }
            layer=next;
        }
        var all=layer.SelectMany(b=>b.Values).ToArray();
        Card Pick(string kind){
            var choices=all.Where(n=>kind!="perfect"||n.Perfect).ToArray();
            int? needed=choices.Min(n=>(int?)n.Used);
            var allowed=choices.Where(n=>n.Used<=budget);
            var best=(kind switch {
                "save"=>allowed.OrderBy(n=>n.Used).ThenByDescending(n=>n.Score),
                "balance"=>allowed.OrderByDescending(n=>n.Score-2*n.Used).ThenBy(n=>n.Used),
                _=>allowed.OrderByDescending(n=>n.Score).ThenBy(n=>n.Used)
            }).FirstOrDefault();
            if(best==null)return new(kind,null,needed);
            var waits=new int[levels];
            for(int l=levels-1;l>=0;l--){
                waits[l]=best.Used-best.Previous!.Used;
                best=best.Previous;
            }
            return new(kind,Trace(p,waits),needed);
        }
        return new(budget,limited,impossible,direct,[Pick("save"),Pick("balance"),Pick("max"),Pick("perfect")]);
    }
}
