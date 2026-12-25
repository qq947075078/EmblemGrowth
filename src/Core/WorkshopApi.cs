using System.Text.Json;
using FEFWRNGSolver.Domain;

namespace EmblemGrowth;

public static class WorkshopApi
{
    public static object Catalog(string license){
        var data=GrowthRateMasterData.Default;
        return new {
            units=data.UnitRoster.Select(u=>{
                var display=UnitDisplay.Get(u.Id);
                return new {display.Name,portrait=display.Key,footOnly=OutfitPlanner.FootOnly(u),u.HasPrePartThreeGuarantee,female=u.Gender==UnitGender.Female};
            }),
            jobs=data.ClassRoster.Select(j=>new {
                name=JobDisplay.Name(j.Id),certificate=OutfitPlanner.Certificate(j),tier=JobDisplay.Tier(j),j.FemaleOnly,
                mountType=JobDisplay.Category(j.AllowedAnimalType),
                animals=data.GetAnimalsFor(j).Select(a=>new {name=JobDisplay.Mount(a.Id),a.Id})
            }),
            license
        };
    }
    public static object Setup(JsonElement p){
        var d=GrowthRateMasterData.Default;
        var unit=d.UnitRoster[p.GetProperty("unit").GetInt32()];
        var job=d.ClassRoster[p.GetProperty("job").GetInt32()];
        var id=p.GetProperty("animal").GetString();
        if(!job.IsAvailableTo(unit))
            throw new ArgumentException($"{JobDisplay.Name(job.Id)}仅限女性角色选择");
        if(!string.IsNullOrEmpty(id) && (!d.Animals.TryGetValue(id,out var mount) || !job.CanDeploy(mount)))
            throw new ArgumentException($"{JobDisplay.Name(job.Id)}无法配备该坐骑，请重新选择");
        var setup=new UnitGrowthSetup(unit.Id,job.Id,string.IsNullOrEmpty(id)?null:new AssignedAnimal(id,p.GetProperty("bond").GetInt32()),
            (GrowthSkillBonus)p.GetProperty("bonus").GetInt32());
        return Engine.ToScreen(d.Calculate(setup));
    }

    public static Observations Input(JsonElement p) => new(
        p.GetProperty("rates").Deserialize<int[]>()!,
        p.GetProperty("rows").Deserialize<int[][]>()!,
        p.GetProperty("floor").GetByte());

    public static object Training(JsonElement p)
    {
        var input=p.Deserialize<TrainingPlanner.Input>(new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
        return input.Route==null?TrainingPlanner.Calculate(input):TrainingPlanner.Replay(input);
    }

    public static object Manual(JsonElement p)=>ManualPlanner.Simulate(
        p.Deserialize<ManualPlanner.Input>(new JsonSerializerOptions(JsonSerializerDefaults.Web))!);

    public static object OcrBatch(JsonElement p)=>ScreenshotRecognizer.AnalyzeBatch(
        p.Deserialize<ScreenshotRecognizer.BatchInput>(new JsonSerializerOptions(JsonSerializerDefaults.Web))!);

    public static object TeamOptimize(JsonElement p)=>TeamOptimizer.Calculate(
        p.Deserialize<TeamOptimizer.Input>(new JsonSerializerOptions(JsonSerializerDefaults.Web))!);

    public static object Outfits(JsonElement p)=>OutfitPlanner.Calculate(
        p.Deserialize<OutfitPlanner.Input>(new JsonSerializerOptions(JsonSerializerDefaults.Web))!);

    public static object Goals(JsonElement p)
    {
        var input=p.Deserialize<GoalPlanner.Input>(new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
        return input.Waits==null?GoalPlanner.Calculate(input):GoalPlanner.Replay(input);
    }

    public static object Routes(JsonElement p)
    {
        uint seed=p.GetProperty("seed").GetUInt32();
        int[] rates=p.GetProperty("rates").Deserialize<int[]>()!;
        byte floor=p.GetProperty("floor").GetByte();
        int levels=p.GetProperty("levels").GetInt32();
        int[] weights=p.GetProperty("weights").Deserialize<int[]>()!;
        int tickets=p.GetProperty("tickets").GetInt32();
        int[]? other=p.TryGetProperty("alternate",out var alt) && alt.ValueKind==JsonValueKind.Array
            ?alt.Deserialize<int[]>():null;
        int swaps=p.TryGetProperty("swaps",out var sc)?sc.GetInt32():0;
        var limits=p.TryGetProperty("limits",out var m)?m.Deserialize<Limits>(new JsonSerializerOptions(JsonSerializerDefaults.Web)):null;
        if(p.TryGetProperty("op",out var op) && op.GetString()=="align")
            return PanelPlanner.Align(seed,rates,floor,p.GetProperty("observed").Deserialize<int[]>()!,
                tickets,other,swaps,limits);
        if(p.TryGetProperty("swapMode",out var smEl) && smEl.ValueKind==JsonValueKind.String)
        {
            var mode=smEl.GetString();
            if(mode is "kit" or "all")
            {
                var web=new JsonSerializerOptions(JsonSerializerDefaults.Web);
                int unitIdx=p.GetProperty("unit").GetInt32();
                int level=p.TryGetProperty("level",out var lvEl)?lvEl.GetInt32():1;
                var curCfg=p.GetProperty("current").Deserialize<OutfitPlanner.Config>(web)!;
                var kit=p.TryGetProperty("kit",out var kitEl) && kitEl.ValueKind==JsonValueKind.Object
                    ?kitEl.Deserialize<OutfitPlanner.Kit>(web):null;
                var pool=BuildPlanPool(unitIdx,level,curCfg,kit,mode=="all");
                var report=PanelPlanner.CalculateMulti(seed,pool.Select(c=>c.Rates).ToArray(),floor,levels,tickets,weights,swaps,limits);
                return new {report.Route,report.Baseline,report.Limited,report.Budget,pool};
            }
        }
        return PanelPlanner.Calculate(seed,rates,floor,levels,tickets,weights,other,swaps,limits);
    }

    static OutfitPlanner.Config[] BuildPlanPool(int unitIdx,int level,OutfitPlanner.Config cur,OutfitPlanner.Kit? kit,bool includeAll)
    {
        var data=GrowthRateMasterData.Default;
        var unit=data.UnitRoster[unitIdx];
        bool footOnly=OutfitPlanner.FootOnly(unit);
        var list=new List<OutfitPlanner.Config>{cur};
        var seen=new HashSet<string>{$"{cur.Job}|{cur.Animal}|{cur.Bond}|{cur.Bonus}"};
        var mounts=kit?.Mounts??[];
        IEnumerable<int> jobIndices;
        if(includeAll)
        {
            jobIndices=Enumerable.Range(0,data.ClassRoster.Length);
        }
        else if(kit?.Jobs!=null && kit.Jobs.Length>0)
        {
            jobIndices=kit.Jobs;
        }
        else
        {
            jobIndices=[cur.Job];
        }
        foreach(int j in jobIndices)
        {
            if(j<0 || j>=data.ClassRoster.Length)continue;
            var cls=data.ClassRoster[j];
            if(!cls.IsAvailableTo(unit))continue;
            if(footOnly && cls.AllowedAnimalType!=null)continue;
            var classAnimals=data.GetAnimalsFor(cls).ToArray();
            var candidateMounts=new List<(string Id,int Bond)>{("",0)};
            if(classAnimals.Length>0)
            {
                foreach(var owned in mounts)
                {
                    if(classAnimals.Any(a=>a.Id==owned.Id))candidateMounts.Add((owned.Id,owned.Bond));
                }
            }
            foreach(var (mId,bond) in candidateMounts)
            {
                int bonus=cls.Id=="JID_戦車兵"?(level>=45?2:level>=35?1:0):cls.Id=="JID_戦象兵"&&level>=45?3:0;
                string key=$"{j}|{mId}|{bond}|{bonus}";
                if(!seen.Add(key))continue;
                var setup=new UnitGrowthSetup(unit.Id,cls.Id,string.IsNullOrEmpty(mId)?null:new AssignedAnimal(mId,bond),(GrowthSkillBonus)bonus);
                var calcRates=Engine.ToScreen(data.Calculate(setup)).Select(x=>(int)x).ToArray();
                list.Add(new OutfitPlanner.Config(j,mId,bond,bonus,calcRates));
            }
        }
        return list.ToArray();
    }
}
