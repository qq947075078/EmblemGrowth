using FEFWRNGSolver.Domain;
using static EmblemGrowth.OutfitPlanner;
namespace EmblemGrowth;

public static class ProgressRules
{
    // Bits: Kai, Dietrich, Theodora, Leda. Common unlocks are separately confirmed.
    public sealed record Gate(int Routes,string Task,int TaskFame=0);
    public static Gate? Rule(string id)=>id switch {
        "JID_カラドリオス"=>new(1,"凯伊 · 名声 7 完成父亲的秘密委托，名声 8 才能报考",7),
        "JID_ドラグーン"=>new(5,"凯伊 · 名声 8 完成母亲的特别委托 / 赛奥朵拉 · 战备强化 14 项"),
        "JID_トルバドール"=>new(9,"凯伊 · 名声 10 完成白发鬼的委托 / 蕾达 · 名声 10 完成新商品 4",10),
        "JID_ガーディアン"=>new(6,"迪托利希 · 名声 6 战胜飞枪的伊尔·伊拉 / 赛奥朵拉 · 战备强化 10 项"),
        "JID_レンジャー"=>new(10,"迪托利希 · 名声 10 战胜必灭的欧寇 / 蕾达 · 名声 10 完成新商品 4",10),
        "JID_鍛冶師"=>new(2,"迪托利希 · 强化战技 10 次"),
        "JID_カタフラクト"=>new(4,"赛奥朵拉 · 战备强化 8 项"),
        "JID_踊り子"=>new(8,"蕾达第 9 章 · 舞者的继承人；第三部核对唯一资格与首饰"),
        "JID_ソードマスター" or "JID_ハイエピタフ" or "JID_ボウナイト" or "JID_グレートナイト" or
        "JID_ヴァルキュリウム" or "JID_バトルモンク"=>new(0,"救世篇 · 复兴对应神殿并完成委托"),
        _=>null
    };
    public record Quest(string Key,int Route,int Fame,string Title,string[] Jobs);
    public static readonly Quest[] Quests=[
        new("kai7",1,7,"父亲的秘密委托",["JID_カラドリオス"]),
        new("kai8",1,8,"母亲的特别委托",["JID_ドラグーン"]),
        new("kai10",1,10,"白发鬼的委托",["JID_トルバドール"]),
        new("duel6",2,6,"击败飞枪的伊尔·伊拉",["JID_ガーディアン"]),
        new("duel10",2,10,"击败必灭的欧寇",["JID_レンジャー"]),
        new("forge",2,0,"强化战技 10 次",["JID_鍛冶師"]),
        new("supply8",3,0,"战备增强 8 项",["JID_カタフラクト"]),
        new("supply10",3,0,"战备增强 10 项",["JID_ガーディアン"]),
        new("supply14",3,0,"战备增强 14 项",["JID_ドラグーン"]),
        new("dance",4,0,"第 9 章 · 舞者的继承人",["JID_踊り子"]),
        new("goods4",4,10,"新商品 4",["JID_レンジャー","JID_トルバドール"]),
        new("mars",5,0,"马兹神殿委托",["JID_ソードマスター"]),
        new("smith",5,0,"史米尔诺斯神殿委托",["JID_ハイエピタフ"]),
        new("kara",5,0,"卡拉神殿委托",["JID_ボウナイト"]),
        new("korel",5,0,"柯雷尔神殿委托",["JID_グレートナイト"]),
        new("jura",5,0,"茱拉神殿委托",["JID_ヴァルキュリウム"]),
        new("aurora",5,0,"欧若拉神殿委托",["JID_バトルモンク"])
    ];
    // Upper bound even with perfect skills. https://hyperwiki.jp/fefw/exam/
    public static int ExamCeiling(int tier,int level)
    {
        int target=tier switch {0=>5,1=>20,2=>35,3=>45,_=>0};
        return (target-level) switch {<=0=>100,1=>50,2=>32,3=>18,4=>8,5=>2,_=>0};
    }
    // A provisional exam does not grant the qualification or require weapon rank data.
    internal enum JobUse { Confirmed, Smart, ManualExam, ActualExam }

    public static bool Eligible(Input p,int job,bool exam=false)=>
        Eligible(p,job,exam?JobUse.ManualExam:JobUse.Confirmed);

    internal static bool Eligible(Input p,int job,JobUse use)
    {
        bool exam=use is JobUse.ManualExam or JobUse.ActualExam;
        var d=GrowthRateMasterData.Default;
        var k=p.Kit;
        if(job<0||job>=d.ClassRoster.Length||k.Route is <0 or >4||k.Fame is <0 or >99)return false;
        var c=d.ClassRoster[job];var unit=d.UnitRoster[p.Unit];
        if(!Allowed(unit,c,k.Stage))return false;
        if(k.Stage is 1 or 2&&Certificate(c)==5&&(k.Route!=4||UnitDisplay.Get(unit.Id).Key!="U006"))return false;
        if(job==p.Current.Job)return !exam;
        bool owned=k.Jobs.Contains(job);
        var tier=Certificate(c);
        if(k.Stage==0)return owned&&!exam;
        bool unlocked=tier!=5&&k.Quests is {Length:>0}&&Quests.Any(q=>
            k.Quests.Contains(q.Key)&&q.Jobs.Contains(c.Id)&&
            (q.Route==5?k.Stage>=4:k.Stage>=3||q.Route!=k.Route||k.Fame>=q.Fame));
        if(k.Stage<=2){
            if(tier==5)return !exam&&owned&&k.Route==4&&UnitDisplay.Get(unit.Id).Key=="U006";
            if((!owned&&tier==1&&k.Fame<4)||tier==2&&k.Fame<8)return false;
            var rule=Rule(c.Id);
            if(!owned&&!unlocked&&rule!=null&&(k.Route==0||(rule.Routes&(1<<(k.Route-1)))==0||k.Fame<rule.TaskFame)&&
                k.Inherited?.Contains(job)!=true)return false;
        }
        if(owned)return !exam;
        if(tier<0||tier==5&&p.Level<35)return false;
        // An exclusion is a planning preference. Never prevent recording a real exam.
        if(use==JobUse.ActualExam)return true;
        if(k.Excluded?.Contains(c.Id)==true)return false;
        if(use==JobUse.Smart&&tier<=3&&Rule(c.Id)==null)return true;
        return exam||unlocked||k.Confirmed?.Contains(job)==true;
    }
}
