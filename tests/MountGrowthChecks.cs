using System.Text.Json;
using EmblemGrowth;
using FEFWRNGSolver.Domain;
using static EmblemGrowth.OutfitPlanner;

static class MountGrowthChecks
{
    public static void Run(Action<bool,string> check)
    {
        var data=GrowthRateMasterData.Default;
        int Unit(string key)=>Array.FindIndex(data.UnitRoster.ToArray(),u=>UnitDisplay.Get(u.Id).Key==key);
        int hero=Unit("U004"),io=Unit("U038"),alex=Unit("U041");
        const string horse="RID_ロシナン",peg="RID_ブーケパラス";
        int JobFor(string id)=>Array.FindIndex(data.ClassRoster.ToArray(),j=>j.CanDeploy(data.Animals[id]));
        int wagon=Array.FindIndex(data.ClassRoster.ToArray(),j=>j.Id=="JID_戦車兵");
        var web=new JsonSerializerOptions(JsonSerializerDefaults.Web);
        JsonElement Json(object obj)=>JsonSerializer.SerializeToElement(obj,web);
        int[] Setup(int unit,int job,string animal,int route=2,int stage=1,int bond=5)=>
            Json(WorkshopApi.Setup(Json(new{unit,job,animal,bond,bonus=0,stage,route}))).Deserialize<int[]>()!;
        var plain=Setup(hero,wagon,"");
        var mounted=Setup(hero,wagon,horse,1);
        check(!plain.SequenceEqual(mounted),"P36 control mount changes growth");
        foreach(int route in new[]{2,3,4})
            check(Setup(hero,wagon,horse,route).SequenceEqual(plain),"P36 part 1 suppress extra growth "+route);
        foreach(var (route,stage) in new[]{(0,1),(2,0),(2,2),(3,3),(4,4),(2,5)})
            check(Setup(hero,wagon,horse,route,stage).SequenceEqual(mounted),"P36 preserve growth "+(route,stage));
        foreach(var (unit,id) in new[]{(io,horse),(alex,peg)}){
            int job=JobFor(id);
            string other=data.GetAnimalsFor(data.ClassRoster[job]).First(a=>a.Id!=id).Id;
            var allowed=Setup(unit,job,id);
            check(allowed.SequenceEqual(Setup(unit,job,id,1))&&!allowed.SequenceEqual(Setup(unit,job,"")),
                "P36 matching personal mount "+id);
            check(Setup(unit,job,other).SequenceEqual(Setup(unit,job,"")),"P36 no sibling exception "+id);
        }
        var jobs=Json(WorkshopApi.Catalog("")).GetProperty("jobs");
        var animal=jobs[wagon].GetProperty("animals").EnumerateArray().Single(a=>a.GetProperty("id").GetString()==horse);
        var deltas=animal.GetProperty("deltas");
        check(animal.GetProperty("firstPartOwner").GetString()=="U038"&&deltas.GetArrayLength()==6&&
            Enumerable.Range(0,6).All(b=>Setup(hero,wagon,horse,1,1,b).Zip(plain,(x,y)=>x-y)
                .SequenceEqual(deltas[b].Deserialize<int[]>()!)),"P36 six bonds with class multiplier in display order");

        // Pick a seed where a stale mount would visibly change both predictions.
        uint seed=(uint)Enumerable.Range(1,10000).First(n=>{
            bool Better(uint s)=>Engine.Level(s,mounted,2).Gains.Sum()>Engine.Level(s,plain,2).Gains.Sum();
            return Better((uint)n)&&Better(RandomLevelUp.GetNextGrowthSeed((uint)n));
        });
        var k=new Kit([wagon],[new(horse,5)],1,7,0,2,0,[],2);
        var limits=new Limits(new int[9],Enumerable.Repeat(99,9).ToArray(),null,0,new int[9]);
        var p=new Input(hero,26,seed,2,new(wagon,horse,5,0,mounted),k,Enumerable.Repeat(1,9).ToArray(),0,limits);
        var row=Calculate(p).Rows.Single();
        check(row.Active&&row.Config.Animal==""&&row.Config.Rates.SequenceEqual(plain),"P36 active class retained");
        check(WorkshopApi.BuildPlanPool(p,true).All(c=>c.Animal==""),"P36 all jobs pool");
        var custom=mounted.ToArray(); custom[1]+=3;
        var effective=MountGrowth.Effective(hero,k,p.Current with {Rates=custom});
        check(effective.Rates[1]==plain[1]+3&&MountGrowth.Effective(hero,k,effective)==effective,"P36 custom rates once");

        var manual=ManualPlanner.Simulate(new(hero,26,seed,2,p.Current,k,p.Weights,0,limits,2,
            Gear:[new(wagon,horse,5),null],CompareIndex:0,IncludeUnowned:true));
        check(manual.Changes==0&&manual.TotalGains.SequenceEqual(row.Total)&&
            manual.Comparisons!.All(x=>x.Config.Animal==""),"P36 manual replay and comparisons");
        var training=new TrainingPlanner.Input(p,28,new int[9],[],[1,1],0);
        var replay=TrainingPlanner.Replay(training with {Route=[new(wagon,horse,0),new(wagon,horse,0)]});
        check(replay.End.SequenceEqual(row.Total)&&replay.Changes==0&&
            TrainingPlanner.Calculate(training).Best.End.SequenceEqual(row.Total),"P36 training and old route");
        var member=new TeamOptimizer.MemberRequest("p","test",false,0,0,hero,26,seed,2,p.Current,k,p.Weights,limits,2);
        check(TeamOptimizer.BuildCurve(member,0).Single().Score==row.Score,"P36 team");
        var found=Json(ProgressRecovery.Find(new(seed,26,26,0,0,hero,p.Current,1,2,[row.First.Gains],false,null,null,2)));
        check(found.GetProperty("count").GetInt32()==1&&found.GetProperty("config").GetProperty("animal").GetString()=="",
            "P36 progress recovery");
        var timeline=Json(TimelinePlanner.Calculate(new(p,28,false,[new(27,2,7,[])],OwnedOnly:true))).GetProperty("rows");
        check(timeline[0].GetProperty("config").GetProperty("animal").GetString()==""&&
            timeline[1].GetProperty("config").GetProperty("animal").GetString()==horse,"P36 restore after part 1");
        check(k.Mounts.Single().Id==horse&&p.Current.Animal==horse&&mounted.SequenceEqual(Setup(hero,wagon,horse,1)),
            "P36 saved gear untouched");
    }
}
