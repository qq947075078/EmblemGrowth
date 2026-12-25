using EmblemGrowth;
using FEFWRNGSolver.Domain;
using static EmblemGrowth.OutfitPlanner;

static class OutfitChecks
{
    public static void Run(Action<bool,string> check,int[] rates)
    {
        var db=GrowthRateMasterData.Default;
        var jobs=db.ClassRoster;
        var k=new Kit([6,12,13],[new("RID_ロシナン",5)],1,8,0,3,0,[]);
        var panel=new Limits(new int[9],Enumerable.Repeat(99,9).ToArray(),[2,1,2,3],3,[0,10,0,0,0,0,0,0,0]);
        var p=new Input(3,14,1266728945,2,new(6,"",0,0,rates),k,[1,4,1,4,2,1,1,1,1],8,panel);
        var free=Calculate(p).Rows;
        check(free.Length==5&&free.Single(x=>x.Active).Score==22,"owned-only baseline");
        check(free.All(x=>x.First.Seed==p.Seed&&!x.First.Exam)&&free.All(x=>k.Jobs.Contains(x.Config.Job)),"zero spend");
        check(free.Select(x=>x.Score).SequenceEqual(free.Select(x=>x.Score).OrderDescending()),"ordered");
        var changes=Calculate(p with {Kit=k with {Mounts=[new("RID_ロシナン",0)]}}).Rows;
        check(!free.First(x=>x.Config.Animal!="").Config.Rates.SequenceEqual(changes.First(x=>x.Config.Animal!="").Config.Rates),"affection");
        var maxed=Calculate(p with {Kit=k with {Required=[1]},Limits=panel with {Stats=[0,99,0,0,0,0,0,0,0]}});
        check(maxed.Rows.All(x=>!x.Valid&&x.Total[1]==0&&x.End![1]==99),"caps + must rise");
        int restricted=Array.FindIndex(db.UnitRoster.ToArray(),FootOnly);
        void Reject(Input input,string note){
            try{Calculate(input);check(false,note);}
            catch(ArgumentException){check(true,note);}
        }
        Reject(p with {Unit=restricted},"mounted role incompatible");
        Reject(p with {Kit=k with {Jobs=[6,15]}},"gender");
        Reject(p with {Kit=k with {Jobs=[6,35]}},"part 1 master");
        Reject(p with {Kit=k with {Mounts=[new("RID_ロシナン",6)]}},"bad bond");
        Reject(p with {Kit=k with {Mounts=[new("unknown",0)]}},"unknown mount");
        Reject(p with {Current=p.Current with {Animal="RID_ロシナン"}},"incompatible mount");
        Reject(p with {Kit=k with {Jobs=[6,6]}},"duplicate job");
        Reject(p with {Kit=k with {Levels=86}},"past 99");
        var exam=new Exam(9,100,true,false);
        var reviewed=Calculate(p with {Exam=exam});
        var review=reviewed.Exam!;
        check(reviewed.Rows.Length==0&&reviewed.Preview!.Now==free[0].Score&&reviewed.Preview.AfterFail==
            Calculate(p with {Seed=review.Next}).Rows[0].Score,"no leaked qualifications in preview");
        check(review.Threshold==3&&review.Next==1805194780&&review.Kit==k&&review.Limits==panel,"preview");
        var passed=Calculate(p with {Exam=exam with {Passed=true}}).Exam!;
        check(passed.Kit.Jobs.Contains(9)&&passed.Limits!.Stock!.SequenceEqual([2,0,2,3])&&
            passed.Limits.Stats![1]==10&&passed.Limits.Minimums![1]==0,"single tier and floor");
        check(k.Jobs.Length==3&&panel.Stock![1]==1&&panel.Stats![1]==0,"no source mutation");
        var failed=Calculate(p with {Exam=exam with {Passed=false,Chance=1}}).Exam!;
        check(!failed.Kit.Jobs.Contains(9)&&failed.Limits!.Stock![1]==0&&failed.Limits.Stats![1]==0&&
            failed.Next==passed.Next,"failed exam");
        Reject(p with {Exam=exam with {Job=6}},"already certified");
        Reject(p with {Exam=exam with {Chance=0}},"0 percent");
        Reject(p with {Exam=exam with {Unlocked=false}},"not confirmed");
        Reject(p with {Exam=exam,Tickets=0},"no attempts");
        Reject(p with {Exam=exam,Limits=null},"no stock entered");
        Reject(p with {Exam=exam,Limits=failed.Limits},"empty tier");
        Reject(p with {Exam=exam,Kit=k with {Fame=3}},"fame 4");
        Reject(p with {Exam=exam with {Job=19},Kit=k with {Fame=7}},"fame 8");
        var elephant=p with {Level=45,Kit=k with {Stage=4,Elephant=1},Exam=exam with {Job=28,Passed=true}};
        var elephantPass=Calculate(elephant).Exam!;
        check(elephantPass.Kit.Elephant==0&&elephantPass.Limits!.Stock!.SequenceEqual(panel.Stock!)&&elephantPass.Kit.Jobs.Contains(28),"elephant seal");
        Reject(elephant with {Kit=k with {Stage=4}},"no elephant seal");
        Reject(elephant with {Kit=k with {Stage=3,Elephant=1}},"too early elephant");
        var special=new Exam(34,100,true,true,true);
        var dance=p with {Level=35,Kit=k with {Stage=3},Exam=special};
        check(Calculate(dance).Exam!.Limits!.Stock!.SequenceEqual(panel.Stock!),"dancer special item");
        Reject(dance with {Level=34},"dance level");
        Reject(dance with {Exam=special with {Item=false}},"no item");
        Reject(dance with {Exam=special with {Chance=99}},"special threshold");
        Reject(dance with {Kit=k with {Stage=2}},"premature special");
        int divine=Enumerable.Range(0,jobs.Length).First(i=>jobs[i].Tier==ClassTier.Divine);
        Reject(dance with {Exam=special with {Job=divine},Kit=k with {Stage=4}},"divine chapter");
        check(Calculate(dance with {Exam=special with {Job=divine},Kit=k with {Stage=5}}).Exam!.Kit.Jobs.Contains(divine),"divine ok");
        // Independently simulate each legal job and animal, including the two threshold crossings.
        var female=Array.FindIndex(db.UnitRoster.ToArray(),u=>u.Gender==UnitGender.Female&&!FootOnly(u));
        var all=k with {Jobs=Enumerable.Range(0,jobs.Length).ToArray(),Mounts=db.Animals.Keys.Select(id=>new Mount(id,5)).ToArray(),Stage=5,Levels=13};
        var user=db.UnitRoster[female];
        int[] Expected(int i,string a,int level){
            GrowthSkillBonus b=(i,level) switch {
                (13,>=45)=>GrowthSkillBonus.CharioteersPath45,
                (13,>=35)=>GrowthSkillBonus.CharioteersPath35,
                (28,>=45)=>GrowthSkillBonus.ElephantRidersPath45,
                _=>GrowthSkillBonus.None};
            return Engine.ToScreen(db.Calculate(new(user.Id,jobs[i].Id,a==""?null:new AssignedAnimal(a,5),b))).Select(x=>(int)x).ToArray();
        }
        var sample=p with {Level=34,Unit=female,Kit=all,Current=new(6,"",0,0,Expected(6,"",34))};
        var group=Calculate(sample).Rows;
        check(group.Length==jobs.Sum(j=>1+db.GetAnimalsFor(j).Count())&&group.Select(o=>(o.Config.Job,o.Config.Animal)).Distinct().Count()==group.Length,"complete enumeration");
        foreach(var o in group){
            var c=o.Config;var gains=new int[9];uint seed=sample.Seed;
            for(int l=34;l<47;l++){
                var expected=Expected(c.Job,c.Animal,l);
                var step=Engine.Level(seed,expected,0);
                for(int i=0;i<9;i++)gains[i]+=step.Gains[i];
                seed=step.Next;
            }
            check(gains.SequenceEqual(o.Total)&&o.Score==gains.Zip(p.Weights,(g,w)=>g*w).Sum()&&
                o.AfterFirst.Rates.SequenceEqual(Expected(c.Job,c.Animal,35)),"13-level comparison "+c.Job+" "+c.Animal);
        }
        Console.WriteLine($"P7 verified {group.Length} loadouts x 13 levels, eligibility, caps, stock, special items and outcomes");
    }
}
