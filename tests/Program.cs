using EmblemGrowth;
using FEFWRNGSolver.Domain;
using System.Diagnostics;
using static EmblemGrowth.Engine;

if(args.Contains("--exam-ceiling")){
    int[] expected=[100,50,32,18,8,2,0,0];
    int[] levels=[5,20,35,45];
    for(int t=0;t<4;t++)for(int i=0;i<expected.Length;i++)
        if(ProgressRules.ExamCeiling(t,levels[t]-i)!=expected[i])throw new Exception("exam ceiling");
    Console.WriteLine("PASS 32 exam ceiling boundaries");return;
}
if(args.Contains("--p30")){P30Audit.Run();return;}
if(args.Contains("--p19")){
    try{FreeAudit.Run();}catch(Exception e){Console.Error.WriteLine(e);Environment.ExitCode=1;}
    return;
}
if(args.Contains("--p26")){
    try{P26Audit.Run();}catch(Exception e){Console.Error.WriteLine(e);Environment.ExitCode=1;}
    return;
}
if(args.Contains("--p27")){
    try{P27Audit.Run();}catch(Exception e){Console.Error.WriteLine(e);Environment.ExitCode=1;}
    return;
}
if(args.Contains("--p29")){
    try{P29Audit.Run();}catch(Exception e){Console.Error.WriteLine(e);Environment.ExitCode=1;}
    return;
}
if(args.Contains("--bridge")){ BrowserBridge.Run();return; }
if(args.Contains("--bench")){
    var r=new int[]{60,45,30,65,70,40,30,55,65};
    var h="010100010 100110111 111111011 010000110 110111111 010100110".Split(' ').Select(s=>s.Select(c=>c-'0').ToArray()).ToArray();
    var w=new int[]{1,4,1,4,2,1,1,1,1};
    // Warm up JIT
    Search(r,h,2,1L<<18,2);
    // Measure 1/2/4/6/8-thread search throughput on a 16M slice + planner latencies
    const long slice=1L<<24;
    foreach(int t in new[]{1,2,4,6,8}){
        var sw=Stopwatch.StartNew();
        var res=Search(r,h,2,slice,t);
        sw.Stop();
        double estFull=sw.Elapsed.TotalSeconds*(Space/(double)slice);
        Console.WriteLine($"BENCH simd_search_{t}t slice16M={sw.ElapsedMilliseconds}ms est_full={estFull:F2}s hits={res.Total}");
    }
    FastRollTable.ForceScalarForBenchmark=true;
    Search(r,h,2,1L<<18,2);
    foreach(int t in new[]{1,2,4,6,8}){
        var sw=Stopwatch.StartNew();
        var res=Search(r,h,2,slice,t);
        sw.Stop();
        double estFull=sw.Elapsed.TotalSeconds*(Space/(double)slice);
        Console.WriteLine($"BENCH scalar4_search_{t}t slice16M={sw.ElapsedMilliseconds}ms est_full={estFull:F2}s hits={res.Total}");
    }
    FastRollTable.ForceScalarForBenchmark=false;
    var swM=Stopwatch.StartNew();
    var cur=new OutfitPlanner.Config(6,"",0,0,r);
    var kit=new OutfitPlanner.Kit([6,12,13],[new("RID_ロシナン",5)],1,5,0,5,0,[]);
    for(int i=0;i<100;i++) ManualPlanner.Simulate(new(3,14,1266728945,2,cur,kit,w,8,null,30,null,null,0,true));
    swM.Stop();
    Console.WriteLine($"BENCH manual_30lv_compare_avg={swM.Elapsed.TotalMilliseconds/100:F2}ms");
    Console.WriteLine($"BENCH managed_heap_bytes={GC.GetTotalMemory(true)}");
    return;
}

int checks=0;
void Check(bool test,string name){ if(!test)throw new Exception(name);checks++; }
// Verify FastRollTable.Mod1M exactness on all 2148 million-boundaries and 31-bit extremes
for(uint q=0;q<=2147;q++){
    uint baseVal=q*1_000_000u;
    if(baseVal>0){
        uint prev=baseVal-1u;
        if(FastRollTable.Mod1M(prev)!=prev%1_000_000u)throw new Exception($"Mod1M boundary-1 failed at {prev}");
    }
    if(FastRollTable.Mod1M(baseVal)!=0u)throw new Exception($"Mod1M boundary failed at {baseVal}");
    if(baseVal+1u<=0x7FFFFFFFu && FastRollTable.Mod1M(baseVal+1u)!=1u)throw new Exception($"Mod1M boundary+1 failed at {baseVal+1}");
}
Check(FastRollTable.Mod1M(0x7FFFFFFFu)==0x7FFFFFFFu%1_000_000u,"Mod1M 31-bit max exact");
// Verify FastRollTable bit-exactness against upstream GrowthRoll across diverse rate distributions, floors, rerolls and supplements
foreach(var (testRates,testFloor) in new[]{(new short[]{60,45,30,65,70,40,30,55,65},(byte)2),(new short[]{1,1,1,1,1,1,1,1,1},(byte)2),(new short[]{0,100,200,0,100,0,0,200,0},(byte)2),(new short[]{120,0,45,0,155,10,0,85,0},(byte)0),(new short[]{5,0,5,0,5,0,0,0,0},(byte)2)}){
    var up=new GrowthRoll(testRates,testFloor);
    var ft=new FastRollTable(testRates,testFloor);
    bool matchedAll=true;
    for(uint s=0;s<50_000;s++){
        int m1=up.RollBonusMask(s,out uint n1);
        int m2=ft.RollBonusMask(s,out uint n2);
        if(m1!=m2||n1!=n2){matchedAll=false;break;}
    }
    Check(matchedAll,$"FastRollTable vs upstream GrowthRoll floor={testFloor} draws={ft.DrawCount}");
}
// Cross-check SIMD search vs Scalar4 search across 1-row/multi-row/partial-unknown queries & >100% fractional rates
{
    var rTest=new int[]{60,45,30,65,70,40,30,55,65};
    var row1=new[]{new[]{0,1,0,-1,0,0,0,1,0}};
    var resSimd=Search(rTest,row1,2,1<<19,2);
    FastRollTable.ForceScalarForBenchmark=true;
    var resScalar=Search(rTest,row1,2,1<<19,2);
    FastRollTable.ForceScalarForBenchmark=false;
    Check(resSimd.Total==resScalar.Total && resSimd.Samples.SequenceEqual(resScalar.Samples),"SIMD vs Scalar4 search exact equivalence");

    // >100% fractional rate (e.g. HP=115%): must NOT double-count HP towards floor=2 guarantee!
    var overRates=new int[]{115,5,5,5,5,5,5,5,5};
    var overRow=new[]{new[]{2,0,0,0,0,0,0,0,0}}; // impossible under floor=2 (only 1 distinct stat grew!)
    var overSimd=Search(overRates,overRow,2,1<<16,2);
    FastRollTable.ForceScalarForBenchmark=true;
    var overScalar=Search(overRates,overRow,2,1<<16,2);
    FastRollTable.ForceScalarForBenchmark=false;
    Check(overSimd.Total==0 && overScalar.Total==0,">100% fractional rate does not double-count guarantee");

    // Verify against real NS2 Esmeralda U011 飞鸵兵 5-level observation window (219465636 -> 499196023)
    var esmRates=new int[]{65,55,20,45,35,45,30,40,30};
    var esmRows=new[]{new[]{0,0,1,1,0,0,0,0,0},new[]{1,1,0,0,0,1,0,0,0},new[]{1,1,0,1,0,0,1,1,0},new[]{1,1,0,0,0,0,0,1,0},new[]{1,1,0,0,1,1,0,1,0}};
    var esmSimd=Search(esmRates,esmRows,2,219465700,1,null,default,219465600);
    FastRollTable.ForceScalarForBenchmark=true;
    var esmScalar=Search(esmRates,esmRows,2,219465700,1,null,default,219465600);
    FastRollTable.ForceScalarForBenchmark=false;
    Check(esmSimd.Total==1 && esmSimd.Samples[0]==new Hit(219465636,499196023) && esmScalar.Total==1 && esmScalar.Samples[0]==new Hit(219465636,499196023),"real NS2 Esmeralda seed exact on SIMD and Scalar4");
}
var rates=new int[]{60,45,30,65,70,40,30,55,65};
var known="010100010 100110111 111111011 010000110 110111111 010100110 111001010 010001001 100110010 001011001 101110110 100111011 110111010 101110001 111111111 000111001 000110011 100110110 100100000 100101001 001000111 100010101 000100011 000010111 110100010 010110010".Split(' ').Select(s=>s.Select(c=>c-'0').ToArray()).ToArray();
GoalChecks.Run(Check,rates,known);
OutfitChecks.Run(Check,rates);
MountGrowthChecks.Run(Check);
ExamPreferenceChecks.Run(Check,rates);
TrainingChecks.Run(Check,rates);
ManualChecks.Run(Check,rates,known);
OcrChecks.Run(Check,rates);
TeamChecks.Run(Check,rates);
var db=GrowthRateMasterData.Default;
var displayJobs=db.ClassRoster.Select(j=>JobDisplay.Name(j.Id)).ToArray();
var displayMounts=db.Animals.Keys.Select(JobDisplay.Mount).ToArray();
Check(displayJobs.Distinct().Count()==59 && displayJobs[0]=="平民／贵族" && displayJobs[12]=="轻骑兵","job coverage and saved IDs");
Check(displayMounts.Distinct().Count()==22 && JobDisplay.Mount("RID_ロシナン")=="罗西南","mount coverage");
Check(displayJobs.Concat(displayMounts).All(n=>!n.StartsWith("未知") && !n.Any(c=>c>=0x3040 && c<=0x30FF)),"localized labels");
Check(db.ClassRoster.GroupBy(JobDisplay.Tier).Select(g=>(g.Key,g.Count())).SequenceEqual(
    new[]{("初始",1),("低阶",5),("中阶",12),("高阶",17),("最高阶",16),("神将",8)}),"six class tiers");
Check(db.ClassRoster.All(j=>(JobDisplay.Category(j.AllowedAnimalType)!="")==db.GetAnimalsFor(j).Any()),"mount categories");
foreach(var job in db.ClassRoster){
    var unitIndex=job.FemaleOnly?1:0;
    foreach(var mount in db.GetAnimalsFor(job)){
        var input=System.Text.Json.JsonSerializer.SerializeToElement(new{unit=unitIndex,job=db.ClassRoster.IndexOf(job),animal=mount.Id,bond=5,bonus=0});
        var original=db.Calculate(new(db.UnitRoster[unitIndex].Id,job.Id,new(mount.Id,5)));
        Check(((short[])WorkshopApi.Setup(input)).SequenceEqual(ToScreen(original)),"mounted stats unchanged");
    }
}
foreach(var arg in new[]{(job:15,animal:"",msg:"仅限女性"),(job:6,animal:"汗血馬",msg:"无法配备")}){
    var refused=false;
    try{WorkshopApi.Setup(System.Text.Json.JsonSerializer.SerializeToElement(new{unit=0,arg.job,arg.animal,bond=0,bonus=0}));}
    catch(ArgumentException ex){refused=ex.Message.Contains(arg.msg);}
    Check(refused,"localized selection errors");
}
var pictures=db.UnitRoster.Select(u=>UnitDisplay.Get(u.Id)).ToArray();
Check(pictures.Length==64 && pictures.Select(x=>x.Key).Distinct().Count()==64,"one portrait per unit");
Check(pictures.All(x=>x.Key.Length==4 && x.Name.Length>0 && !x.Name.Any(c=>c>=0x3040 && c<=0x30FF)),"Chinese roster");
Check(pictures[0].Key=="U001" && pictures[1].Key=="U002" && pictures[3].Name=="迪托利希","legacy unit indices");
Check(ToScreen(db.Calculate(new("PID_ディートリヒ","JID_剣士"))).Select(x=>(int)x).SequenceEqual(rates),"stat order");
uint seed=766043;
for(int j=0;j<known.Length;j++)
{
    var turn=Level(seed,rates,2);
    Check(turn.Gains.SequenceEqual(known[j]),$"golden Lv.{j+8}");
    seed=turn.Next;
    if(j==5)Check(seed==1266728945,"seed after six");
}
Check(Level(1266728945,rates,2).Pass==3,"exam threshold");
var sample=known[..6];
var quick=Search(rates,sample,2,1<<20,4);
Check(!quick.Complete && quick.Total==1 && quick.Samples[0]==new Hit(766043,1266728945),"partial");
var missing=known[..5].Select(x=>x.ToArray()).ToArray();
missing[0][0]=-1;
Check(Search(rates,missing,2,766044,1,null,default,766043).Total==1,"unknown");
Check(Search(rates,known[..1],2,100000,2).Total>1,"ambiguous");
Check(Search(rates,sample,2,766043,2).Total==0,"upper bound");
Check(Level(0,Enumerable.Repeat(200,9).ToArray(),0).Gains.All(x=>x==2),"double");
Check(Level(1,rates,2,new int[9],new int[9]).Gains.Sum()==0,"caps");
Check(Level(1,Enumerable.Repeat(1,9).ToArray(),2).Gains.Sum()==2,"minimum");
try{Search(rates,sample,2,10000,1,null,new(true));throw new Exception("cancel");}catch(OperationCanceledException){checks++;}
int[] weights=[1,4,1,3,2,1,1,1,1];
int Brute(uint state,int levels,int exams){
    if(levels==0)return 0;
    var s=Level(state,rates,2);
    int gain=s.Gains.Zip(weights,(a,b)=>a*b).Sum()+Brute(s.Next,levels-1,exams);
    return exams==0?gain:Math.Max(gain,Brute(s.Next,levels,exams-1));
}
for(uint i=0;i<32;i++){
    var p=Plan(i,rates,2,5,4,weights);
    Check(p.Score==Brute(i,5,4) && p.Steps.Count(a=>!a.Exam)==5 && p.Steps.Length<=9,"planner");
}
Check(Plan(1,rates,2,5,4,new int[9]).Steps.Length==5,"save tickets");
// Compare two independent ways of evaluating the bounded choice of jobs.
int[] alternate=[75,25,75,30,70,55,50,35,50];
int VerifyPlan(uint state,int levels,int exams,int changes,bool other)
{
    if(levels==0)return 0;
    int Gain(ActionStep a)=>a.Gains.Zip(weights,(x,y)=>x*y).Sum();
    var step=Level(state,other?alternate:rates,2);
    var max=Gain(step)+VerifyPlan(step.Next,levels-1,exams,changes,other);
    if(exams>0)max=Math.Max(max,VerifyPlan(step.Next,levels,exams-1,changes,other));
    if(changes>0)max=Math.Max(max,Gain(Level(state,other?rates:alternate,2))+
        VerifyPlan(step.Next,levels-1,exams,changes-1,!other));
    return max;
}
for(uint i=1;i<=48;i++)
{
    int tickets=(int)(i%4),swaps=(int)((i/4)%4);
    var p=Plan(i,rates,2,4,tickets,weights,alternate,swaps);
    Check(p.Score==VerifyPlan(i,4,tickets,swaps,false),"job optimality");
    uint state=i;bool alt=false;
    int consumed=0,changed=0;
    foreach(var step in p.Steps)
    {
        if(state!=step.Seed || step.Exam && step.Alternate!=alt)throw new Exception("broken route");
        if(alt!=step.Alternate){changed++;alt=!alt;}
        if(step.Exam)consumed++;
        else if(!step.Gains.SequenceEqual(Level(state,alt?alternate:rates,2).Gains))throw new Exception("wrong job");
        state=step.Next;
    }
    Check(consumed<=tickets && changed<=swaps && p.Steps.Length-consumed==4,"budget");
}
Check(Plan(1,rates,2,6,4,weights,rates,6).Steps.All(x=>!x.Alternate),"don't switch on ties");
// Verify Engine.PlanMulti against an exhaustive 4-class recursive oracle
{
    int[][] multi=[rates,alternate,new[]{55,60,20,55,60,50,25,40,45},new[]{45,30,80,50,55,30,65,50,60}];
    int VerifyMulti(uint state,int levels,int exams,int changes,int job){
        if(levels==0)return 0;
        int Gain(ActionStep a)=>a.Gains.Zip(weights,(x,y)=>x*y).Sum();
        var cur=Level(state,multi[job],2);
        int best=Gain(cur)+VerifyMulti(cur.Next,levels-1,exams,changes,job);
        if(exams>0)best=Math.Max(best,VerifyMulti(cur.Next,levels,exams-1,changes,job));
        if(changes>0){
            for(int k=0;k<multi.Length;k++){
                if(k==job)continue;
                var sw=Level(state,multi[k],2);
                best=Math.Max(best,Gain(sw)+VerifyMulti(sw.Next,levels-1,exams,changes-1,k));
            }
        }
        return best;
    }
    for(uint sId=1;sId<=16;sId++){
        int t=(int)(sId%3),sw=(int)((sId/3)%3)+1;
        var pm=PlanMulti(sId,multi,2,4,t,weights,sw);
        Check(pm.Score==VerifyMulti(sId,4,t,sw,0),"PlanMulti 4-class optimality");
    }
}
var query=new Observations(rates,sample,2);
var cache=new Dictionary<string,string>();
Result? Load(string key)=>cache.TryGetValue(key,out var json)?System.Text.Json.JsonSerializer.Deserialize<Result>(json):null;
void Save(string key,Result state)=>cache[key]=System.Text.Json.JsonSerializer.Serialize(state);
using var halt=new CancellationTokenSource();
var prefix=query.Run(3,false,Load,Save,(v,m)=>halt.Cancel(),halt.Token,900000);
Check(prefix.Scanned==900000 && !prefix.Complete && prefix.Total==1,"pause after one complete segment");
var resumed=query.Run(2,false,Load,Save,null,default,310000);
Check(resumed.Scanned==Observations.QuickEnd && resumed.Total==1 && resumed.Samples.Single()==quick.Samples.Single(),"resume exact");
Check(Load((query with{Floor=0}).Key)==null && Load((query with{Rates=alternate}).Key)==null &&
    Load((query with{Rows=missing}).Key)==null,"no reuse across inputs");
Check(!Observations.Valid(prefix with{Complete=true}) && !Observations.Valid(prefix with{Total=22}),"bad checkpoint");
Check(!Observations.Valid(new Result(2,[new(4,2),new(1,2)],10,false)),"unordered hits");
var many=new Observations(rates,known[..1],2);
var partial=many.Run(3,false,Load,Save,null,default,350000);
var straight=Search(rates,many.Rows,2,Observations.QuickEnd,2);
Check(partial.Total>16 && partial.Total==straight.Total && partial.Samples.SequenceEqual(straight.Samples),"multi-candidate resume");
// Exhaustive path oracle with a panel. It never merges two states.
int[] caps=[34,20,10,18,19,15,15,17,22];
int[] panel=[34,18,7,16,15,11,10,16,14];
var limits=new Limits(panel,caps,[5,1,0,2],1,new int[9]);
int PanelOracle(uint state,int[] current,int remaining,int exams,int changes,bool alt)
{
    if(remaining==0)return 0;
    int TryJob(bool next){
        var a=Level(state,next?alternate:rates,2,current,caps);
        return a.Gains.Zip(weights,(x,y)=>x*y).Sum()+
            PanelOracle(a.Next,current.Zip(a.Gains,(x,y)=>x+y).ToArray(),remaining-1,
                exams,changes-(alt==next?0:1),next);
    }
    int best=TryJob(alt);
    if(changes>0)best=Math.Max(best,TryJob(!alt));
    if(exams>0)best=Math.Max(best,PanelOracle(RandomLevelUp.GetNextGrowthSeed(state),current,remaining,exams-1,changes,alt));
    return best;
}
for(uint key=0;key<40;key++)
{
    var route=PanelPlanner.Calculate(key,rates,2,4,5,weights,alternate,2,limits);
    Check(!route.Limited && route.Route.Score==PanelOracle(key,panel,4,1,2,false),"capped optimum");
    Check(route.Budget==1 && route.Route.Steps.Count(x=>x.Exam)<=1 && route.Route.Total[0]==0 &&
        route.Route.Total.Select((gain,i)=>panel[i]+gain<=caps[i]).All(x=>x),"stock and caps");
}
var closed=PanelPlanner.Calculate(123,rates,2,10,4,weights,alternate,3,limits with{Tier=2});
Check(closed.Budget==0 && !closed.Route.Steps.Any(t=>t.Exam),"empty inventory");
Check(PanelPlanner.Calculate(1,rates,2,6,3,weights,alternate,2,limits with{Stats=caps}).Route.Score==0,"all capped");
var longTest=Stopwatch.StartNew();
var horizon=PanelPlanner.Calculate(1,rates,2,98,40,weights,alternate,20,
    new(new int[9],Enumerable.Repeat(48,9).ToArray(),null,0,null));
Check(horizon.Limited && horizon.Route.Score>=horizon.Baseline.Score,"beam retains baseline");
Console.WriteLine($"Panel stress 98 levels, 40 exams, 20 changes: {longTest.ElapsedMilliseconds} ms");
uint after=Level(1266728945,rates,2).Next;
var actual=Level(after,rates,2,panel,caps);
var aligned=PanelPlanner.Align(1266728945,rates,2,actual.Gains,4,null,0,limits);
Check(aligned.Any(x=>x.Skips==1 && x.Step.Next==actual.Next),"one missed exam");
Check(PanelPlanner.Align(1266728945,rates,2,actual.Gains,4,null,0,limits with{Tier=2}).All(t=>t.Skips==0),"alignment honors inventory");
Check(PanelPlanner.Align(1,rates,2,new int[9],3,alternate,2,limits with{Stats=caps}).Length==4,"ambiguous alignment");
Check(PanelPlanner.Align(1,rates,2,Enumerable.Repeat(2,9).ToArray(),3,alternate,2,limits).Length==0,"impossible alignment");
try{(limits with {Caps=new int[9]}).Budget(3);throw new Exception("invalid cap");}catch(ArgumentException){checks++;}
var minimal=ObservationGuide.Distinguish([[1,1,0,0,0,0,0,0,0],[0,1,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0,0]]);
Check(minimal.Stats.SequenceEqual([0,1])&&minimal.Groups==3,"minimal complete split");
Check(ObservationGuide.Distinguish([rates,rates]).Stats.Length==0,"indistinguishable");
Check(ObservationGuide.Distinguish([known[0],known[0],known[1]]).Groups==2,"partial split");
var wrong=known[..6].Select(v=>v.ToArray()).ToArray();
wrong[2][7]^=1;
var bad=new Observations(rates,wrong,2);
var repair=ObservationGuide.Diagnose(bad,2,null,default,800000);
Check(repair.Any(v=>v.Row==2&&v.Stat==7&&v.Gain==known[2][7]),"single observation conflict");
var swap=known[..6].Select(v=>v.ToArray()).ToArray();
(swap[0][3],swap[0][4])=(swap[0][4],swap[0][3]);
Check(ObservationGuide.Diagnose(new(rates,swap,2),2,null,default,800000).Any(v=>v.Row==0&&v.Kind=="swap"),"dex speed swapped");
var gap=known[..7].Where((_,i)=>i!=2).ToArray();
Check(ObservationGuide.Diagnose(new(rates,gap,2),2,null,default,800000).Any(v=>v.Kind=="exam"&&v.Row==2),"skipped exam");
var stopped=new CancellationToken(true);
try{ObservationGuide.Diagnose(bad,2,null,stopped);throw new Exception("cancel ignored");}
catch(OperationCanceledException){checks++;}
if(args.Contains("--diagnostics")){
 var clock=Stopwatch.StartNew();
 var edits=ObservationGuide.Diagnose(bad,10,null,default);
 Check(edits.Any(e=>e.Row==2&&e.Stat==7&&e.Gain==known[2][7]),"full diagnostic");
 Console.WriteLine($"PASS full diagnostic {edits.Length} explanations {clock.Elapsed.TotalSeconds:F2}s");
}
Console.WriteLine($"PASS {checks} checks, {known.Length*9} gains, {db.Units.Count} units, {db.Classes.Count} classes, {db.Animals.Count} mounts");
if(args.Contains("--full")){
    var timer=Stopwatch.StartNew();
    using var stop=new CancellationTokenSource();
    var start=query.Run(3,true,Load,Save,(n,m)=>{if(n>=1L<<24)stop.Cancel();},stop.Token);
    Check(start.Scanned==(1L<<24)&& !start.Complete,"resume from quick then pause");
    var result=query.Run(12,true,Load,Save,null,default);
    var more=new Observations(rates,known[..7],2);
    var filtered=more.Run(1,true,Load,Save,(_,_)=>throw new Exception("unexpected rescan"),default);
    Check(filtered.Total==1 && filtered.Samples.Single()==new Hit(766043,1805194780),"narrow after extra level");
    Check(result.Complete && result.Total==1 && result.Samples.Single()==new Hit(766043,1266728945),"full search");
    Console.WriteLine($"PASS {result.Scanned} / {Space} seeds, {result.Samples.Single()}, {timer.Elapsed.TotalSeconds:F2}s");
}
