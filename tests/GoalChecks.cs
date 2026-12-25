using EmblemGrowth;
using static EmblemGrowth.Engine;
using static EmblemGrowth.GoalPlanner;

static class GoalChecks
{
    public static void Run(Action<bool,string> check,int[] rates,int[][] known)
    {
        var p=new Input(1266728945,rates,2,[1],2,[1,3],[1,4,1,4,2,1,1,1,1],8);
        var r=Calculate(p);
        check(r.Direct.Items==5&&r.Direct.Points==5&&!r.Direct.Valid,"direct");
        check(r.Cards.Select(c=>c.Option?.Exams).SequenceEqual(new int?[]{6,6,8,8}),"four policies");
        check(r.Cards[3].Option is {Perfect:true, Items:9, Points:9,Score:16},"all stats");
        var locked=Calculate(p with {Limits=new(null,null,[10,4,8,8],1,null)});
        check(locked.Budget==4&&locked.Cards.All(c=>c.Option==null)&&locked.Cards[0].Needed==6,"stock gap");
        var twice=p with {Rates=[200,0,0,0,0,0,0,0,0],Floor=0,Required=[0]};
        check(Calculate(twice) is {Impossible:true, Direct:{Items:1,Points:2}},"double point distinct");
        check(Calculate(twice with {Minimum=1,Tickets=0}).Cards.All(c=>c.Option?.Exams==0),"perfect ignores 0%");
        var caps=new Limits(new int[9],Enumerable.Repeat(1,9).ToArray(),null,0,null);
        check(Calculate(p with {Parts=[2],Limits=caps}).Impossible,"cannot gain twice in one slot");
        check(!Replay(p with {Limits=caps with {Stats=[0,1,0,0,0,0,0,0,0]},Waits=[6]}).Valid,"exam bonus invalidates");
        foreach(var bad in new[]{p with {Parts=[0]},p with {Parts=[99]},p with {Required=[9]},p with {Minimum=10},
            p with {Parts=[2],Waits=[0,1]},p with {Waits=[9]},p with {Waits=[-1]}}){
            try{if(bad.Waits==null)Calculate(bad);else Replay(bad);check(false,"invalid goal accepted");}
            catch(ArgumentException){check(true,"invalid goal rejected");}
        }
        var rng=new Random(601);
        int[][] blocks=[[1],[3],[2,1],[1,2],[1,1,1],[2,2]];
        for(int k=0;k<72;k++){
            var input=p with {Seed=(uint)rng.Next(),Parts=blocks[k%blocks.Length],Tickets=k%5,
                Required=k%3==0?[1]:[],Minimum=k%6,Floor=(byte)(k%2*2),
                Rates=Enumerable.Range(0,9).Select(_=>rng.Next(0,151)).ToArray(),
                Limits=k%4<2?new(new int[9],Enumerable.Range(0,9).Select(_=>rng.Next(1,6)).ToArray(),null,0,null):null};
            var report=Calculate(input);
            var all=Enumerate(input);
            foreach(var c in report.Cards){
                var choices=all.Where(x=>c.Kind!="perfect"||x.perfect);
                var best=choices.OrderByDescending(x=>c.Kind switch{
                    "balance"=>x.score-2*x.used,"save"=>-x.used,_=>x.score
                }).ThenBy(x=>x.used).ThenByDescending(x=>x.score).FirstOrDefault();
                check(!choices.Any()?c.Option==null:c.Option is {Valid:true} o&&o.Score==best.score&&o.Exams==best.used,
                    $"exhaustive {k} {c.Kind}");
                if(c.Option is {} option)check(Replay(input with {Waits=option.Waits}).Valid,"legal waits");
            }
        }
        var clock=System.Diagnostics.Stopwatch.StartNew();
        var stress=Calculate(p with {Parts=Enumerable.Repeat(1,98).ToArray(),Required=[],Minimum=0,Tickets=40,
            Limits=caps with {Caps=Enumerable.Repeat(48,9).ToArray()}});
        check(stress.Limited&&stress.Cards[0].Option?.Exams==0,"capped search marked limited");
        Console.WriteLine($"P6 72 exhaustive comparisons x 4 strategies, capped 98 segments / 40 exams: {clock.ElapsedMilliseconds} ms");
        var query=new Observations(rates,known[..6],2);
        var prefix=query with {Rows=known[..4]};
        var partial=Search(rates,prefix.Rows,2,Observations.QuickEnd,2);
        check(partial.Total is >0 and <=16,"cache fixture");
        var reused=query.Run(1,false,key=>key==prefix.Key?partial:null,(_,_)=>{},(_,_)=>throw new Exception("unexpected scan"),default);
        check(!reused.Complete&&reused.Scanned==partial.Scanned&&reused.Samples.Single()==new Hit(766043,1266728945),"multi-row partial reuse");
    }

    // Independent enumeration: no cached draws, no dominance or pruning.
    static List<(int score,int used,bool perfect)> Enumerate(Input p){
        List<(int,int,bool)> all=[];
        void Visit(int part,uint seed,int used,int score,bool perfect,int[]? panel){
            if(part==p.Parts.Length){all.Add((score,used,perfect));return;}
            for(int n=0;n<=p.Tickets-used;n++){
                uint cursor=seed;
                var current=panel?.ToArray();
                int value=score;
                bool ok=true,allUp=perfect;
                for(int j=0;j<p.Parts[part];j++){
                    var a=Level(cursor,p.Rates,p.Floor,current,p.Limits?.Caps);
                    cursor=a.Next;
                    if(a.Gains.Count(v=>v>0)<p.Minimum||p.Required.Any(i=>a.Gains[i]==0)){ok=false;break;}
                    if(!a.Gains.Any(v=>v>0))allUp=false;
                    for(int i=0;i<9;i++){
                        if(p.Rates[i]>0&&(current==null||current[i]<p.Limits!.Caps![i])&&a.Gains[i]==0)allUp=false;
                        value+=a.Gains[i]*p.Weights[i];
                        if(current!=null)current[i]+=a.Gains[i];
                    }
                }
                if(ok)Visit(part+1,cursor,n+used,value,allUp,current);
                seed=Level(seed,p.Rates,p.Floor).Next;
            }
        }
        Visit(0,p.Seed,0,0,true,p.Limits?.Stats);
        return all;
    }
}
