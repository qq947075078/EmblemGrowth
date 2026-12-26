using System.Diagnostics;
using System.Text.Json;
using EmblemGrowth;
using static EmblemGrowth.OutfitPlanner;
using static EmblemGrowth.Engine;

static class FreeAudit
{
    static readonly JsonSerializerOptions Web=new(JsonSerializerDefaults.Web);
    static JsonElement Read(object value)=>JsonSerializer.SerializeToElement(value,Web);
    public static void Run()
    {
        var rng=new Random(191219);
        int scoreErrors=0,waitErrors=0,changeErrors=0,scanErrors=0;
        const int cases=480;
        for(int n=0;n<cases;n++){
            int[] Vector(int max)=>Enumerable.Range(0,9).Select(_=>rng.Next(max)).ToArray();
            int levels=2+n%2,horizon=levels+2;
            var pool=Enumerable.Range(0,2+n%2).Select(j=>new Config(j,"",0,0,Vector(201))).ToArray();
            var caps=Vector(7).Select(x=>n%3==0?99:1+x).ToArray();
            int[] room=n%4<2?Vector(5):Enumerable.Repeat(999,9).ToArray();
            int[] weights=Vector(4);
            var p=new Input(0,1,(uint)rng.Next(),(byte)(n%4<2?2:0),pool[0],new([0],[],1,0,0,levels,0,[]),
                weights,0,new(new int[9],caps,null,0,null));
            if(n>=400){
                var roster=FEFWRNGSolver.Domain.GrowthRateMasterData.Default;
                var ids=Enumerable.Range(0,roster.ClassRoster.Length).Where(i=>roster.ClassRoster[i].Id is "JID_戦車兵" or "JID_戦象兵").ToArray();
                int unit=Enumerable.Range(0,roster.UnitRoster.Length).First(u=>ids.All(i=>Allowed(roster.UnitRoster[u],roster.ClassRoster[i],5)));
                p=p with {Unit=unit,Level=n%4<2?34:44,Kit=p.Kit with {Stage=5}};
                pool=ids.Select(i=>Resolve(p,i,null,p.Level)).ToArray();
                if(pool.Length!=2)throw new Exception("Missing threshold classes");
                p=p with {Current=pool[0]};
            }
            var bands=Enumerable.Range(0,levels).Select(l=>n<400?pool:pool.Select(c=>Resolve(p,c.Job,null,p.Level+l)).ToArray()).ToArray();
            // Enumerate all legal strings of exams and upgrades without merging any states.
            var best=(-1,int.MinValue,int.MinValue);
            var single=best;
            var scoresByWait=new int[]{-1,-1,-1};
            void Walk(uint seed,int slot,int depth,int prev,int changes,int[] panel){
                if(slot+levels-depth<horizon)Walk(FEFWRNGSolver.Domain.RandomLevelUp.GetNextGrowthSeed(seed),slot+1,depth,prev,changes,panel);
                for(int j=0;j<pool.Length;j++){
                    var step=Level(seed,bands[depth][j].Rates,p.Floor,panel,caps);
                    int[] next=new int[9];int score=0;
                    for(int k=0;k<9;k++){
                        next[k]=panel[k]+step.Gains[k];
                        score+=Math.Min(room[k],next[k])*weights[k];
                    }
                    int count=changes+(prev==j?0:1);
                    var candidate=(score,depth-slot,-count);
                    if(depth==0&&candidate.CompareTo(single)>0)single=candidate;
                    if(depth+1==levels)scoresByWait[slot-depth]=Math.Max(scoresByWait[slot-depth],score);
                    if(depth+1<levels)Walk(step.Next,slot+1,depth+1,j,count,next);
                    else if(candidate.CompareTo(best)>0)best=candidate;
                }
            }
            Walk(p.Seed,0,0,0,0,new int[9]);
            var scan=Read(FreePlanner.Scan(p,pool,room,3,0));
            if((scan.GetProperty("score").GetInt32(),-scan.GetProperty("wait").GetInt32(),scan.GetProperty("index").GetInt32()==0?0:-1)!=single)scanErrors++;
            int upper=Enumerable.Range(0,9).Sum(i=>weights[i]*Math.Min(room[i],Math.Min(caps[i],bands.Sum(b=>b.Max(c=>(c.Rates[i]+99)/100)))));
            var result=Read(FreePlanner.Refine(p,pool,room,horizon,levels));
            if(result.GetProperty("truncated").GetBoolean()||result.GetProperty("upper").GetInt32()>upper||result.GetProperty("upper").GetInt32()<best.Item1)throw new Exception("Invalid bound");
            int lastWait=-1,lastScore=-1;
            foreach(var route in result.GetProperty("alternatives").EnumerateArray().Append(result.GetProperty("rows"))){
                int wait=route.EnumerateArray().Sum(r=>r.GetProperty("wait").GetInt32());
                int score=route.EnumerateArray().Sum(r=>r.GetProperty("score").GetInt32());
                if(wait<=lastWait||score<=lastScore||scoresByWait[wait]!=score||scoresByWait.Take(wait).Any(v=>v>=score))
                    throw new Exception("Dominated route");
                lastWait=wait;lastScore=score;
            }
            int scoreGot=0,waitGot=0,changesGot=0,last=0,depthGot=0;
            var replay=new int[9];uint cursor=p.Seed;
            foreach(var row in result.GetProperty("rows").EnumerateArray()){
                int j=row.GetProperty("index").GetInt32(),wait=row.GetProperty("wait").GetInt32();
                for(int t=0;t<wait;t++)cursor=FEFWRNGSolver.Domain.RandomLevelUp.GetNextGrowthSeed(cursor);
                var step=Level(cursor,bands[depthGot][j].Rates,p.Floor,replay,caps);
                if(row.GetProperty("step").GetProperty("seed").GetUInt32()!=cursor||
                   !row.GetProperty("step").GetProperty("gains").Deserialize<int[]>()!.SequenceEqual(step.Gains))throw new Exception("Replay mismatch");
                for(int i=0;i<9;i++)replay[i]+=step.Gains[i];
                cursor=step.Next;depthGot++;changesGot+=j==last?0:1;last=j;
                scoreGot+=row.GetProperty("score").GetInt32();waitGot+=wait;
            }
            if(depthGot!=levels||scoreGot!=Enumerable.Range(0,9).Sum(i=>weights[i]*Math.Min(room[i],replay[i])))throw new Exception("Bad route");
            if(scoreGot!=best.Item1)scoreErrors++;
            else if(-waitGot!=best.Item2)waitErrors++;
            else if(-changesGot!=best.Item3){
                if(changeErrors++==0)Console.WriteLine($"First tie mismatch case={n} seed={p.Seed} changes={changesGot} optimum={-best.Item3}");
            }
        }
        Console.WriteLine($"Free audit n={cases} scanErrors={scanErrors} scoreErrors={scoreErrors} waitErrors={waitErrors} changeErrors={changeErrors}");
        foreach(int length in new[]{5,98}){
            var data=FEFWRNGSolver.Domain.GrowthRateMasterData.Default;
            var choices=Enumerable.Range(0,data.ClassRoster.Length).Where(j=>Allowed(data.UnitRoster[0],data.ClassRoster[j],5)).Take(24).Select(j=>new Config(j,"",0,0,Enumerable.Repeat(55,9).ToArray())).ToArray();
            var p=new Input(0,1,1266728945,2,choices[0],new([0],[],5,0,0,length,0,[]),
                Enumerable.Repeat(1,9).ToArray(),0,null);
            choices=choices.Select(c=>Resolve(p,c.Job,null,1)).ToArray();
            if(choices.Length!=24)throw new Exception("Incomplete roster");
            var room=Enumerable.Repeat(999,9).ToArray();
            var sw=Stopwatch.StartNew();
            long start=GC.GetAllocatedBytesForCurrentThread();
            var report=Read(FreePlanner.Refine(p,choices,room,128*length,length));
            int count=report.GetProperty("work").GetInt32();
            bool limited=report.GetProperty("truncated").GetBoolean();
            Console.WriteLine($"joint levels={length} jobs=24 work={count} truncated={limited} ms={sw.ElapsedMilliseconds} allocated={(GC.GetAllocatedBytesForCurrentThread()-start)/1048576.0:F2} MiB");
            Console.WriteLine($"completed slots={report.GetProperty("completedSlots")} returned rows={report.GetProperty("rows").GetArrayLength()}");
            if(count>90000||length==98&&!limited||length==5&&limited)throw new Exception("Budget failure");
            if(length==98){
                start=GC.GetAllocatedBytesForCurrentThread();sw.Restart();
                var token=report.GetProperty("cursor").GetString()!;
                var deep=Read(FreePlanner.Refine(p,choices,room,128*length,length,false,token));
                Console.WriteLine($"Deep ms={sw.ElapsedMilliseconds} allocated={(GC.GetAllocatedBytesForCurrentThread()-start)/1048576.0:F2} MiB work={deep.GetProperty("work")} completed slots={deep.GetProperty("completedSlots")} rows={deep.GetProperty("rows").GetArrayLength()}");
                var retry=Read(FreePlanner.Refine(p,choices,room,128*length,length,false,token));
                if(!JsonElement.DeepEquals(retry,deep))throw new Exception("Duplicate resume");
                try{FreePlanner.Refine(p with {Seed=p.Seed+1},choices,room,128*length,length,false,token);throw new Exception("Mismatched resume accepted");}
                catch(ArgumentException){}
                var direct=Read(FreePlanner.Refine(p,choices,room,128*length,length,true));
                foreach(string field in new[]{"rows","alternatives","completedSlots","work"})
                    if(!JsonElement.DeepEquals(deep.GetProperty(field),direct.GetProperty(field)))throw new Exception("Resume diverged: "+field);
                Console.WriteLine("PASS Pareto 480 cases, resume equivalence, retry and stale cursor rejection");
                if(deep.GetProperty("work").GetInt32()>180000||deep.GetProperty("rows").GetArrayLength()!=98)throw new Exception("Deep pass");
            }
            var seed=p.Seed;
            long examined=0;
            sw.Restart();start=GC.GetAllocatedBytesForCurrentThread();
            for(int l=0;l<length;l++){
                if(l+1 is 35 or 45)choices=choices.Select(c=>Resolve(p,c.Job,null,l+1)).ToArray();
                var row=Read(FreePlanner.Scan(p with {Seed=seed,Level=l+1},choices,room,1024,0));
                examined+=row.GetProperty("checkedCount").GetInt32();
                seed=row.GetProperty("step").GetProperty("next").GetUInt32();
            }
            Console.WriteLine($"scan levels={length} jobs=24 examined={examined} ms={sw.ElapsedMilliseconds} allocated={(GC.GetAllocatedBytesForCurrentThread()-start)/1048576.0:F2} MiB");
        }
        Console.WriteLine($"Peak process working set={Process.GetCurrentProcess().PeakWorkingSet64/1048576.0:F2} MiB");
        if(scoreErrors+waitErrors+changeErrors+scanErrors>0)throw new Exception("Exhaustive free comparison failed");
    }
}
