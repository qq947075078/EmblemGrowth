// Prototype in a separate executable, original Core stays untouched. Run from the project root.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),dir=fs.mkdtempSync(path.join(root,'out','review-curve-'));
const load=name=>fs.readFileSync(path.join(root,'src/Core',name+'.cs'),'utf8').replaceAll('\r\n','\n');
const write=(name,value)=>fs.writeFileSync(path.join(dir,name),value);
const patch=(src,a,b)=>{if(!src.includes(a))throw Error('Source changed: '+a);return src.replace(a,b)};
write('Checks.csproj',fs.readFileSync(path.join(root,'tests/Checks.csproj'),'utf8').replace('../src/Core','../../src/Core'));
let core=load('TrainingPlanner').replaceAll('TrainingPlanner','ReviewTrainingPlanner');
core=patch(core,'public Report Solve(){','public Report Solve(List<(Result Best,bool Limited)>? curve=null){\n            int firstTrim=int.MaxValue;');
core=patch(core,'for(int t=0;t<=Horizon;t++){','for(int t=0;t<=(curve==null?Horizon:budget);t++){');
core=patch(core,'if(pool.Trim(width)){','if(pool.Trim(width)){\n                        firstTrim=Math.Min(firstTrim,t);');
core=patch(core,'if(t==0)free=best;','if(t==0)free=best;\n                curve?.Add((best,t>=firstTrim));');
core=patch(core,'for(int t=budget+1;t<=Horizon;t++){','for(int t=budget+1;curve==null&&t<=Horizon;t++){');
core=patch(core,'public static Report Calculate(Input input)',[
 'public static (Result Best,bool Limited)[] Curve(Input input){',
 '        List<(Result,bool)> list=[];new Search(input).Solve(list);return list.ToArray();',
 '    }','    public static Report Calculate(Input input)'].join('\n'));
write('ReviewTrainingPlanner.cs',core);
let team=load('TeamOptimizer').replaceAll('TeamOptimizer','ReviewTeamOptimizer').replaceAll('TrainingPlanner','ReviewTrainingPlanner');
team=patch(team,'var points=new List<CurvePoint>();','var points=new List<CurvePoint>();\n        (ReviewTrainingPlanner.Result Best,bool Limited)[]? curve=null;');
team=patch(team,'m.Weights,b,lim);','m.Weights,cap,lim);');
team=patch(team,'var rep=ReviewTrainingPlanner.Calculate(new(basis,m.Level+levels,m.Targets!,m.Hard??[],parts,m.Swaps));',
 'curve??=ReviewTrainingPlanner.Curve(new(basis,m.Level+levels,m.Targets!,m.Hard??[],parts,m.Swaps));\n                var rep=curve[b];');
write('ReviewTeamOptimizer.cs',team);
write("Program.cs",`using EmblemGrowth;
using System.Text.Json;
using System.Diagnostics;
var cur=new OutfitPlanner.Config(6,"",0,0,[60,45,30,65,70,40,30,55,65]);
var kit=new OutfitPlanner.Kit([6,12,13],[],1,5,0,5,0,[]);
var lim=new Limits([28,10,10,10,10,10,10,10,10],[99,99,99,99,99,99,99,99,99],null,0,new int[9]);
var members=Enumerable.Range(0,4).Select(i=>new TeamOptimizer.MemberRequest("p"+i,"member"+i,i==0,0,16,3,14,1266728945u+(uint)i,2,cur,kit,
    [1,4,1,4,2,1,1,1,1],lim,5,[32,13,0,14,0,0,0,0,0],[1,3],[1,1,1,1,1],0)).ToArray();
var main=new TeamOptimizer.Input([16,0,0,0],0,members);
ReviewTeamOptimizer.Input ConvertInput(TeamOptimizer.Input input)=>JsonSerializer.Deserialize<ReviewTeamOptimizer.Input>(JsonSerializer.Serialize(input))!;
var opt=ConvertInput(main);
int cases=0;
void Compare(TeamOptimizer.Input p){
 var a=TeamOptimizer.Calculate(p);var b=ReviewTeamOptimizer.Calculate(ConvertInput(p));
 if(JsonSerializer.Serialize(a)!=JsonSerializer.Serialize(b))throw new Exception("Mismatch "+cases);
 cases++;
}
Compare(main);
for(int i=0;i<16;i++){
 var m=members[0] with {Seed=20u+(uint)i,Swaps=i%3,MaxExams=i%5,Levels=3,Parts=i%2==0?[2,1]:[1,1,1],
   Limits=i%3==0?lim with {Caps=[29,11,12,13,11,12,12,11,12]}:lim};
 Compare(main with {Members=[m,members[1] with {Tier=1,MaxExams=2,Levels=2,Parts=[2]}],SharedStock=[i%5,1,0,0]});
}
Console.WriteLine("PASS full serialized reports: "+cases);
foreach(bool fast in new[]{false,true}){
 for(int i=0;i<4;i++){
  long begin=GC.GetAllocatedBytesForCurrentThread();
  var watch=Stopwatch.StartNew();
  if(fast)ReviewTeamOptimizer.Calculate(opt);else TeamOptimizer.Calculate(main);
  watch.Stop();
  long alloc=GC.GetAllocatedBytesForCurrentThread()-begin;
  if(i>0)Console.WriteLine($"{(fast?"curve":"base")} {watch.Elapsed.TotalMilliseconds:f1}ms {alloc/1048576.0:f2} MiB allocated");
 }
}
`);
cp.execFileSync(process.env.EG_DOTNET||'dotnet',['run','--project',path.join(dir,'Checks.csproj'),'-c','Release','-p:UseSharedCompilation=false'],{stdio:'inherit',windowsHide:true});
