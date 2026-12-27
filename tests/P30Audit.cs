using System.Diagnostics;
using System.Text.Json;
using EmblemGrowth;
using FEFWRNGSolver.Domain;
using static EmblemGrowth.OutfitPlanner;

static class P30Audit
{
    static void Require(bool ok,string message){if(!ok)throw new Exception(message);}
    public static void Run(){
        var d=GrowthRateMasterData.Default;
        int Job(string id)=>Enumerable.Range(0,d.ClassRoster.Length).Single(i=>d.ClassRoster[i].Id==id);
        int leda=Enumerable.Range(0,d.UnitRoster.Length).Single(i=>UnitDisplay.Get(d.UnitRoster[i].Id).Key=="U006");
        int dance=Job("JID_踊り子"),bird=Job("JID_カラドリオス"),song=Job("JID_トルバドール");
        int[] rates=[60,45,30,65,70,40,30,55,65],w=[1,4,1,4,2,1,1,1,1];
        var cfg=new Config(6,"",0,0,rates);
        var kit=new Kit([6],[],1,7,0,3,0,[],1,[bird,song]);
        var p=new Input(3,14,1266728945,2,cfg,kit,w,0,null);
        foreach(int stage in new[]{1,2}){
            var q=p with {Kit=kit with {Stage=stage}};
            Require(!ProgressRules.Eligible(q,bird),"early fame");
            q=q with {Kit=q.Kit with {Fame=8}};
            Require(ProgressRules.Eligible(q,bird)&&!ProgressRules.Eligible(q,song),"Kai 8");
            q=q with {Kit=q.Kit with {Fame=10,Route=4}};
            Require(!ProgressRules.Eligible(q,bird)&&ProgressRules.Eligible(q,song),"Leda 10");
            q=q with {Current=cfg with {Job=dance},Kit=q.Kit with {Jobs=[dance]}};
            Require(!ProgressRules.Eligible(q,dance)&&ProgressRules.Eligible(q with {Unit=leda},dance),"dancer identity");
            Require(!ProgressRules.Eligible(q with {Unit=leda,Kit=q.Kit with {Route=1}},dance),"dancer route");
        }
        var capped=new Limits(new int[9],Enumerable.Repeat(12,9).ToArray(),null,0,null);
        var many=PanelPlanner.CalculateMulti(p.Seed,[rates,rates.Reverse().ToArray()],2,20,9,w,5,capped);
        Require(many.Limited&&many.PeakStates>192&&many.FirstCut>0&&many.CutLayers>0,"beam diagnostics");
        var one=PanelPlanner.Calculate(p.Seed,rates,2,1,1,w,null,0,null);
        Require(!one.Limited&&one.CutLayers==0,"exact diagnostics");

        // Reconstruct an actual sequence of mixed level-ups, class changes and exams.
        uint seed=p.Seed;
        for(int i=0;i<9;i++){
            seed=Engine.Level(seed,i%2==0?rates:rates.Reverse().ToArray(),2).Next;
            if(i%2==1)seed=RandomLevelUp.GetNextGrowthSeed(seed);
        }
        int[][] rows=new int[4][];
        for(int i=0;i<4;i++){var step=Engine.Level(seed,rates,2);rows[i]=step.Gains;seed=step.Next;}
        var request=new ProgressRecovery.Request(p.Seed,14,23,0,30,3,cfg,1,2,rows,true,null,null,1);
        var r=JsonSerializer.SerializeToElement(ProgressRecovery.Find(request));
        Require(r.GetProperty("count").GetInt32()==1&&r.GetProperty("matches")[0].GetProperty("seed").GetUInt32()==seed,"recovery");
        Require(JsonSerializer.SerializeToElement(ProgressRecovery.Find(request with {Rows=[]})).GetProperty("count").GetInt32()==31,"ambiguous");
        // A cumulative observation must retain the true seed even with caps
        // and repeated +2 rolls. Exercise both application positions.
        int[] caps=Enumerable.Repeat(32,9).ToArray(),initial=[32,31,10,12,13,9,12,5,30];
        var high=cfg with {Rates=[200,200,60,70,50,55,45,80,95]};
        var anchor=p.Seed;
        for(int n=0;n<8;n++)anchor=RandomLevelUp.GetNextGrowthSeed(anchor);
        var panel=initial.ToArray();uint finish=anchor;
        for(int n=0;n<2;n++){
            var step=Engine.Level(finish,high.Rates,2,panel,caps);
            for(int i=0;i<9;i++)panel[i]+=step.Gains[i];
            finish=step.Next;
        }
        var pair=request with {Now=20,Min=2,Max=2,Rows=[],Current=high,Stats=initial,Caps=caps,EndLevel=22,EndStats=panel};
        foreach(bool keep in new[]{true,false}){
            var result=JsonSerializer.SerializeToElement(ProgressRecovery.Find(pair with {Keep=keep}));
            var hit=result.GetProperty("matches")[0];
            Require(result.GetProperty("level").GetInt32()==(keep?22:20)&&hit.GetProperty("seed").GetUInt32()==(keep?finish:anchor)
                &&hit.GetProperty("stats").Deserialize<int[]>()!.SequenceEqual(keep?panel:initial),"capped panel pair");
        }
        var member=new TeamOptimizer.MemberRequest("a","QA",false,0,0,3,34,p.Seed,2,cfg with {Job=13},kit with {Jobs=[13]},w,null,13);
        var basis=p with {Level=34,Current=member.Current,Kit=member.Kit};
        var score=0;seed=p.Seed;
        for(int l=34;l<47;l++){
            var step=Engine.Level(seed,Resolve(basis,13,null,l).Rates,2);
            score+=step.Gains.Zip(w,(x,y)=>x*y).Sum();seed=step.Next;
        }
        Require(TeamOptimizer.BuildCurve(member,0)[0].Score==score,"team 35/45");
        try{TeamOptimizer.Calculate(new([1,0,0,0],0,[member,member]));throw new Exception("duplicate");}catch(ArgumentException){}
        var group=Enumerable.Range(0,30).Select(i=>member with {ProfileId=i.ToString(),MaxExams=16,Levels=16,Seed=(uint)(766043+i)}).ToArray();
        var team=new TeamOptimizer.Input([80,0,0,0],0,group);
        try{TeamOptimizer.Calculate(team,new CancellationToken(true));throw new Exception("cancel");}catch(OperationCanceledException){}
        long start=GC.GetAllocatedBytesForCurrentThread();
        var watch=Stopwatch.StartNew();
        var report=TeamOptimizer.Calculate(team);
        watch.Stop();
        long alloc=GC.GetAllocatedBytesForCurrentThread()-start;
        Require(report.Balanced.TotalExams<=80,"stock");
        Console.WriteLine($"PASS P30 rules, cuts, recovery, team. 30 members {watch.ElapsedMilliseconds} ms, allocated {alloc} bytes");
    }
}