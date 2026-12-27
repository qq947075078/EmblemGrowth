using FEFWRNGSolver.Domain;
using static EmblemGrowth.Engine;
using static EmblemGrowth.OutfitPlanner;
namespace EmblemGrowth;

// Forecast only. A new qualification costs one successful exam before first use.
// P26: Zero-allocation Stat9 keys, stackalloc stock tracking, FastChoiceRoll evaluation,
// identical-rate mount deduplication, and CancellationToken support.
// P27-02: Optional graduation Targets[9], Hard[] constraints, and AllowExtraExam seed-skipping exams.
internal static class TimelinePlanner
{
    public record Milestone(int Level,int Stage,int Fame,string[] Jobs,int[]? Supply=null);
    public record Request(Input Basis,int End,bool Unlimited,Milestone[] Points,
        int[]? Targets=null,int[]? Hard=null,bool AllowExtraExam=false,int ExtraExamTier=0, int? SmartChanges=null,bool OwnedOnly=false);
    sealed record Node(ulong Owned,int Last,int Exams,int ExtraExams,int Changes,int Score,int HardGap,int Gap,
        uint Seed,Stat9 Panel,Node? Parent,Config Config,uint RollSeed,int? Threshold,int ExtraSkips,uint ExamSeed);
    readonly record struct CapKey(ulong Owned,int Last,int ExtraExams,Stat9 Panel,int Changes);
    readonly record struct FastKey(ulong Owned,int Last,int ExtraExams,int Changes);
    readonly record struct CachedRoll(uint Next,Stat9 Gains,int Score);

    static void ComputeGaps(Stat9 panel,int[]? targets,int[] hard,out int hardGap,out int gap)
    {
        hardGap=0;gap=0;
        if(targets==null)return;
        int d;
        if(targets[0]>0&&(d=targets[0]-panel.S0)>0)gap+=d;
        if(targets[1]>0&&(d=targets[1]-panel.S1)>0)gap+=d;
        if(targets[2]>0&&(d=targets[2]-panel.S2)>0)gap+=d;
        if(targets[3]>0&&(d=targets[3]-panel.S3)>0)gap+=d;
        if(targets[4]>0&&(d=targets[4]-panel.S4)>0)gap+=d;
        if(targets[5]>0&&(d=targets[5]-panel.S5)>0)gap+=d;
        if(targets[6]>0&&(d=targets[6]-panel.S6)>0)gap+=d;
        if(targets[7]>0&&(d=targets[7]-panel.S7)>0)gap+=d;
        if(targets[8]>0&&(d=targets[8]-panel.S8)>0)gap+=d;
        for(int i=0;i<hard.Length;i++)
        {
            int idx=hard[i];
            int val=idx switch{0=>panel.S0,1=>panel.S1,2=>panel.S2,3=>panel.S3,4=>panel.S4,5=>panel.S5,6=>panel.S6,7=>panel.S7,_=>panel.S8};
            if((d=targets[idx]-val)>0)hardGap+=d;
        }
    }

    static bool BetterValues(int hardGap,int gap,int score,int exams,int changes,Node b)
    {
        if(hardGap!=b.HardGap)return hardGap<b.HardGap;
        if(gap!=b.Gap)return gap<b.Gap;
        if(score!=b.Score)return score>b.Score;
        if(exams!=b.Exams)return exams<b.Exams;
        return changes<b.Changes;
    }

    // Deduplicate non-current mounts for the same job whose 9-stat growth rates are identical.
    static Config[] DeduplicateChoices(Config[] pool,Config current)
    {
        if(pool.Length<=2)return pool;
        var seen=new HashSet<(int,Stat9)>();
        var list=new List<Config>(pool.Length);
        for(int i=0;i<pool.Length;i++)
        {
            var c=pool[i];
            bool isCur=c.Job==current.Job&&c.Animal==current.Animal&&c.Bond==current.Bond;
            var key=(c.Job,Stat9.FromArray(c.Rates));
            if(isCur)
            {
                seen.Add(key);
                list.Add(c);
            }
            else if(seen.Add(key))
            {
                list.Add(c);
            }
        }
        return list.Count==pool.Length?pool:list.ToArray();
    }

    public static object Calculate(Request request,CancellationToken token=default)
    {
        var p=request.Basis;
        var k=p.Kit;
        bool smart=request.SmartChanges.HasValue;
        if(smart&&(request.SmartChanges is <0 or >20||request.Unlimited||request.AllowExtraExam))
            throw new ArgumentException("请核对考证规划的换职限制");
        var data=GrowthRateMasterData.Default;
        var roster=data.ClassRoster.ToArray();
        var points=request.Points;
        if(k.Stage<1||k.Route is <0 or >4||request.End<=p.Level||request.End>99||
            points==null||points.Length>12||!p.Weights.Any(w=>w>0)||roster.Length>64)
            throw new ArgumentException("请核对篇章、目标等级与权重，最多 12 个节点");
        var targets=request.Targets;
        if(targets!=null&&(targets.Length!=9||targets.Any(v=>v is <0 or >999)))
            throw new ArgumentException("请核对毕业属性目标");
        bool hasTargets=targets!=null&&targets.Any(v=>v>0);
        int[] hard=request.Hard??[];
        if(hard.Length>9||hard.Any(i=>i is <0 or >8)||hard.Distinct().Count()!=hard.Length)
            throw new ArgumentException("请核对必达属性项");
        if(hasTargets&&hard.Any(i=>targets![i]<=0))
            throw new ArgumentException("必达属性必须填写正数目标");
        if(request.ExtraExamTier is <0 or >4)
            throw new ArgumentException("请核对额外考试证书档位");

        Choices(p with {Kit=k with {Levels=1}});
        int previous=p.Level,stage=k.Stage,fame=k.Fame;
        foreach(var m in points){
            if(m.Level<=previous||m.Level>=request.End||m.Stage<stage||m.Stage>5||m.Fame<fame||
                m.Fame>99||m.Supply!=null&&(m.Supply.Length!=5||m.Supply.Any(x=>x is <0 or >999))||m.Jobs==null||m.Jobs.Length>roster.Length||
                m.Jobs.Any(id=>!roster.Any(c=>c.Id==id))||m.Jobs.Distinct().Count()!=m.Jobs.Length)
                throw new ArgumentException("节点等级须依次递增且低于目标，篇章与名声不能倒退");
            previous=m.Level;stage=m.Stage;fame=m.Fame;
        }
        var initialArr=p.Limits?.Stats??new int[9];
        var initial=Stat9.FromArray(initialArr);
        var caps=p.Limits?.Caps;
        bool capped=caps!=null&&Enumerable.Range(0,9).Any(i=>caps[i]-initialArr[i]<2*(request.End-p.Level));
        bool usePanelKey=capped||hasTargets;
        int[]? activeTargets=hasTargets?targets:null;
        bool allowExtra=request.AllowExtraExam;
        int extraTier=request.ExtraExamTier;
        var stock=new int[5];
        if(p.Limits?.Stock is {} amounts)amounts.CopyTo(stock,0);
        if(smart&&p.Limits?.Stock==null)Array.Fill(stock,p.Tickets,0,4);
        stock[4]=k.Elephant;
        var tiers=roster.Select(Certificate).ToArray();
        ulong owned=k.Jobs.Aggregate(0UL,(mask,j)=>mask|(1UL<<j));
        ComputeGaps(initial,activeTargets,hard,out int initHardGap,out int initGap);
        var startConfig=MountGrowth.Effective(p.Unit,k,p.Current);
        var frontier=new List<Node>{new(owned,0,0,0,0,0,initHardGap,initGap,p.Seed,initial,null,startConfig,p.Seed,null,0,p.Seed)};
        var confirmed=(k.Confirmed??[]).ToHashSet();
        var phases=new List<object>();
        var choices=Array.Empty<Config>();
        var rolls=Array.Empty<FastChoiceRoll>();
        var keys=new Dictionary<(int,string,int),int>();
        var configIds=Array.Empty<int>();
        bool limited=false;
        int cursor=0;
        stage=k.Stage;fame=k.Fame;
        var weights=p.Weights;
        Span<int> left=stackalloc int[5];
        Span<uint> skipSeeds=stackalloc uint[7];

        for(int level=p.Level;level<request.End;level++){
            token.ThrowIfCancellationRequested();
            var m=cursor<points.Length&&points[cursor].Level==level?points[cursor++]:null;
            if(m!=null){
                stage=m.Stage;fame=m.Fame;
                if(m.Supply!=null)for(int i=0;i<5;i++)stock[i]+=m.Supply[i];
                foreach(var id in m.Jobs)confirmed.Add(Array.FindIndex(roster,c=>c.Id==id));
            }
            byte floor=stage>=3?(byte)0:p.Floor;
            if(m!=null||level==p.Level||level is 35 or 45){
                var input=p with {Level=level,Floor=floor,Kit=k with {Stage=stage,Fame=fame,Confirmed=confirmed.ToArray()}};
                // Ordinary classes can be recommended provisionally. Never infer task,
                // special-item or unique qualifications from fame alone.
                if(smart&&!request.OwnedOnly){
                    var candidates=Enumerable.Range(0,roster.Length)
                        .Where(j=>tiers[j] is >=0 and <=3 && ProgressRules.Rule(roster[j].Id)==null);
                    input=input with {Kit=input.Kit with {Confirmed=confirmed.Union(candidates).ToArray()}};
                }
                var rawPool=WorkshopApi.BuildPlanPool(input,!request.OwnedOnly);
                choices=DeduplicateChoices(rawPool,rawPool[0]);
                rolls=new FastChoiceRoll[choices.Length];
                configIds=new int[choices.Length];
                for(int j=0;j<choices.Length;j++){
                    var c=choices[j];
                    rolls[j]=new FastChoiceRoll(c.Rates,floor);
                    var id=(c.Job,c.Animal,c.Bond);
                    if(!keys.TryGetValue(id,out int n))keys[id]=n=keys.Count;
                    configIds[j]=n;
                }
                var jobs=choices.Select(c=>c.Job).Distinct().ToArray();
                phases.Add(new {level,stage,fame,floor,jobs,supply=m?.Supply,blocked=m?.Jobs.Where(id=>!jobs.Any(j=>roster[j].Id==id)).ToArray()});
            }
            var capLayer=usePanelKey?new Dictionary<CapKey,Node>(Math.Min(4096,frontier.Count*4)):null;
            var fastLayer=usePanelKey?null:new Dictionary<FastKey,Node>(Math.Min(4096,frontier.Count*4));
            var cache=new Dictionary<(uint,int),CachedRoll>(Math.Min(4096,choices.Length*8));
            foreach(var from in frontier){
                token.ThrowIfCancellationRequested();
                for(int i=0;i<5;i++)left[i]=stock[i];
                if(!request.Unlimited){
                    ulong spent=from.Owned&~owned;
                    while(spent!=0){
                        int j=System.Numerics.BitOperations.TrailingZeroCount(spent);
                        int tj=tiers[j];
                        if(tj is >=0 and <=4)left[tj]--;
                        spent&=spent-1;
                    }
                    if(allowExtra)left[extraTier]-=from.ExtraExams;
                }
                int maxSkip=0;
                if(allowExtra){
                    if(request.Unlimited){
                        maxSkip=Math.Min(4,Math.Max(0,12-from.ExtraExams));
                        limited=true;
                    }else{
                        int remBudget=Math.Min(p.Tickets-from.Exams,left[extraTier]);
                        if(remBudget>6){maxSkip=6;limited=true;}
                        else maxSkip=Math.Max(0,remBudget);
                    }
                }
                skipSeeds[0]=from.Seed;
                for(int sIdx=1;sIdx<=maxSkip;sIdx++)
                    skipSeeds[sIdx]=RandomLevelUp.GetNextGrowthSeed(skipSeeds[sIdx-1]);

                int capMask=capped?from.Panel.CapMask(caps!):0;
                for(int skip=0;skip<=maxSkip;skip++){
                    uint baseSeed=skipSeeds[skip];
                    for(int j=0;j<choices.Length;j++){
                        var c=choices[j];int tier=tiers[c.Job];
                        ulong bit=1UL<<c.Job;
                        bool exam=(from.Owned&bit)==0;
                        uint seed=baseSeed;
                        int? threshold=null;
                        if(exam){
                            if(tier<0||smart&&tier>=5)continue;
                            if(!request.Unlimited){
                                if(from.Exams+skip+1>p.Tickets)continue;
                                if(tier<=4){
                                    int need=tier==extraTier?skip+1:1;
                                    if(left[tier]<need)continue;
                                }
                            }
                            threshold=CertificationExam.GetMinimumPassRate(seed,out var next);
                            if(smart&&threshold>ProgressRules.ExamCeiling(tier,level))continue;
                            if(tier>=5)threshold=100;
                            seed=next;
                        }
                        Stat9 gains,nextPanel;
                        uint nextSeed;
                        int deltaScore;
                        if(capMask==0){
                            if(!cache.TryGetValue((seed,j),out var cached)){
                                var g=rolls[j].RollUncapped(seed,out var ns);
                                cached=new CachedRoll(ns,g,g.Dot(weights));
                                cache[(seed,j)]=cached;
                            }
                            nextSeed=cached.Next;
                            gains=cached.Gains;
                            if(!capped){
                                nextPanel=from.Panel.Add(gains);
                                deltaScore=cached.Score;
                            }else{
                                nextPanel=from.Panel.AddClamped(gains,caps!);
                                deltaScore=nextPanel.Sub(from.Panel).Dot(weights);
                            }
                        }else{
                            gains=rolls[j].RollWithCapMask(seed,capMask,out nextSeed);
                            nextPanel=from.Panel.AddClamped(gains,caps!);
                            deltaScore=nextPanel.Sub(from.Panel).Dot(weights);
                        }
                        int last=configIds[j];
                        ulong newOwned=from.Owned|bit;
                        int newScore=from.Score+deltaScore;
                        int newExams=from.Exams+skip+(exam?1:0);
                        int newExtra=from.ExtraExams+skip;
                        int newChanges=from.Changes+(last==from.Last?0:1);
                        if(smart&&newChanges>request.SmartChanges)continue;
                        int changeKey=smart?newChanges:0;
                        ComputeGaps(nextPanel,activeTargets,hard,out int newHardGap,out int newGap);
                        if(usePanelKey){
                            var key=new CapKey(newOwned,last,newExtra,nextPanel,changeKey);
                            if(!capLayer!.TryGetValue(key,out var best)||BetterValues(newHardGap,newGap,newScore,newExams,newChanges,best))
                                capLayer[key]=new Node(newOwned,last,newExams,newExtra,newChanges,newScore,newHardGap,newGap,nextSeed,nextPanel,from,c,seed,threshold,skip,baseSeed);
                        }else{
                            var key=new FastKey(newOwned,last,newExtra,changeKey);
                            if(!fastLayer!.TryGetValue(key,out var best)||BetterValues(newHardGap,newGap,newScore,newExams,newChanges,best))
                                fastLayer[key]=new Node(newOwned,last,newExams,newExtra,newChanges,newScore,newHardGap,newGap,nextSeed,nextPanel,from,c,seed,threshold,skip,baseSeed);
                        }
                    }
                }
            }
            int width=Math.Clamp(12000/Math.Max(1,choices.Length),32,192);
            ICollection<Node> vals=usePanelKey?(ICollection<Node>)capLayer!.Values:fastLayer!.Values;
            limited|=vals.Count>width;
            frontier=vals.Count<=width
                ?vals.OrderBy(n=>n.HardGap).ThenBy(n=>n.Gap).ThenByDescending(n=>n.Score).ThenBy(n=>n.Exams).ThenBy(n=>n.Changes).ToList()
                :vals.OrderBy(n=>n.HardGap).ThenBy(n=>n.Gap).ThenByDescending(n=>n.Score).ThenBy(n=>n.Exams).ThenBy(n=>n.Changes).Take(width).ToList();
        }
        var winner=frontier[0];
        var path=new List<Node>(request.End-p.Level);
        for(var n=winner;n.Parent!=null;n=n.Parent)path.Add(n);
        path.Reverse();
        var rows=new List<object>(path.Count);
        var replayPanel=p.Limits?.Stats?.ToArray();
        int replayStage=k.Stage,replayCursor=0;
        for(int i=0;i<path.Count;i++){
            int lv=p.Level+i;
            if(replayCursor<points.Length&&points[replayCursor].Level==lv)replayStage=points[replayCursor++].Stage;
            byte fl=replayStage>=3?(byte)0:p.Floor;
            var n=path[i];
            var step=Level(n.RollSeed,n.Config.Rates,fl,replayPanel,caps);
            if(replayPanel!=null)for(int t=0;t<9;t++)replayPanel[t]+=step.Gains[t];
            rows.Add(new {
                n.Config,
                n.Threshold,
                ceiling=smart&&n.Threshold!=null?ProgressRules.ExamCeiling(tiers[n.Config.Job],lv):(int?)null,
                extraExams=n.ExtraSkips,
                extraTier=n.ExtraSkips>0?extraTier:(int?)null,
                Step=step,
                examSeed=n.ExamSeed
            });
        }
        return new {
            afterFirst=smart?OutfitPlanner.Resolve(p,path[0].Config.Job,
                path[0].Config.Animal==""?null:new Mount(path[0].Config.Animal,path[0].Config.Bond),p.Level+1):null,
            winner.Score,winner.Exams,winner.Changes,extraExams=winner.ExtraExams,
            gap=winner.Gap,hardGap=winner.HardGap,limited,phases,rows,
            gains=winner.Panel.Sub(initial).ToArray()
        };
    }
}
