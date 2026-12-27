using FEFWRNGSolver.Domain;
using static EmblemGrowth.Engine;

namespace EmblemGrowth;

// A roster contains confirmed qualifications only. A pending exam is a separate action,
// never an implicit way to equip the job or to spend an expected refund.
public static class OutfitPlanner
{
    static readonly GrowthRateMasterData Data=GrowthRateMasterData.Default;
    public record Mount(string Id,int Bond);
    public record Kit(int[] Jobs,Mount[] Mounts,int Stage,int Fame,int Elephant,int Levels,int Minimum,int[] Required,int Route=0,int[]? Confirmed=null,int[]? Inherited=null,string[]? Quests=null,string[]? Excluded=null);
    public record Config(int Job,string Animal,int Bond,int Bonus,int[] Rates);
    public record Exam(int Job,int Chance,bool Unlocked,bool Item,bool? Passed=null);
    public record Input(int Unit,int Level,uint Seed,byte Floor,Config Current,Kit Kit,int[] Weights,
        int Tickets,Limits? Limits,Exam? Exam=null);
    public record Row(Config Config,Config AfterFirst,ActionStep First,int[] Total,int Items,int Points,
        int Score,bool Valid,bool Active,int[]? End);
    public record Receipt(int Job,int Tier,int Chance,int Threshold,uint Next,bool? Passed,Limits? Limits,Kit Kit);
    public record Impact(int? Now,int? AfterPass,int? AfterFail);
    public record Report(Row[] Rows,Receipt? Exam,Impact? Preview=null);
    public static bool FootOnly(UnitGrowthData unit)=>unit.Id is "PID_オルヘル" or "PID_ゴライアス";
    public static int Certificate(ClassGrowthData job)=>job.Id switch {
        "JID_無職"=>-1,"JID_戦象兵"=>4,"JID_踊り子"=>5,
        _=>job.Tier==ClassTier.Divine?6:(int)job.Tier
    };
    static int Bonus(ClassGrowthData job,int level)=>job.Id switch {
        "JID_戦車兵"=>level>=45?2:level>=35?1:0,
        "JID_戦象兵"=>level>=45?3:0,
        _=>0
    };
    static ClassGrowthData Job(int id)=>id>=0&&id<Data.ClassRoster.Length?Data.ClassRoster[id]:
        throw new ArgumentException("职业不存在");
    internal static bool Allowed(UnitGrowthData unit,ClassGrowthData job,int stage)=>
        job.IsAvailableTo(unit)&&(!FootOnly(unit)||job.AllowedAnimalType==null)&&
        (stage==0||Certificate(job) switch{3 or 4=>stage>=4,6=>stage>=5,_=>true});

    static void Validate(Input p,UnitGrowthData unit)
    {
        var k=p.Kit;
        if(p.Seed>=Space||p.Level is <1 or >=99||p.Floor is not (0 or 2)||p.Tickets is <0 or >40||
            p.Weights.Length!=9||p.Weights.Any(w=>w is <0 or >100)||k.Stage is <0 or >5||
            k.Fame is <0 or >99||k.Elephant is <0 or >999||k.Levels<1||k.Levels>99-p.Level||
            k.Minimum is <0 or >9||k.Required.Length>9||k.Required.Any(i=>i is <0 or >8))
            throw new ArgumentException("请核对等级、篇章、权重和预算");
        p.Limits?.Budget(p.Tickets);
        var c=p.Current;
        if(c.Rates.Length!=9||c.Rates.Any(v=>v is <0 or >200)||c.Bonus is <0 or >3||
            k.Jobs.Length>Data.ClassRoster.Length||!k.Jobs.Contains(c.Job)||k.Jobs.Distinct().Count()!=k.Jobs.Length||
            k.Jobs.Any(id=>!Allowed(unit,Job(id),k.Stage)))
            throw new ArgumentException("请核对职业资格、角色限制和篇章进度");
        if(!ProgressRules.Eligible(p,c.Job))throw new ArgumentException("当前职业与主角路线不符");
        if(k.Mounts.Length>Data.Animals.Count||k.Mounts.Select(a=>a.Id).Distinct().Count()!=k.Mounts.Length||
            k.Mounts.Any(a=>!Data.Animals.ContainsKey(a.Id)||a.Bond is <0 or >5)||
            c.Animal!=""&&(!k.Mounts.Any(a=>a.Id==c.Animal)||!Job(c.Job).CanDeploy(Data.Animals[c.Animal])))
            throw new ArgumentException("请核对坐骑、友好度与职业");
    }
    internal static Config Resolve(Input p,int id,Mount? mount,int level)
    {
        var j=Job(id);
        if(mount!=null&&!MountGrowth.Applies(p,mount.Id))mount=null;
        int bonus=Bonus(j,level),bond=mount?.Bond??0;
        string animal=mount?.Id??"";
        var active=MountGrowth.Effective(p.Unit,p.Kit,p.Current);
        bool same=active.Job==id&&active.Animal==animal&&(animal==""||active.Bond==bond);
        // Preserve live manual rates on the current setup. Apply only the delta
        // at automatic skill thresholds, without copying overrides to other jobs.
        int[] Rates(int b)=>ToScreen(Data.Calculate(new UnitGrowthSetup(Data.UnitRoster[p.Unit].Id,j.Id,
            mount==null?null:new AssignedAnimal(animal,bond),(GrowthSkillBonus)b))).Select(x=>(int)x).ToArray();
        if(same&&j.Id is not ("JID_戦車兵" or "JID_戦象兵"))bonus=active.Bonus;
        if(same&&bonus==active.Bonus)return new(id,animal,bond,bonus,active.Rates);
        int[] values=Rates(bonus);
        if(same){
            var old=Rates(active.Bonus);
            for(int i=0;i<9;i++)values[i]=Math.Clamp(active.Rates[i]+values[i]-old[i],0,200);
        }
        return new(id,animal,bond,bonus,values);
    }
    internal static (int Job,Mount? Mount)[] Choices(Input p)
    {
        if(p.Unit<0||p.Unit>=Data.UnitRoster.Length)throw new ArgumentException("角色不存在");
        Validate(p,Data.UnitRoster[p.Unit]);
        List<(int,Mount?)> choices=[];
        foreach(int id in p.Kit.Jobs){
            if(!ProgressRules.Eligible(p,id))continue;
            choices.Add((id,null));
            foreach(var mount in p.Kit.Mounts)
                if(MountGrowth.Applies(p,mount.Id)&&Job(id).CanDeploy(Data.Animals[mount.Id]))choices.Add((id,mount));
        }
        return choices.ToArray();
    }
    static Row Evaluate(Input p,int id,Mount? mount)
    {
        var k=p.Kit;
        var start=Resolve(p,id,mount,p.Level);
        var after=Resolve(p,id,mount,p.Level+1);
        var panel=p.Limits?.Stats?.ToArray();
        uint seed=p.Seed;
        int[] total=new int[9];
        int score=0,items=0;
        bool valid=true;
        ActionStep? first=null;
        var cfg=start;
        for(int l=0;l<k.Levels;l++){
            if(l>0&&p.Level+l is 35 or 45)cfg=Resolve(p,id,mount,p.Level+l);
            var step=Level(seed,cfg.Rates,k.Stage>=3?(byte)0:p.Floor,panel,p.Limits?.Caps);
            first??=step;seed=step.Next;
            int count=step.Gains.Count(v=>v>0);
            valid&=count>=k.Minimum&&k.Required.All(i=>step.Gains[i]>0);
            items+=count;
            for(int i=0;i<9;i++){
                total[i]+=step.Gains[i];score+=step.Gains[i]*p.Weights[i];
                if(panel!=null)panel[i]+=step.Gains[i];
            }
        }
        return new(start,after,first!,total,items,total.Sum(),score,valid,
            id==p.Current.Job&&start.Animal==p.Current.Animal,panel);
    }
    static Receipt Review(Input p,UnitGrowthData unit,Exam exam)
    {
        var k=p.Kit;
        var job=Job(exam.Job);
        int tier=Certificate(job);
        if(!exam.Unlocked||!ProgressRules.Eligible(p,exam.Job,ProgressRules.JobUse.ActualExam)||k.Stage==0||!Allowed(unit,job,k.Stage)||k.Jobs.Contains(exam.Job)||tier<0||
            exam.Chance is <1 or >100||p.Tickets<=0)
            throw new ArgumentException("请确认游戏内可以报考、合格率大于零，且仍有次数");
        if(k.Stage<=2&&(tier==1&&k.Fame<4||tier==2&&k.Fame<8))
            throw new ArgumentException("中阶需名声 4，高阶需名声 8");
        if(tier>=5&&(k.Stage<3||exam.Chance!=100||!exam.Item||tier==5&&p.Level<35))
            throw new ArgumentException("特殊资格需第三部、对应物品及 100% 合格率，舞者还需达到 Lv.35");
        var m=p.Limits;
        if(tier<4&&(m?.Stock==null||m.Stock[tier]<=0)||tier==4&&k.Elephant<=0)
            throw new ArgumentException("请填写对应证书库存，库存不足不能报考");
        int threshold=CertificationExam.GetMinimumPassRate(p.Seed,out uint next);
        if(exam.Passed is bool passed){
            if(tier<4){
                var stock=m!.Stock!.ToArray();
                stock[tier]--;
                m=m with {Stock=stock,Tier=tier};
            }else if(tier==4)k=k with {Elephant=k.Elephant-1};
            if(passed){
                k=k with {Jobs=[..k.Jobs,exam.Job]};
                if(m?.Stats!=null&&m.Minimums!=null)
                    m=m with {Stats=m.Stats.Zip(m.Minimums,Math.Max).ToArray(),Minimums=new int[9]};
            }
        }
        return new(exam.Job,tier,exam.Chance,threshold,next,exam.Passed,m,k);
    }
    public static Report Calculate(Input p)
    {
        if(p.Unit<0||p.Unit>=Data.UnitRoster.Length)throw new ArgumentException("角色不存在");
        var unit=Data.UnitRoster[p.Unit];
        Validate(p,unit);
        p=p with {Current=MountGrowth.Effective(p.Unit,p.Kit,p.Current)};
        if(p.Exam is {} exam){
            var receipt=Review(p,unit,exam);
            if(exam.Passed!=null)return new([],receipt);
            // Forecast only existing qualifications. The target remains unavailable
            // until the player's actual pass is committed.
            int? Best(uint seed,Limits? panel)=>Calculate(p with {Exam=null,Seed=seed,Limits=panel})
                .Rows.FirstOrDefault(x=>x.Valid)?.Score;
            var success=Review(p,unit,exam with {Passed=true});
            return new([],receipt,new(Best(p.Seed,p.Limits),Best(receipt.Next,success.Limits),
                Best(receipt.Next,p.Limits)));
        }
        var rows=Choices(p).Select(c=>Evaluate(p,c.Job,c.Mount));
        return new(rows.OrderByDescending(r=>r.Valid).ThenByDescending(r=>r.Score)
            .ThenByDescending(r=>r.Active).ThenByDescending(r=>r.Points).ThenBy(r=>r.Config.Job)
            .ThenBy(r=>r.Config.Animal,StringComparer.Ordinal).ToArray(),null);
    }
}
