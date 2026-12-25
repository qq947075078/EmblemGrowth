using EmblemGrowth;

static class TeamChecks
{
    public static void Run(Action<bool,string> check,int[] rates)
    {
        var cur=new OutfitPlanner.Config(6,"",0,0,rates);
        var kit=new OutfitPlanner.Kit([6],[],1,5,0,3,0,[]);
        var weights=new int[]{1,4,1,4,2,1,1,1,1};
        var lim=new Limits([28,10,10,10,10,10,10,10,10],[99,99,99,99,99,99,99,99,99],null,0,new int[9]);

        // 1. Small-scale independent brute-force optimality verification (3 members sharing tier-0 stock=5)
        var members=new[]{
            new TeamOptimizer.MemberRequest("p1","迪托A",true,0,4,3,14,1266728945,2,cur,kit,weights,lim,2),
            new TeamOptimizer.MemberRequest("p2","迪托B",false,0,4,3,14,766043,2,cur,kit,weights,lim,2),
            new TeamOptimizer.MemberRequest("p3","迪托C",false,0,4,3,14,1805194780,2,cur,kit,weights,lim,2)
        };
        var rep=TeamOptimizer.Calculate(new([5,2,0,0],1,members));
        var curves=members.Select(m=>TeamOptimizer.BuildCurve(m,5)).ToArray();

        // Independent brute force over all combinations summing to <= 5
        int bfBestNet=int.MinValue,bfBestRaw=int.MinValue,bfBestExams=int.MaxValue;
        int bfPrioScore=int.MinValue,bfPrioNet=int.MinValue;
        foreach(var c0 in curves[0])
        foreach(var c1 in curves[1])
        foreach(var c2 in curves[2])
        {
            int ex=c0.Exams+c1.Exams+c2.Exams;
            if(ex>5)continue;
            int raw=c0.Score+c1.Score+c2.Score;
            int net=raw-2*ex;
            if(net>bfBestNet||(net==bfBestNet&&(ex<bfBestExams||(ex==bfBestExams&&raw>bfBestRaw))))
            {
                bfBestNet=net;bfBestExams=ex;bfBestRaw=raw;
            }
            if(c0.Score>bfPrioScore||(c0.Score==bfPrioScore&&raw>bfPrioNet))
            {
                bfPrioScore=c0.Score;bfPrioNet=raw;
            }
        }
        int optNet=rep.Balanced.TotalScore-2*rep.Balanced.TotalExams;
        check(optNet==bfBestNet&&rep.Balanced.TotalExams==bfBestExams,"p12 balanced matches brute force");
        check(rep.Balanced.SpentStock[0]<=5&&rep.Balanced.RemainingStock[0]==5-rep.Balanced.SpentStock[0],"p12 stock conservation");
        check(rep.Conservative.TotalExams<=rep.Balanced.TotalExams,"p12 conservative spends <= balanced");
        check(rep.Priority.Allocations[0].Score>=rep.Balanced.Allocations[0].Score,"p12 priority favors locked member");

        // 2. Hard-target priority + multi-tier independence (tier 0 + tier 1 + elephant tier 4)
        var multiMembers=new[]{
            // Needs 6 tier-0 exams to hit hard target STR=11 & SPD=11 at Lv.15
            new TeamOptimizer.MemberRequest("h1","必达A",true,0,8,3,14,1266728945,2,cur,kit,weights,lim,1,
                [0,11,0,11,0,0,0,0,0],[1,3],[1],0),
            // Separate tier 1
            new TeamOptimizer.MemberRequest("h2","中阶B",false,1,3,3,14,766043,2,cur,kit,weights,lim,2),
            // Separate elephant tier 4
            new TeamOptimizer.MemberRequest("h3","战象C",false,4,2,3,14,1805194780,2,cur,kit,weights,lim,2)
        };
        var repMulti=TeamOptimizer.Calculate(new([6,2,0,0],1,multiMembers));
        check(repMulti.Balanced.Allocations[0].HardGap==0&&repMulti.Balanced.Allocations[0].AllocatedExams==6,"p12 hard target met with 6 tier-0 seals");
        check(repMulti.Balanced.SpentStock[0]==6&&repMulti.Balanced.RemainingStock[0]==0,"p12 tier-0 exact spend");
        check(repMulti.Balanced.SpentStock[1]<=2&&repMulti.Balanced.RemainingStock[1]>=0,"p12 tier-1 respects stock=2");
        check(repMulti.Balanced.SpentElephant<=1&&repMulti.Balanced.RemainingElephant>=0,"p12 elephant respects stock=1");

        // 3. Insufficient stock yields explicit UnmetReason without ever exceeding stock!
        var shortRep=TeamOptimizer.Calculate(new([3,0,0,0],0,[multiMembers[0]]));
        check(shortRep.Balanced.Allocations[0].HardGap>0&&shortRep.Balanced.Allocations[0].UnmetReason!=null,"p12 insufficient stock unmet reason");
        check(shortRep.Balanced.SpentStock[0]<=3&&shortRep.Balanced.RemainingStock[0]>=0,"p12 never overspends stock");
    }
}
