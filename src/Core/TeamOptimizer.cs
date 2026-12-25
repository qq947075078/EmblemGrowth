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
        int Swaps=0);

    public record Input(int[] SharedStock,int SharedElephant,MemberRequest[] Members);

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

    public static CurvePoint[] BuildCurve(MemberRequest m,int stockLimit)
    {
        int cap=Math.Clamp(Math.Min(m.MaxExams,stockLimit),0,MaxExamCurvePerMember);
        bool useTraining=m.Targets!=null&&m.Targets.Length==9&&m.Targets.Any(v=>v>0)&&m.Limits?.Stats!=null;
        int levels=Math.Clamp(m.Levels,1,99-m.Level);
        var points=new List<CurvePoint>();
        for(int b=0;b<=cap;b++)
        {
            if(useTraining)
            {
                var lim=m.Limits! with {Stock=null,Tier=Math.Clamp(m.Tier,0,3)};
                var basis=new OutfitPlanner.Input(m.Unit,m.Level,m.Seed,m.Floor,m.Current,m.Kit,m.Weights,b,lim);
                int[] parts=m.Parts is {Length:>0}&&m.Parts.Sum()==levels?m.Parts:Enumerable.Repeat(1,levels).ToArray();
                var rep=TrainingPlanner.Calculate(new(basis,m.Level+levels,m.Targets!,m.Hard??[],parts,m.Swaps));
                var best=rep.Best;
                int[] waits=best.Route.Select(c=>c.Wait).ToArray();
                int totalScore=best.Gains.Sum(g=>g.Zip(m.Weights,(a,w)=>a*w).Sum());
                points.Add(new(best.Exams,best.HardGap,best.Gap,totalScore,best.Extra,best.Changes,rep.Limited,waits,best.Route));
            }
            else
            {
                var lim=m.Limits!=null?m.Limits with {Stock=null,Tier=Math.Clamp(m.Tier,0,3)}:null;
                byte effFloor=m.Kit.Stage>=3?(byte)0:m.Floor;
                var rep=PanelPlanner.Calculate(m.Seed,m.Current.Rates,effFloor,levels,b,m.Weights,null,0,lim);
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
        return filtered.ToArray();
    }

    readonly record struct Objective(
        int PrioHardGap,
        int PrioGap,
        int HardGap,
        int Gap,
        int NetScore,
        int Exams,
        int RawScore)
    {
        public static Objective Zero=>new(0,0,0,0,0,0,0);
        public Objective Add(CurvePoint pt,bool priority,int examPenalty)=>new(
            PrioHardGap+(priority?pt.HardGap:0),
            PrioGap+(priority?pt.Gap:0),
            HardGap+pt.HardGap,
            Gap+pt.Gap,
            NetScore+pt.ExtraScore-pt.Exams*examPenalty,
            Exams+pt.Exams,
            RawScore+pt.Score);

        public static bool Better(Objective a,Objective b,string kind)
        {
            if(kind=="priority")
            {
                if(a.PrioHardGap!=b.PrioHardGap)return a.PrioHardGap<b.PrioHardGap;
                if(a.PrioGap!=b.PrioGap)return a.PrioGap<b.PrioGap;
                if(a.HardGap!=b.HardGap)return a.HardGap<b.HardGap;
                if(a.Gap!=b.Gap)return a.Gap<b.Gap;
                if(a.NetScore!=b.NetScore)return a.NetScore>b.NetScore;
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
    static int[] SolveTier(IReadOnlyList<int> memberIndices,MemberRequest[] members,CurvePoint[][] curves,int stock,string kind)
    {
        int n=memberIndices.Count;
        int cap=Math.Min(stock,memberIndices.Sum(idx=>curves[idx][^1].Exams));
        int examPenalty=kind=="balanced"?2:0;

        var dp=new Objective?[n+1,cap+1];
        var pick=new int[n+1,cap+1];
        dp[0,0]=Objective.Zero;

        for(int i=0;i<n;i++)
        {
            int mIdx=memberIndices[i];
            bool prio=members[mIdx].Priority;
            var curve=curves[mIdx];
            for(int used=0;used<=cap;used++)
            {
                if(dp[i,used] is not Objective cur)continue;
                for(int c=0;c<curve.Length;c++)
                {
                    int nextUsed=used+curve[c].Exams;
                    if(nextUsed>cap)break;
                    var cand=cur.Add(curve[c],prio,examPenalty);
                    if(dp[i+1,nextUsed] is not Objective exist||Objective.Better(cand,exist,kind))
                    {
                        dp[i+1,nextUsed]=cand;
                        pick[i+1,nextUsed]=c;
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
        for(int i=n-1;i>=0;i--)
        {
            int c=pick[i+1,rem];
            chosen[i]=c;
            rem-=curves[memberIndices[i]][c].Exams;
        }
        return chosen;
    }

    static PlanSummary AssemblePlan(string kind,string title,Input input,CurvePoint[][] curves,int[] chosenIdx,bool anyLimited)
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
        int[] remStock=Enumerable.Range(0,4).Select(t=>input.SharedStock[t]-spentStock[t]).ToArray();
        int remEle=input.SharedElephant-spentElephant;

        var allocs=new MemberAllocation[mCount];
        int totalExams=0,totalHardGap=0,totalGap=0,totalScore=0,totalDelta=0;

        for(int i=0;i<mCount;i++)
        {
            var m=input.Members[i];
            var basePt=curves[i][0];
            var pt=curves[i][chosenIdx[i]];
            int delta=pt.Score-basePt.Score;
            totalExams+=pt.Exams;totalHardGap+=pt.HardGap;totalGap+=pt.Gap;totalScore+=pt.Score;totalDelta+=delta;

            // Compute opportunity cost: how much extra delta teammates sharing this tier could gain
            // if this member's allocated seals were returned to the shared pool.
            int oppCost=0;
            if(pt.Exams>0)
            {
                int availExtra=(m.Tier==4?remEle:remStock[m.Tier])+pt.Exams;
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
                    int otherStock=others.Sum(j=>curves[j][chosenIdx[j]].Exams)+availExtra;
                    var alt=SolveTier(others,input.Members,curves,otherStock,"balanced");
                    int altScore=0;
                    for(int k=0;k<others.Count;k++)altScore+=curves[others[k]][alt[k]].Score;
                    oppCost=Math.Max(0,altScore-othersBase);
                }
            }

            string? unmet=null;
            if(pt.HardGap>0||pt.Gap>0)
            {
                int tierStock=m.Tier==4?input.SharedElephant:input.SharedStock[m.Tier];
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

    public static Report Calculate(Input input)
    {
        if(input.SharedStock==null||input.SharedStock.Length!=4||input.SharedStock.Any(v=>v is <0 or >999)||
            input.SharedElephant is <0 or >999)
            throw new ArgumentException("共享库存数量异常");
        if(input.Members==null||input.Members.Length==0||input.Members.Length>30)
            throw new ArgumentException("请至少选择 1 名已定种队员参与分配");

        int n=input.Members.Length;
        var curves=new CurvePoint[n][];
        bool anyLimited=false;
        for(int i=0;i<n;i++)
        {
            var m=input.Members[i];
            if(m.Tier is <0 or >4)throw new ArgumentException("队员证书档位无效");
            if(m.Seed>=Space||m.Level is <1 or >=99)throw new ArgumentException($"队员「{m.Name}」未确认有效种子或已满级");
            int tierStock=m.Tier==4?input.SharedElephant:input.SharedStock[m.Tier];
            curves[i]=BuildCurve(m,tierStock);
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
                var res=SolveTier(group,input.Members,curves,stock,kind);
                for(int k=0;k<group.Count;k++)chosen[group[k]]=res[k];
            }
            return AssemblePlan(kind,title,input,curves,chosen,anyLimited);
        }

        return new(
            RunStrategy("conservative","保守省证"),
            RunStrategy("priority","重点角色优先"),
            RunStrategy("balanced","全队综合推荐"),
            anyLimited);
    }
}
