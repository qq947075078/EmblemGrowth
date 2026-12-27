using FEFWRNGSolver.Domain;
using static EmblemGrowth.Engine;

namespace EmblemGrowth;

// Deterministic forward simulator for the independent "Manual Workbench" (P9.5).
// Never mutates archive or inventory; computes raw level-up tables, manual exam skips,
// per-slot class/mount comparisons, and step-by-step replay for adopted manual routes.
public static class ManualPlanner
{
    static readonly GrowthRateMasterData Data=GrowthRateMasterData.Default;

    public record GearChoice(int Job,string Animal,int Bond);
    public record Input(
        int Unit,
        int Level,
        uint Seed,
        byte Floor,
        OutfitPlanner.Config Current,
        OutfitPlanner.Kit Kit,
        int[] Weights,
        int Tickets,
        Limits? Limits,
        int Horizon,
        int[]? Waits=null,
        GearChoice?[]? Gear=null,
        int? CompareIndex=null,
        bool IncludeUnowned=false);

    public record SlotRow(
        bool Exam,
        int SlotIndex,
        int LevelIndex,
        int TargetLevel,
        uint Seed,
        uint Next,
        int Pass,
        OutfitPlanner.Config? Config,
        int[] Gains,
        int Items,
        int Points,
        int Score,
        bool Owned,
        bool Switched,
        int[]? PanelAfter);

    public record CompareItem(
        OutfitPlanner.Config Config,
        int[] Gains,
        int Items,
        int Points,
        int Score,
        int DeltaPoints,
        int DeltaScore,
        bool Owned,
        bool Active,
        bool CurrentChoice);

    public record Report(
        SlotRow[] Rows,
        int[] TotalGains,
        int TotalItems,
        int TotalPoints,
        int TotalScore,
        int TotalExams,
        int Budget,
        int Changes,
        bool AllOwned,
        int[]? EndPanel,
        CompareItem[]? Comparisons,
        ActionStep? First,
        OutfitPlanner.Config? StartConfig,
        OutfitPlanner.Config? AfterFirst,
        bool Switching);

    static bool AllowedForUnit(UnitGrowthData unit,ClassGrowthData job,int stage)=>
        job.IsAvailableTo(unit)&&(!OutfitPlanner.FootOnly(unit)||job.AllowedAnimalType==null)&&
        (stage==0||OutfitPlanner.Certificate(job) switch{3 or 4=>stage>=4,6=>stage>=5,_=>true});

    static OutfitPlanner.Config ResolveAny(OutfitPlanner.Input basis,int jobId,string animal,int bond,int level)
    {
        var mount=string.IsNullOrEmpty(animal)?null:new OutfitPlanner.Mount(animal,bond);
        return OutfitPlanner.Resolve(basis,jobId,mount,level);
    }

    static bool IsOwned(OutfitPlanner.Kit kit,OutfitPlanner.Config current,int jobId,string animal,int bond)
    {
        if(jobId==current.Job&&animal==current.Animal&&(animal==""||bond==current.Bond))return true;
        if(!kit.Jobs.Contains(jobId))return false;
        if(string.IsNullOrEmpty(animal))return true;
        return kit.Mounts.Any(m=>m.Id==animal&&m.Bond==bond);
    }

    public static Report Simulate(Input p)
    {
        if(p.Unit<0||p.Unit>=Data.UnitRoster.Length)throw new ArgumentException("角色不存在");
        if(p.Seed>=Space||p.Level is <1 or >=99||p.Floor is not (0 or 2)||p.Tickets is <0 or >40||
            p.Weights.Length!=9||p.Weights.Any(w=>w is <0 or >100))
            throw new ArgumentException("请核对等级、种子、保底和权重");
        int maxHorizon=99-p.Level;
        int horizon=Math.Clamp(p.Horizon,1,maxHorizon);
        var unit=Data.UnitRoster[p.Unit];
        var kit=p.Kit;
        var basis=new OutfitPlanner.Input(p.Unit,p.Level,p.Seed,p.Floor,p.Current,kit,p.Weights,p.Tickets,p.Limits);
        // Validate kit & current via OutfitPlanner.Choices
        OutfitPlanner.Choices(basis);
        basis=basis with {Current=MountGrowth.Effective(p.Unit,kit,p.Current)};

        int[] waits=new int[horizon];
        if(p.Waits!=null)
        {
            if(p.Waits.Length>horizon)throw new ArgumentException("手动考试数组超出推演级数");
            for(int i=0;i<p.Waits.Length;i++)
            {
                if(p.Waits[i] is <0 or >40)throw new ArgumentException("单级考试跳过次数须为 0 至 40");
                waits[i]=p.Waits[i];
            }
        }
        int totalExams=waits.Sum();
        if(totalExams>40)throw new ArgumentException("手动推演总考试次数不能超过 40 次");

        GearChoice?[] gear=new GearChoice?[horizon];
        if(p.Gear!=null)
        {
            if(p.Gear.Length>horizon)throw new ArgumentException("手动换职数组超出推演级数");
            for(int i=0;i<p.Gear.Length;i++)gear[i]=p.Gear[i];
        }

        int budget=p.Limits?.Budget(p.Tickets)??p.Tickets;
        byte effectiveFloor=kit.Stage>=3?(byte)0:p.Floor;
        int[]? panel=p.Limits?.Stats?.ToArray();
        int[]? caps=p.Limits?.Caps;
        uint seed=p.Seed;
        int slotIndex=0;

        var rows=new List<SlotRow>(horizon+totalExams);
        int[] totalGains=new int[9];
        int totalItems=0,totalPoints=0,totalScore=0,changes=0;
        bool allOwned=true;

        var prevGear=new GearChoice(basis.Current.Job,basis.Current.Animal,basis.Current.Bond);
        ActionStep? first=null;
        OutfitPlanner.Config? startConfig=null;
        OutfitPlanner.Config? afterFirst=null;
        bool firstSwitching=false;
        CompareItem[]? comparisons=null;

        for(int i=0;i<horizon;i++)
        {
            int curLevel=p.Level+i;
            for(int w=0;w<waits[i];w++)
            {
                int pass=CertificationExam.GetMinimumPassRate(seed,out uint nextSeed);
                var examStep=new ActionStep(true,seed,nextSeed,new int[9],pass);
                first??=examStep;
                rows.Add(new(true,slotIndex++,i,curLevel,seed,nextSeed,pass,null,new int[9],0,0,0,true,false,panel?.ToArray()));
                seed=nextSeed;
            }

            var chosen=gear[i]??prevGear;
            if(chosen.Job<0||chosen.Job>=Data.ClassRoster.Length)throw new ArgumentException("所选职业不存在");
            var jobData=Data.ClassRoster[chosen.Job];
            if(!AllowedForUnit(unit,jobData,kit.Stage))throw new ArgumentException($"{JobDisplay.Name(jobData.Id)}不符合该角色或当前篇章限制");
            if(!string.IsNullOrEmpty(chosen.Animal))
            {
                if(!Data.Animals.TryGetValue(chosen.Animal,out var animalData)||!jobData.CanDeploy(animalData))
                    throw new ArgumentException($"{JobDisplay.Name(jobData.Id)}无法配备该坐骑");
                if(chosen.Bond is <0 or >5)throw new ArgumentException("友好度须为 0 至 5");
                if(!MountGrowth.Applies(basis,chosen.Animal))chosen=chosen with {Animal="",Bond=0};
            }
            int chosenBond=string.IsNullOrEmpty(chosen.Animal)?0:chosen.Bond;
            var cfg=ResolveAny(basis,chosen.Job,chosen.Animal,chosenBond,curLevel);
            bool owned=IsOwned(kit,basis.Current,chosen.Job,chosen.Animal,chosenBond)&&ProgressRules.Eligible(basis,chosen.Job);
            allOwned&=owned;
            bool switched=chosen.Job!=prevGear.Job||chosen.Animal!=prevGear.Animal||(chosen.Animal!=""&&chosenBond!=prevGear.Bond);
            if(switched)changes++;

            var step=Level(seed,cfg.Rates,effectiveFloor,panel,caps);
            if(first==null)
            {
                first=step;
                startConfig=cfg;
                afterFirst=ResolveAny(basis,chosen.Job,chosen.Animal,chosenBond,curLevel+1);
                firstSwitching=switched;
            }

            int items=step.Gains.Count(v=>v>0);
            int points=step.Gains.Sum();
            int score=0;
            for(int k=0;k<9;k++)
            {
                totalGains[k]+=step.Gains[k];
                score+=step.Gains[k]*p.Weights[k];
            }
            totalItems+=items;
            totalPoints+=points;
            totalScore+=score;

            if(p.CompareIndex==i)
            {
                comparisons=BuildComparisons(basis,unit,kit,curLevel,seed,effectiveFloor,panel,caps,chosen,points,score,p.IncludeUnowned);
            }

            if(panel!=null)
            {
                for(int k=0;k<9;k++)panel[k]=Math.Min(caps![k],panel[k]+step.Gains[k]);
            }

            rows.Add(new(false,slotIndex++,i,curLevel+1,seed,step.Next,step.Pass,cfg,step.Gains,items,points,score,owned,switched,panel?.ToArray()));
            seed=step.Next;
            prevGear=new GearChoice(chosen.Job,chosen.Animal,chosenBond);
        }

        return new(rows.ToArray(),totalGains,totalItems,totalPoints,totalScore,totalExams,budget,changes,allOwned,
            panel?.ToArray(),comparisons,first,startConfig,afterFirst,firstSwitching);
    }

    static CompareItem[] BuildComparisons(
        OutfitPlanner.Input basis,
        UnitGrowthData unit,
        OutfitPlanner.Kit kit,
        int levelBefore,
        uint seed,
        byte effectiveFloor,
        int[]? panelBefore,
        int[]? caps,
        GearChoice chosen,
        int chosenPoints,
        int chosenScore,
        bool includeUnowned)
    {
        var seen=new HashSet<(int,string,int)>();
        var list=new List<CompareItem>();
        void AddCandidate(int jobId,string animal,int bond,bool owned)
        {
            if(!MountGrowth.Applies(basis,animal))return;
            int b=string.IsNullOrEmpty(animal)?0:bond;
            if(!seen.Add((jobId,animal,b)))return;
            var cfg=ResolveAny(basis,jobId,animal,b,levelBefore);
            var st=Level(seed,cfg.Rates,effectiveFloor,panelBefore,caps);
            int items=st.Gains.Count(v=>v>0);
            int pts=st.Gains.Sum();
            int sc=0;
            for(int k=0;k<9;k++)sc+=st.Gains[k]*basis.Weights[k];
            bool active=jobId==basis.Current.Job&&animal==basis.Current.Animal&&(animal==""||b==basis.Current.Bond);
            bool cur=jobId==chosen.Job&&animal==chosen.Animal&&(animal==""||b==chosen.Bond);
            list.Add(new(cfg,st.Gains,items,pts,sc,pts-chosenPoints,sc-chosenScore,owned,active,cur));
        }

        // Old hand-edited rows remain replayable, but their excluded jobs must not
        // re-enter the comparison list through the current selection.
        AddCandidate(basis.Current.Job,basis.Current.Animal,basis.Current.Bond,true);
        if(kit.Jobs.Contains(chosen.Job)||ProgressRules.Eligible(basis,chosen.Job,exam:true))
            AddCandidate(chosen.Job,chosen.Animal,chosen.Bond,IsOwned(kit,basis.Current,chosen.Job,chosen.Animal,chosen.Bond));
        foreach(int jobId in kit.Jobs)
        {
            if(!ProgressRules.Eligible(basis,jobId))continue;
            var j=Data.ClassRoster[jobId];
            AddCandidate(jobId,"",0,true);
            foreach(var m in kit.Mounts)
                if(j.CanDeploy(Data.Animals[m.Id]))AddCandidate(jobId,m.Id,m.Bond,true);
        }
        if(includeUnowned)
        {
            for(int jobId=0;jobId<Data.ClassRoster.Length;jobId++)
            {
                if(kit.Jobs.Contains(jobId))continue;
                var j=Data.ClassRoster[jobId];
                if(!AllowedForUnit(unit,j,kit.Stage)||!ProgressRules.Eligible(basis,jobId,exam:true))continue;
                AddCandidate(jobId,"",0,false);
                foreach(var m in kit.Mounts)
                    if(j.CanDeploy(Data.Animals[m.Id]))AddCandidate(jobId,m.Id,m.Bond,false);
            }
        }
        return list.OrderByDescending(x=>x.CurrentChoice)
            .ThenByDescending(x=>x.Owned)
            .ThenByDescending(x=>x.Score)
            .ThenByDescending(x=>x.Points)
            .ThenBy(x=>x.Config.Job)
            .ThenBy(x=>x.Config.Animal,StringComparer.Ordinal)
            .ToArray();
    }
}
