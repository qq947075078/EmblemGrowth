using System.Text.Json;
using FEFWRNGSolver.Domain;

namespace EmblemGrowth;

public static class WorkshopApi
{
    public static object Catalog(string license){
        var data=GrowthRateMasterData.Default;
        return new {
            quests=ProgressRules.Quests,
            units=data.UnitRoster.Select(u=>{
                var display=UnitDisplay.Get(u.Id);
                return new {display.Name,portrait=display.Key,footOnly=OutfitPlanner.FootOnly(u),u.HasPrePartThreeGuarantee,female=u.Gender==UnitGender.Female};
            }),
            jobs=data.ClassRoster.Select(j=>new {
                code=j.Id,icon=JobDisplay.Icon(j.Id),gate=ProgressRules.Rule(j.Id),name=JobDisplay.Name(j.Id),certificate=OutfitPlanner.Certificate(j),tier=JobDisplay.Tier(j),j.FemaleOnly,
                mountType=JobDisplay.Category(j.AllowedAnimalType),
                animals=data.GetAnimalsFor(j).Select(a=>new {
                    name=JobDisplay.Mount(a.Id),a.Id,firstPartOwner=MountGrowth.FirstPartOwner(a.Id),
                    deltas=Enumerable.Range(0,6).Select(b=>MountGrowth.Delta(j,a,b)).ToArray()
                })
            }),
            license
        };
    }
    public static object Timeline(JsonElement p,CancellationToken token=default)=>TimelinePlanner.Calculate(
        p.Deserialize<TimelinePlanner.Request>(new JsonSerializerOptions(JsonSerializerDefaults.Web))!,token);
    public static object SyncProgress(JsonElement p)=>ProgressRecovery.Find(
        p.Deserialize<ProgressRecovery.Request>(new JsonSerializerOptions(JsonSerializerDefaults.Web))!);
    public static object Setup(JsonElement p){
        var d=GrowthRateMasterData.Default;
        int unitIndex=p.GetProperty("unit").GetInt32();
        var unit=d.UnitRoster[unitIndex];
        var job=d.ClassRoster[p.GetProperty("job").GetInt32()];
        var id=p.GetProperty("animal").GetString();
        if(!job.IsAvailableTo(unit))
            throw new ArgumentException($"{JobDisplay.Name(job.Id)}仅限女性角色选择");
        if(OutfitPlanner.FootOnly(unit)&&job.AllowedAnimalType!=null)
            throw new ArgumentException("该角色仅支持步行职业");
        if(!string.IsNullOrEmpty(id) && (!d.Animals.TryGetValue(id,out var mount) || !job.CanDeploy(mount)))
            throw new ArgumentException($"{JobDisplay.Name(job.Id)}无法配备该坐骑，请重新选择");
        int stage=p.TryGetProperty("stage",out var st)?st.GetInt32():0;
        int route=p.TryGetProperty("route",out var rt)?rt.GetInt32():0;
        int bond=string.IsNullOrEmpty(id)?0:p.GetProperty("bond").GetInt32();
        if(stage is <0 or >5||route is <0 or >4||bond is <0 or >5)
            throw new ArgumentException("请核对篇章、主角路线与友好度");
        var setup=new UnitGrowthSetup(unit.Id,job.Id,string.IsNullOrEmpty(id)||!MountGrowth.Applies(unitIndex,stage,route,id)?null:new AssignedAnimal(id,bond),
            (GrowthSkillBonus)p.GetProperty("bonus").GetInt32());
        return Engine.ToScreen(d.Calculate(setup));
    }

    public static Observations Input(JsonElement p) => new(
        p.GetProperty("rates").Deserialize<int[]>()!,
        p.GetProperty("rows").Deserialize<int[][]>()!,
        p.GetProperty("floor").GetByte());

    public static object Training(JsonElement p,CancellationToken token=default)
    {
        var input=p.Deserialize<TrainingPlanner.Input>(new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
        return input.Route==null?TrainingPlanner.Calculate(input,token):TrainingPlanner.Replay(input);
    }

    public static object Manual(JsonElement p)=>ManualPlanner.Simulate(
        p.Deserialize<ManualPlanner.Input>(new JsonSerializerOptions(JsonSerializerDefaults.Web))!);

    public static object OcrBatch(JsonElement p)=>ScreenshotRecognizer.AnalyzeBatch(
        p.Deserialize<ScreenshotRecognizer.BatchInput>(new JsonSerializerOptions(JsonSerializerDefaults.Web))!);

    public static object OcrStatus(JsonElement p)=>ScreenshotRecognizer.AnalyzeStatusPanel(
        p.Deserialize<ScreenshotRecognizer.StatusPanelInput>(new JsonSerializerOptions(JsonSerializerDefaults.Web))!);

    public static object TeamOptimize(JsonElement p,CancellationToken token=default)=>TeamOptimizer.Calculate(
        p.Deserialize<TeamOptimizer.Input>(new JsonSerializerOptions(JsonSerializerDefaults.Web))!,token);

    public static object Outfits(JsonElement p)=>OutfitPlanner.Calculate(
        p.Deserialize<OutfitPlanner.Input>(new JsonSerializerOptions(JsonSerializerDefaults.Web))!);

    public static object Goals(JsonElement p)
    {
        var input=p.Deserialize<GoalPlanner.Input>(new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
        return input.Waits==null?GoalPlanner.Calculate(input):GoalPlanner.Replay(input);
    }

    public static object Routes(JsonElement p,CancellationToken token=default)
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
            if(mode is "kit" or "all" or "free")
            {
                var web=new JsonSerializerOptions(JsonSerializerDefaults.Web);
                int unitIdx=p.GetProperty("unit").GetInt32();
                int level=p.TryGetProperty("level",out var lvEl)?lvEl.GetInt32():1;
                var curCfg=p.GetProperty("current").Deserialize<OutfitPlanner.Config>(web)??throw new ArgumentException("缺少当前职业配置");
                var kit=p.TryGetProperty("kit",out var kitEl) && kitEl.ValueKind==JsonValueKind.Object
                    ?kitEl.Deserialize<OutfitPlanner.Kit>(web):null;
                if(unitIdx<0||unitIdx>=GrowthRateMasterData.Default.UnitRoster.Length||level<1||level>=99||
                    levels<1||levels>99-level||kit?.Stage is <0 or >5)
                    throw new ArgumentException("请检查角色、篇章与规划等级");
                var activeKit=kit??new OutfitPlanner.Kit([curCfg.Job],[],0,0,0,levels,0,[]);
                var input=new OutfitPlanner.Input(unitIdx,level,seed,activeKit.Stage>=3?(byte)0:floor,curCfg,activeKit,weights,tickets,limits);
                if(mode=="free"){
                    var scope=p.GetProperty("scope").GetString();
                    if(scope is not ("current" or "kit" or "all"))throw new ArgumentException("请选择职业范围");
                    var data=GrowthRateMasterData.Default;
                    if(curCfg?.Rates?.Length!=9||curCfg.Animal==null||curCfg.Bonus is <0 or >3||
                       curCfg.Rates.Any(r=>r is <0 or >200)||curCfg.Bond is <0 or >5||
                       activeKit.Jobs==null||activeKit.Jobs.Length>data.ClassRoster.Length||
                       activeKit.Mounts==null||activeKit.Mounts.Length>data.Animals.Count||
                       activeKit.Mounts.Any(m=>m?.Id==null||!data.Animals.ContainsKey(m.Id)||m.Bond is <0 or >5)||
                       activeKit.Mounts.Select(m=>m.Id).Distinct().Count()!=activeKit.Mounts.Length||
                       weights?.Length!=9||!weights.Any(w=>w>0))
                        throw new ArgumentException("请核对当前职业、坐骑和非零权重");
                    var options=BuildPlanPool(input,scope=="all");
                    if(scope=="current")options=[options[0]];
                    if(p.TryGetProperty("refine",out var refine)&&refine.GetBoolean())
                        return FreePlanner.Refine(input,options,p.GetProperty("room").Deserialize<int[]>()!,
                            p.GetProperty("horizon").GetInt32(),levels,p.TryGetProperty("deep",out var deep)&&deep.GetBoolean(),
                            p.TryGetProperty("cursor",out var cursor)?cursor.GetString():null,token);
                    return FreePlanner.Scan(input,options,
                        p.GetProperty("room").Deserialize<int[]>()!,p.GetProperty("scan").GetInt32(),
                        p.GetProperty("previous").GetInt32(),token);
                }
                var pool=BuildPlanPool(input,mode=="all");
                // Reuse a rate table between skill thresholds. Exams do not advance character level.
                int[][] bandRates=pool.Select(c=>c.Rates).ToArray();
                var bands=new int[levels][][];
                for(int i=0;i<levels;i++){
                    if(i>0&&level+i is 35 or 45)
                        bandRates=pool.Select(c=>ResolveAt(input,c,level+i).Rates).ToArray();
                    bands[i]=bandRates;
                }
                var report=PanelPlanner.CalculateMulti(seed,bands[0],input.Floor,levels,tickets,weights,swaps,limits,bands,token);
                var first=report.Route.Steps[0];
                var afterFirst=first.Exam?null:ResolveAt(input,pool[first.ChoiceIndex],level+1);
                return new {report.Route,report.Baseline,report.Limited,report.Budget,report.FirstCut,report.CutLayers,report.PeakStates,pool,afterFirst};
            }
        }
        return PanelPlanner.Calculate(seed,rates,floor,levels,tickets,weights,other,swaps,limits,token);
    }

    static OutfitPlanner.Config ResolveAt(OutfitPlanner.Input p,OutfitPlanner.Config c,int level)=>
        OutfitPlanner.Resolve(p,c.Job,string.IsNullOrEmpty(c.Animal)?null:new(c.Animal,c.Bond),level);

    internal static OutfitPlanner.Config[] BuildPlanPool(OutfitPlanner.Input p,bool includeAll,bool smart=false)
    {
        var data=GrowthRateMasterData.Default;
        var unit=data.UnitRoster[p.Unit];
        var cur=p.Current;
        bool Legal(int job)=>job>=0&&job<data.ClassRoster.Length&&
            OutfitPlanner.Allowed(unit,data.ClassRoster[job],p.Kit.Stage);
        if(!Legal(cur.Job)||!ProgressRules.Eligible(p,cur.Job))throw new ArgumentException("当前职业不符合角色或篇章限制，请核对配装进度");
        if(cur.Animal!=""&&(!data.Animals.TryGetValue(cur.Animal,out var animalData)||
            !data.ClassRoster[cur.Job].CanDeploy(animalData)||cur.Bond is <0 or >5))
            throw new ArgumentException("当前职业与坐骑不匹配");
        cur=MountGrowth.Effective(p.Unit,p.Kit,cur);
        var list=new List<OutfitPlanner.Config>{ResolveAt(p,cur,p.Level)};
        var seen=new HashSet<(int,string,int)>{(cur.Job,cur.Animal,cur.Animal==""?0:cur.Bond)};
        IEnumerable<int> jobs=includeAll?Enumerable.Range(0,data.ClassRoster.Length):p.Kit.Jobs;
        var use=smart?ProgressRules.JobUse.Smart:ProgressRules.JobUse.Confirmed;
        foreach(int j in jobs){
            if(!Legal(j)||!ProgressRules.Eligible(p,j,use))continue;
            void Add(OutfitPlanner.Mount? mount){
                if(seen.Add((j,mount?.Id??"",mount?.Bond??0)))
                    list.Add(OutfitPlanner.Resolve(p,j,mount,p.Level));
            }
            Add(null);
            foreach(var m in p.Kit.Mounts)
                if(MountGrowth.Applies(p,m.Id)&&data.Animals.TryGetValue(m.Id,out var animal)&&data.ClassRoster[j].CanDeploy(animal))Add(m);
        }
        return list.ToArray();
    }
}
