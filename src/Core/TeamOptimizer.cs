using static EmblemGrowth.Engine;

namespace EmblemGrowth;

// P12: Whole-team shared-inventory resource allocation optimizer.
// Operates strictly within one official branch's shared stock (4 normal tiers + elephant seals).
// Never double-allocates a seal or pre-spends unowned qualifications.
public static class TeamOptimizer
{
    public const int MaxExamCurvePerMember=16;

    public record MemberRequest(
        string ProfileId,
        string Name,
        bool Priority,
        int Tier, // 0..3 normal seals, 4 elephant seal
        int MaxExams,
        int Unit,
        int Level,
        uint Seed,
        byte Floor,
        OutfitPlanner.Config Current,
        OutfitPlanner.Kit Kit,
        int[] Weights,
        Limits? Limits,
        int Levels,
        int[]? Targets=null,
        int[]? Hard=null,
        int[]? Parts=null,
        int Swaps=0,
        int StageOffset=0);

    public record Input(int[] SharedStock,int SharedElephant,MemberRequest[] Members,int[]? FutureSupply=null);

    public record CurvePoint(
        int Exams,
        int HardGap,
        int Gap,
        int Score,
        int ExtraScore,
        int Changes,
        bool Limited,
        int[] Waits,
        TrainingPlanner.Pick[]? TrainingRoute);

    public record MemberAllocation(
        string ProfileId,
        string Name,
        bool Priority,
        int Tier,
        int AllocatedExams,
        int BaselineScore,
        int Score,
        int DeltaScore,
        int HardGap,
        int Gap,
        int OpportunityCost,
        string? UnmetReason,
        int[] Waits,
        TrainingPlanner.Pick[]? TrainingRoute);

    public record PlanSummary(
        string Kind, // "conservative" | "priority" | "balanced"
        string Title,
        MemberAllocation[] Allocations,
        int[] SpentStock,
        int SpentElephant,
        int[] RemainingStock,
        int RemainingElephant,
        int TotalExams,
        int TotalHardGap,
        int TotalGap,
        int TotalScore,
        int TotalDeltaScore,
        bool Limited);

    public record Report(PlanSummary Conservative,PlanSummary Priority,PlanSummary Balanced,bool Limited);

    public static CurvePoint[] BuildCurve(MemberRequest m,int stockLimit,CancellationToken token=default)
    {
        m=m with {Current=MountGrowth.Effective(m.Unit,m.Kit,m.Current)};
        int cap=Math.Clamp(Math.Min(m.MaxExams,stockLimit),0,MaxExamCurvePerMember);
        bool useTraining=m.Targets!=null&&m.Targets.Length==9&&m.Targets.Any(v=>v>0)&&m.Limits?.Stats!=null;
        int levels=Math.Clamp(m.Levels,1,99-m.Level);
        var points=new List<CurvePoint>();
        (TrainingPlanner.Result Best,bool Limited)[]? curve=null;
        // Exam skips advance the seed, not the character level.
        int[][][]? bands=null;
        if(!useTraining&&m.Level<45&&m.Level+levels>35){
            var basis=new OutfitPlanner.Input(m.Unit,m.Level,m.Seed,m.Floor,m.Current,m.Kit,m.Weights,cap,m.Limits);
            var mount=m.Current.Animal==""?null:new OutfitPlanner.Mount(m.Current.Animal,m.Current.Bond);
            int[][] band=[m.Current.Rates];
            bands=new int[levels][][];
            for(int i=0;i<levels;i++){
                if(m.Level+i is 35 or 45)band=[OutfitPlanner.Resolve(basis,m.Current.Job,mount,m.Level+i).Rates];
                bands[i]=band;
            }
        }
        for(int b=0;b<=cap;b++)
        {
            token.ThrowIfCancellationRequested();
            if(useTraining)
            {
                if(curve==null)
                {
                    var lim=m.Limits! with {Stock=null,Tier=Math.Clamp(m.Tier,0,3)};
                    var basis=new OutfitPlanner.Input(m.Unit,m.Level,m.Seed,m.Floor,m.Current,m.Kit,m.Weights,cap,lim);
                    int[] parts=m.Parts is {Length:>0}&&m.Parts.Sum()==levels?m.Parts:Enumerable.Repeat(1,levels).ToArray();
                    curve=TrainingPlanner.Curve(new(basis,m.Level+levels,m.Targets!,m.Hard??[],parts,m.Swaps),token);
                }
                var rep=curve[b];
                var best=rep.Best;
                int[] waits=best.Route.Select(c=>c.Wait).ToArray();
                int totalScore=best.Gains.Sum(g=>g.Zip(m.Weights,(a,w)=>a*w).Sum());
                points.Add(new(best.Exams,best.HardGap,best.Gap,totalScore,best.Extra,best.Changes,rep.Limited,waits,best.Route));
            }
            else
            {
                var lim=m.Limits!=null?m.Limits with {Stock=null,Tier=Math.Clamp(m.Tier,0,3)}:null;
                byte effFloor=m.Kit.Stage>=3?(byte)0:m.Floor;
                var rep=PanelPlanner.CalculateMulti(m.Seed,[m.Current.Rates],effFloor,levels,b,m.Weights,0,lim,bands,token);
                var r=rep.Route;
                int[] waits=new int[levels];
                int lvIdx=0;
                foreach(var st in r.Steps)
                {
                    if(st.Exam){if(lvIdx<levels)waits[lvIdx]++;}
                    else lvIdx++;
                }
                int usedExams=waits.Sum();
                points.Add(new(usedExams,0,0,r.Score,r.Score,0,rep.Limited,waits,null));
            }
        }
        // Keep only non-dominated Pareto-improving points by ascending Exams
        var byExams=points.GroupBy(p=>p.Exams)
            .Select(g=>g.OrderBy(p=>p.HardGap).ThenBy(p=>p.Gap).ThenByDescending(p=>p.ExtraScore).ThenByDescending(p=>p.Score).First())
            .OrderBy(p=>p.Exams)
            .ToList();
        var filtered=new List<CurvePoint>();
        foreach(var pt in byExams)
        {
            if(filtered.Count==0)
            {
                filtered.Add(pt);
                continue;
            }
            var prev=filtered[^1];
            bool improves=pt.HardGap<prev.HardGap||
                (pt.HardGap==prev.HardGap&&(pt.Gap<prev.Gap||
                (pt.Gap==prev.Gap&&(pt.ExtraScore>prev.ExtraScore||pt.Score>prev.Score))));
            if(improves)filtered.Add(pt);
        }
        // A discarded approximate point could have been better without pruning.
        if(points.Any(x=>x.Limited)&&!filtered.Any(x=>x.Limited))
            filtered[0]=filtered[0] with {Limited=true};
        return filtered.ToArray();
    }

    readonly record struct Objective(
        int PrioHardGap,
        int PrioGap,
        int HardGap,
        int Gap,
        int NetScore,
        int Exams,
        int RawScore,
        int PriorityGain)
    {
        public static Objective Zero=>new(0,0,0,0,0,0,0,0);
        public Objective Add(CurvePoint pt,bool priority,int examPenalty)=>new(
            PrioHardGap+(priority?pt.HardGap:0),
            PrioGap+(priority?pt.Gap:0),
            HardGap+pt.HardGap,
            Gap+pt.Gap,
            NetScore+pt.ExtraScore-pt.Exams*examPenalty,
            Exams+pt.Exams,
            RawScore+pt.Score,
            PriorityGain+(priority?pt.ExtraScore:0));

        public static bool Better(Objective a,Objective b,string kind)
        {
            if(kind=="priority")
            {
                if(a.PrioHardGap!=b.PrioHardGap)return a.PrioHardGap<b.PrioHardGap;
                if(a.PrioGap!=b.PrioGap)return a.PrioGap<b.PrioGap;
                if(a.HardGap!=b.HardGap)return a.HardGap<b.HardGap;
                if(a.Gap!=b.Gap)return a.Gap<b.Gap;
                if(a.NetScore!=b.NetScore)return a.NetScore>b.NetScore;
                if(a.PriorityGain!=b.PriorityGain)return a.PriorityGain>b.PriorityGain;
                if(a.Exams!=b.Exams)return a.Exams<b.Exams;
                return a.RawScore>b.RawScore;
            }
            if(kind=="conservative")
            {
                if(a.HardGap!=b.HardGap)return a.HardGap<b.HardGap;
                if(a.Exams!=b.Exams)return a.Exams<b.Exams;
                if(a.Gap!=b.Gap)return a.Gap<b.Gap;
                if(a.NetScore!=b.NetScore)return a.NetScore>b.NetScore;
                return a.RawScore>b.RawScore;
            }
            // balanced
            if(a.HardGap!=b.HardGap)return a.HardGap<b.HardGap;
            if(a.Gap!=b.Gap)return a.Gap<b.Gap;
            if(a.NetScore!=b.NetScore)return a.NetScore>b.NetScore;
            if(a.Exams!=b.Exams)return a.Exams<b.Exams;
            return a.RawScore>b.RawScore;
        }
    }

    // Exact grouped-knapsack DP per independent resource tier (tier 0..3 and elephant 4).
    // P29-02: Supports 2-window cross-stage supply: StageOffset==0 members spend <= currentStock,
    // StageOffset>0 members may additionally spend futureStock (u0 <= currentStock && u0 + u1 <= currentStock + futureStock).
    static int[] SolveTier(IReadOnlyList<int> memberIndices,MemberRequest[] members,CurvePoint[][] curves,
        int currentStock,int futureStock,string kind,CancellationToken token)
    {
        int n=memberIndices.Count;
        // Order stage-0 members first, stage-1+ members second so prefix DP enforces u0 <= currentStock exactly.
        var order=new List<int>(n);
        int stage0Count=0;
        for(int i=0;i<n;i++)if(members[memberIndices[i]].StageOffset<=0){order.Add(i);stage0Count++;}
        for(int i=0;i<n;i++)if(members[memberIndices[i]].StageOffset>0)order.Add(i);

        int totalStock=currentStock+futureStock;
        int cap=Math.Min(totalStock,memberIndices.Sum(idx=>curves[idx][^1].Exams));
        int examPenalty=kind=="balanced"?2:0;

        var dp=new Objective?[n+1,cap+1];
        var pick=new int[n+1,cap+1];
        dp[0,0]=Objective.Zero;

        for(int pos=0;pos<n;pos++)
        {
            token.ThrowIfCancellationRequested();
            int origPos=order[pos];
            int mIdx=memberIndices[origPos];
            bool prio=members[mIdx].Priority;
            var curve=curves[mIdx];
            int stepCap=pos<stage0Count?Math.Min(currentStock,cap):cap;
            for(int used=0;used<=stepCap;used++)
            {
                if(dp[pos,used] is not Objective cur)continue;
                for(int c=0;c<curve.Length;c++)
                {
                    int nextUsed=used+curve[c].Exams;
                    if(nextUsed>stepCap)break;
                    var cand=cur.Add(curve[c],prio,examPenalty);
                    if(dp[pos+1,nextUsed] is not Objective exist||Objective.Better(cand,exist,kind))
                    {
                        dp[pos+1,nextUsed]=cand;
                        pick[pos+1,nextUsed]=c;
                    }
                }
            }
        }
        int bestUsed=0;
        Objective? bestObj=null;
        for(int u=0;u<=cap;u++)
        {
            if(dp[n,u] is Objective o&&(bestObj==null||Objective.Better(o,bestObj.Value,kind)))
            {
                bestObj=o;bestUsed=u;
            }
        }
        var chosen=new int[n];
        int rem=bestUsed;
        for(int pos=n-1;pos>=0;pos--)
        {
            int c=pick[pos+1,rem];
            token.ThrowIfCancellationRequested();
            int origPos=order[pos];
            chosen[origPos]=c;
            rem-=curves[memberIndices[origPos]][c].Exams;
        }
        return chosen;
    }

    static PlanSummary AssemblePlan(string kind,string title,Input input,int[] futureSupply,CurvePoint[][] curves,int[] chosenIdx,bool anyLimited,CancellationToken token)
    {
        int mCount=input.Members.Length;
        int[] spentStock=new int[4];
        int spentElephant=0;
        for(int i=0;i<mCount;i++)
        {
            int t=input.Members[i].Tier;
            int e=curves[i][chosenIdx[i]].Exams;
            if(t is >=0 and <=3)spentStock[t]+=e;
            else if(t==4)spentElephant+=e;
        }
        int[] remStock=Enumerable.Range(0,4).Select(t=>input.SharedStock[t]+futureSupply[t]-spentStock[t]).ToArray();
        int remEle=input.SharedElephant+futureSupply[4]-spentElephant;

        var allocs=new MemberAllocation[mCount];
        int totalExams=0,totalHardGap=0,totalGap=0,totalScore=0,totalDelta=0;

        for(int i=0;i<mCount;i++)
        {
            var m=input.Members[i];
            var basePt=curves[i][0];
            var pt=curves[i][chosenIdx[i]];
            int delta=pt.Score-basePt.Score;
            totalExams+=pt.Exams;totalHardGap+=pt.HardGap;totalGap+=pt.Gap;totalScore+=pt.Score;totalDelta+=delta;

            int oppCost=0;
            if(pt.Exams>0)
            {
                int othersBase=0;
                var others=new List<int>();
                for(int j=0;j<mCount;j++)
                {
                    if(j==i||input.Members[j].Tier!=m.Tier)continue;
                    others.Add(j);
                    othersBase+=curves[j][chosenIdx[j]].Score;
                }
                if(others.Count>0)
                {
                    int curPool=m.Tier==4?input.SharedElephant:input.SharedStock[m.Tier];
                    int futPool=futureSupply[m.Tier];
                    var alt=SolveTier(others,input.Members,curves,curPool,futPool,"balanced",token);
                    int altScore=0;
                    for(int k=0;k<others.Count;k++)altScore+=curves[others[k]][alt[k]].Score;
                    oppCost=Math.Max(0,altScore-othersBase);
                }
            }

            string? unmet=null;
            if(pt.HardGap>0||pt.Gap>0)
            {
                int tierStock=(m.Tier==4?input.SharedElephant:input.SharedStock[m.Tier])+(m.StageOffset>0?futureSupply[m.Tier]:0);
                if(tierStock<m.MaxExams)unmet="当前档位共享证书不足";
                else if(m.MaxExams<MaxExamCurvePerMember)unmet="受个人考试预算上限约束";
                else unmet="范围内未达目标，请核对成长率、封顶或目标等级";
            }

            allocs[i]=new(m.ProfileId,m.Name,m.Priority,m.Tier,pt.Exams,basePt.Score,pt.Score,delta,
                pt.HardGap,pt.Gap,oppCost,unmet,pt.Waits,pt.TrainingRoute);
        }

        return new(kind,title,allocs,spentStock,spentElephant,remStock,remEle,
            totalExams,totalHardGap,totalGap,totalScore,totalDelta,anyLimited);
    }

    public static Report Calculate(Input input,CancellationToken token=default)
    {
        if(input.SharedStock==null||input.SharedStock.Length!=4||input.SharedStock.Any(v=>v is <0 or >999)||
            input.SharedElephant is <0 or >999)
            throw new ArgumentException("共享库存数量异常");
        int[] futureSupply=input.FutureSupply??[0,0,0,0,0];
        if(futureSupply.Length!=5||futureSupply.Any(v=>v is <0 or >999))
            throw new ArgumentException("预计未来补给数量异常");
        if(input.Members==null||input.Members.Length==0||input.Members.Length>30)
            throw new ArgumentException("请至少选择 1 名已定种队员参与分配");

        int n=input.Members.Length;
        var curves=new CurvePoint[n][];
        bool anyLimited=false;
        for(int i=0;i<n;i++)
        {
            token.ThrowIfCancellationRequested();
            var m=input.Members[i];
            if(input.Members.Take(i).Any(x=>x.ProfileId==m.ProfileId))
                throw new ArgumentException("同一队员不能重复参与分配");
            if(m.Tier is <0 or >4)throw new ArgumentException("队员证书档位无效");
            if(m.StageOffset is <0 or >1)throw new ArgumentException("队员补给阶段无效");
            if(m.Seed>=Space||m.Level is <1 or >=99)throw new ArgumentException($"队员「{m.Name}」未确认有效种子或已满级");
            int baseStock=m.Tier==4?input.SharedElephant:input.SharedStock[m.Tier];
            int tierStock=baseStock+(m.StageOffset>0?futureSupply[m.Tier]:0);
            curves[i]=BuildCurve(m,tierStock,token);
            if(curves[i].Any(c=>c.Limited))anyLimited=true;
        }

        PlanSummary RunStrategy(string kind,string title)
        {
            var chosen=new int[n];
            for(int tier=0;tier<=4;tier++)
            {
                var group=Enumerable.Range(0,n).Where(i=>input.Members[i].Tier==tier).ToList();
                if(group.Count==0)continue;
                int stock=tier==4?input.SharedElephant:input.SharedStock[tier];
                var res=SolveTier(group,input.Members,curves,stock,futureSupply[tier],kind,token);
                for(int k=0;k<group.Count;k++)chosen[group[k]]=res[k];
            }
            return AssemblePlan(kind,title,input,futureSupply,curves,chosen,anyLimited,token);
        }

        return new(
            RunStrategy("conservative","保守省证"),
            RunStrategy("priority","重点角色优先"),
            RunStrategy("balanced","全队综合推荐"),
            anyLimited);
    }
}
