using System.Text.Json;
using EmblemGrowth;
using FEFWRNGSolver.Domain;
using static EmblemGrowth.OutfitPlanner;

static class ExamPreferenceChecks
{
    public static void Run(Action<bool,string> check,int[] rates)
    {
        var roster=GrowthRateMasterData.Default.ClassRoster.ToArray();
        int Job(string id)=>Array.FindIndex(roster,c=>c.Id==id);
        const string brigand="JID_ブリガンド",guardian="JID_ガーディアン";
        int target=Job(brigand),quest=Job(guardian),current=Job("JID_剣士"),owned=Job("JID_闘士");
        var web=new JsonSerializerOptions(JsonSerializerDefaults.Web);
        JsonElement Json(object o)=>JsonSerializer.SerializeToElement(o,web);
        var cfg=new Config(current,"",0,0,rates);
        var kit=new Kit([current,owned],[],1,7,0,1,0,[],Route:2);
        var limits=new Limits(null,null,[2,2,2,0],0,null);
        var p=new Input(3,26,1,2,cfg,kit,[0,10,0,10,10,0,0,1,0],3,limits);
        int[] Pool(Kit k,bool smart=true)=>WorkshopApi.BuildPlanPool(p with {Kit=k},true,smart).Select(c=>c.Job).ToArray();

        check(Pool(kit).Contains(target)&&!Pool(kit,false).Contains(target),"P37 ordinary provisional only in smart mode");
        check(!Pool(kit with {Fame=3}).Contains(target)&&Pool(kit with {Fame=4}).Contains(target),"P37 fame gate");
        check(!Pool(kit).Contains(Job("JID_天翼兵"))&&!Pool(kit).Contains(Job("JID_踊り子")),"P37 character and dancer gates");
        var advanced=kit with {Fame=8};
        check(!Pool(advanced).Contains(quest)&&Pool(advanced with {Quests=["duel6"]}).Contains(quest),"P37 task gate");
        check(!Pool(advanced with {Quests=["duel6"],Excluded=[guardian]}).Contains(quest),"P37 opt out after unlocking task");
        var skip=kit with {Confirmed=[target],Excluded=[brigand,roster[owned].Id,roster[current].Id]};
        check(!Pool(skip).Contains(target)&&Pool(skip,false).Order().SequenceEqual(kit.Jobs.Order()),"P37 exclusions override confirmed but not owned");
        check(Pool(skip with {Excluded=[]},false).Contains(target),"P37 restore confirmed");

        var blocked=p with {Kit=skip};
        JsonElement Timeline(Kit k,bool smart)=>Json(TimelinePlanner.Calculate(new(p with {Kit=k},29,!smart,
            [new(27,2,8,[brigand])],SmartChanges:smart?2:null)));
        foreach(bool smart in new[]{true,false}){
            var result=Timeline(skip,smart);
            var phases=result.GetProperty("phases");
            check(phases.GetArrayLength()==2&&phases.EnumerateArray().All(t=>!t.GetProperty("jobs").Deserialize<int[]>()!.Contains(target))
                &&phases[1].GetProperty("blocked")[0].GetString()==brigand
                &&result.GetProperty("rows").EnumerateArray().All(r=>r.GetProperty("config").GetProperty("job").GetInt32()!=target),
                "P37 no milestone reintroduction, smart="+smart);
        }
        var none=kit with {Excluded=roster.Select(c=>c.Id).ToArray()};
        check(Timeline(none,true).GetProperty("exams").GetInt32()==0,"P37 all excluded stays on owned classes");
        JsonElement Routes(string mode)=>Json(WorkshopApi.Routes(Json(new {p.Unit,p.Level,p.Seed,p.Floor,p.Weights,p.Tickets,
            p.Current,rates,kit=skip,levels=1,swapMode=mode,scope="all",room=Enumerable.Repeat(99,9),scan=16,previous=0})));
        check(Routes("all").GetProperty("pool").GetArrayLength()==2&&Routes("free").GetProperty("options").GetInt32()==2,
            "P37 regular and unlimited compare approved classes only");

        var manual=new ManualPlanner.Input(p.Unit,p.Level,p.Seed,p.Floor,p.Current,kit,p.Weights,p.Tickets,limits,1,
            CompareIndex:0,IncludeUnowned:true);
        check(ManualPlanner.Simulate(manual).Comparisons!.Any(c=>c.Config.Job==target),"P37 ordinary manual comparisons");
        var hidden=manual with {Kit=skip};
        check(!ProgressRules.Eligible(blocked,target,exam:true)&&ManualPlanner.Simulate(hidden).Comparisons!.All(c=>c.Config.Job!=target),
            "P37 excluded manual comparisons");
        var old=ManualPlanner.Simulate(hidden with {Gear=[new(target,"",0)]});
        check(old.Rows[0].Config!.Job==target&&!old.AllOwned&&old.Comparisons!.All(c=>c.Config.Job!=target),
            "P37 old draft still readable without suggesting excluded choice");
        var actual=Calculate(blocked with {Exam=new(target,100,true,false,true)}).Exam!;
        check(actual.Kit.Jobs.Contains(target)&&actual.Limits!.Stock![1]==1&&Pool(actual.Kit).Contains(target),
            "P37 a recorded exam grants the real qualification");
        check(kit.Confirmed==null&&kit.Excluded==null&&skip.Jobs.Length==2&&limits.Stock![1]==2,"P37 no input mutations");
    }
}
