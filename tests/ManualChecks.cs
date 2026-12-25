using EmblemGrowth;
using static EmblemGrowth.Engine;

static class ManualChecks
{
    public static void Run(Action<bool,string> check,int[] rates,int[][] known)
    {
        var cur=new OutfitPlanner.Config(6,"",0,0,rates);
        var kit=new OutfitPlanner.Kit([6,12,13],[new("RID_ロシナン",5)],1,5,0,5,0,[]);
        var weights=new int[]{1,4,1,4,2,1,1,1,1};
        // 1. Raw 0-exam sequential timeline matches golden known[6..15] from seed 1266728945 (Lv.14 -> Lv.24)
        var raw=ManualPlanner.Simulate(new(3,14,1266728945,2,cur,kit,weights,8,null,10));
        check(raw.Rows.Length==10&&raw.TotalExams==0&&raw.AllOwned&&raw.Changes==0,"manual raw 10 levels");
        for(int i=0;i<10;i++)
        {
            check(!raw.Rows[i].Exam&&raw.Rows[i].TargetLevel==15+i,"manual raw level "+i);
            check(raw.Rows[i].Gains.SequenceEqual(known[6+i]),"manual raw gains "+i);
        }
        // 2. Inserting 6 manual exam skips before Lv.15 yields STR+1 and SPD+1 on Lv.15 (matches golden P6/P8)
        var skipped=ManualPlanner.Simulate(new(3,14,1266728945,2,cur,kit,weights,8,null,3,[6,0,0]));
        check(skipped.TotalExams==6&&skipped.Rows.Length==9,"manual 6 skips count");
        check(skipped.Rows.Take(6).All(r=>r.Exam&&r.Pass is >=0 and <=100),"manual 6 exam rows");
        var lv15=skipped.Rows[6];
        check(!lv15.Exam&&lv15.TargetLevel==15&&lv15.Gains[1]>0&&lv15.Gains[3]>0,"manual shifted Lv.15 str+spd");
        // Verify Lv.15 seed equals raw slot 6 seed!
        check(lv15.Seed==raw.Rows[6].Seed&&lv15.Gains.SequenceEqual(raw.Rows[6].Gains),"manual shift matches slot 6");
        // 3. Per-slot class comparison (owned vs includeUnowned)
        var cmpOwned=ManualPlanner.Simulate(new(3,14,1266728945,2,cur,kit,weights,8,null,5,null,null,0,false));
        check(cmpOwned.Comparisons!=null&&cmpOwned.Comparisons.Length==5&&cmpOwned.Comparisons.All(c=>c.Owned),"manual compare 5 owned");
        var cmpAll=ManualPlanner.Simulate(new(3,14,1266728945,2,cur,kit,weights,8,null,5,null,null,0,true));
        check(cmpAll.Comparisons!=null&&cmpAll.Comparisons.Length>5&&cmpAll.Comparisons.Any(c=>!c.Owned),"manual compare unowned preview");
        // 4. Switching class on level 1 (Lv.16) to Charioteer (13) with horse bond 5 + unowned class marks AllOwned=false
        var sw=ManualPlanner.Simulate(new(3,14,1266728945,2,cur,kit,weights,8,null,3,null,
            [null,new(13,"RID_ロシナン",5),new(13,"RID_ロシナン",5)]));
        check(sw.Changes==1&&sw.AllOwned&&sw.Rows[1].Switched&&!sw.Rows[2].Switched&&sw.Rows[1].Config!.Job==13,"manual class switch");
        var swUnowned=ManualPlanner.Simulate(new(3,14,1266728945,2,cur,kit,weights,8,null,2,null,[new(9,"",0),null]));
        check(!swUnowned.AllOwned&&!swUnowned.Rows[0].Owned,"manual unowned switch flagged");
        // 5. Stat cap cascading & Lv.35 Charioteer automatic skill threshold
        var cappedLim=new Limits([99,99,99,99,99,99,99,99,98],[99,99,99,99,99,99,99,99,99],[4,4,4,4],0,new int[9]);
        var capSim=ManualPlanner.Simulate(new(3,34,1266728945,2,cur,kit,weights,4,cappedLim,3,null,
            [new(13,"",0),new(13,"",0),new(13,"",0)]));
        check(capSim.Rows[0].Config!.Bonus==0&&capSim.Rows[1].Config!.Bonus==1,"manual charioteer Lv35 bonus");
        check(capSim.EndPanel!=null&&capSim.EndPanel.All(v=>v<=99),"manual panel capped at 99");
        // 6. Step-by-step replay matches first action
        check(skipped.First!=null&&skipped.First.Exam&&skipped.First.Seed==1266728945,"manual replay first exam");
        check(sw.First!=null&&!sw.First.Exam&&sw.AfterFirst!=null&&sw.StartConfig!=null,"manual replay first level");
    }
}
