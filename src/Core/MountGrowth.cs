using FEFWRNGSolver.Domain;
using static EmblemGrowth.OutfitPlanner;

namespace EmblemGrowth;

// A part-one restriction applies to the additional animal growth, not to the
// class itself. Keep the stored roster so later phases can use it again.
internal static class MountGrowth
{
    static readonly GrowthRateMasterData Data=GrowthRateMasterData.Default;

    internal static string? FirstPartOwner(string animal)=>animal switch {
        "RID_ロシナン"=>"U038",
        "RID_ブーケパラス"=>"U041",
        _=>null
    };

    internal static bool Applies(int unit,int stage,int route,string animal)
    {
        if(stage!=1||route is not (2 or 3 or 4)||string.IsNullOrEmpty(animal))return true;
        return FirstPartOwner(animal) is {} owner && unit>=0 && unit<Data.UnitRoster.Length &&
            UnitDisplay.Get(Data.UnitRoster[unit].Id).Key==owner;
    }

    internal static bool Applies(Input p,string animal)=>Applies(p.Unit,p.Kit.Stage,p.Kit.Route,animal);

    internal static int[] Delta(ClassGrowthData job,AnimalGrowthData mount,int bond)=>
        Engine.ToScreen(mount.GetAt(bond).InStatOrder()).Select(x=>x*job.AnimalMultiplier).ToArray();

    // Raw configs include the mount contribution. Clearing Animal makes this
    // projection idempotent even when the UI has already projected a config.
    internal static Config Effective(int unit,Kit kit,Config raw)
    {
        if(Applies(unit,kit.Stage,kit.Route,raw.Animal))return raw;
        if(unit<0||unit>=Data.UnitRoster.Length||raw.Job<0||raw.Job>=Data.ClassRoster.Length||
            !Data.Animals.TryGetValue(raw.Animal,out var mount)||!Data.ClassRoster[raw.Job].CanDeploy(mount)||
            raw.Bond is <0 or >5||raw.Rates?.Length!=9||raw.Rates.Any(v=>v is <0 or >200))
            throw new ArgumentException("请核对当前职业、坐骑、友好度与成长率");
        var delta=Delta(Data.ClassRoster[raw.Job],mount,raw.Bond);
        return raw with {Animal="",Bond=0,Rates=raw.Rates.Zip(delta,(v,d)=>Math.Max(0,v-d)).ToArray()};
    }
}
