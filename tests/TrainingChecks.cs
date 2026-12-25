using EmblemGrowth;
using FEFWRNGSolver.Domain;
using static EmblemGrowth.TrainingPlanner;

static class TrainingChecks
{
    public static void Run(Action<bool,string> check,int[] rates)
    {
        int[] start=[28,10,10,10,10,10,10,10,10];
        var m=new Limits(start,Enumerable.Repeat(99,9).ToArray(),[4,0,0,0],0,new int[9]);
        var kit=new OutfitPlanner.Kit([6],[],1,0,0,1,0,[]);
        var b=new OutfitPlanner.Input(3,14,1266728945,2,new(6,"",0,0,rates),kit,[1,4,1,4,2,1,1,1,1],8,m);
        var input=new Input(b,15,[0,11,0,11,0,0,0,0,0],[1,3],[1],0);
        var report=Calculate(input);
        check(!report.Limited&&report.Budget==4&&report.Best.HardGap==1&&report.Extra?.Exams==6,"stock deficit");
        var full=input with {Basis=b with {Limits=m with {Stock=[8,0,0,0]}}};
        var exact=Calculate(full);
        check(exact.Best is {HardGap:0,Exams:6,Gap:0}&&exact.Extra==null,"six not eight");
        check(exact.Best.First.Exam&&exact.Best.First.Next==1805194780,"exam first seed");
        check(exact.Direct.End.SequenceEqual(exact.Free.End)&&m.Stats![1]==10&&m.Stock![0]==4,"no mutation");
        void Reject(Input x){
            try{if(x.Route==null)Calculate(x);else Replay(x);check(false,"invalid training accepted");}
            catch(ArgumentException){check(true,"invalid training rejected");}
        }
        Reject(input with {Parts=[0,1]});Reject(input with {EndLevel=100});Reject(input with {Hard=[9]});
        Reject(input with {Route=[new(6,"",5)]});Reject(input with {Route=[new(12,"",0)]});
        Reject(input with {EndLevel=16,Parts=[2],Route=[new(6,"",0),new(6,"",1)]});
        var mixed=b with {Kit=kit with {Jobs=[6,12,13]}};
        Reject(input with {Basis=mixed,Route=[new(12,"",0)]});
        Reject(input with {Basis=mixed,EndLevel=16,Parts=[2],Swaps=2,Route=[new(6,"",0),new(12,"",0)]});
        var rng=new Random(804);
        int[][] segments=[[1],[2],[1,1],[1,2],[2,1],[1,1,1]];
        for(int i=0;i<48;i++){
            var parts=segments[i%segments.Length];
            var p=new Input(mixed with {Seed=(uint)rng.Next(),Tickets=rng.Next(4),
              Limits=m with {Caps=start.Select(n=>n+rng.Next(1,5)).ToArray()}},
              14+parts.Sum(),start.Select(n=>n+rng.Next(0,5)).ToArray(),[i%9,(i+2)%9],parts,rng.Next(4));
            var actual=Calculate(p);
            var expected=Enumerate(p);
            check(!actual.Limited&&Rank(actual.Best)==expected.best&&Rank(actual.Free)==expected.free,"exhaustive target "+i);
            var replay=Replay(p with {Route=actual.Best.Route});
            check(replay.End.SequenceEqual(actual.Best.End)&&replay.Exams<=actual.Budget&&replay.Changes<=p.Swaps,"replay "+i);
        }
        var watch=System.Diagnostics.Stopwatch.StartNew();
        var stress=new Input(mixed with {Level=1,Tickets=40,Limits=m with {Stock=[40,0,0,0]},
          Kit=kit with {Jobs=[6,12,13,14,19,20,21,22,23,24],Mounts=[new("RID_ロシナン",5)]}},
          99,Enumerable.Repeat(65,9).ToArray(),[1,3],Enumerable.Repeat(1,98).ToArray(),20);
        var longResult=Calculate(stress);
        check(longResult.Limited&&longResult.Best.Exams<=40&&longResult.Best.Changes<=20&&
          Rank(longResult.Best).CompareTo(Rank(longResult.Direct))<=0,"beam bounded");
        check(Replay(stress with {Route=longResult.Best.Route}).End.SequenceEqual(longResult.Best.End),"long trace");
        Console.WriteLine($"P8 48 exhaustive comparisons; 98 levels / 40 exams / {longResult.Configurations} outfits: {watch.ElapsedMilliseconds} ms");
    }
    static (int,int,int,int,int) Rank(Result r)=>(r.HardGap,r.Gap,r.Exams,r.Changes,-r.Extra);
    // Enumerate complete schedules directly, without planner caches or dominance.
    static ((int,int,int,int,int) best,(int,int,int,int,int) free) Enumerate(Input p)
    {
        var b=p.Basis;
        var data=GrowthRateMasterData.Default;
        var initial=b.Limits!.Stats!;
        var rates=b.Kit.Jobs.ToDictionary(j=>j,j=>j==6?b.Current.Rates:
            Engine.ToScreen(data.Calculate(new(data.UnitRoster[b.Unit].Id,data.ClassRoster[j].Id))).Select(v=>(int)v).ToArray());
        var best=(int.MaxValue,0,0,0,0);var free=best;
        void Walk(int part,uint seed,int prev,int[] panel,int spent,int changes){
            if(part==p.Parts.Length){
                var diff=panel.Select((v,i)=>Math.Max(0,p.Targets[i]-v)).ToArray();
                int extra=panel.Select((v,i)=>Math.Max(0,v-Math.Max(initial[i],p.Targets[i]))*b.Weights[i]).Sum();
                var rank=(p.Hard.Sum(i=>diff[i]),diff.Sum(),spent,changes,-extra);
                if(rank.CompareTo(best)<0)best=rank;
                if(spent==0&&rank.CompareTo(free)<0)free=rank;
                return;
            }
            for(int wait=0;spent+wait<=b.Tickets;wait++){
                foreach(int job in b.Kit.Jobs){
                    int swaps=changes+(job==prev?0:1);
                    if(swaps>p.Swaps)continue;
                    var copy=panel.ToArray();var cur=seed;
                    for(int l=0;l<p.Parts[part];l++){
                        var step=Engine.Level(cur,rates[job],b.Floor,copy,b.Limits.Caps);
                        for(int stat=0;stat<9;stat++)copy[stat]+=step.Gains[stat];
                        cur=step.Next;
                    }
                    Walk(part+1,cur,job,copy,spent+wait,swaps);
                }
                seed=Engine.Level(seed,b.Current.Rates,b.Floor).Next;
            }
        }
        Walk(0,b.Seed,b.Current.Job,initial,0,0);
        return (best,free);
    }
}
