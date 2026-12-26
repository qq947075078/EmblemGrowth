// Isolate instrumentation so production and concurrent builds keep their immutable width.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
process.chdir(path.resolve(__dirname,'..'));
fs.mkdirSync('out',{recursive:true});
const dir=fs.mkdtempSync('out/width-');
fs.cpSync('src/Core',dir,{recursive:true,filter:n=>!['bin','obj'].includes(path.basename(n))});
function patch(file,a,b){
 const f=path.join(dir,file),data=fs.readFileSync(f,'utf8');
 if(!data.includes(a))throw Error('Unexpected source: '+file);
 fs.writeFileSync(f,data.replace(a,b));
}
patch('Core.csproj','<TargetFramework>','<OutputType>Exe</OutputType><TargetFramework>');
patch('PanelPlanner.cs','const int Width=192','public static int Width=192');
fs.writeFileSync(path.join(dir,'Program.cs'),`using EmblemGrowth;
var rng=new Random(3001);
Console.WriteLine("id,score192,score768,delta");
for(int i=0;i<20;i++){
    int[] Draw(int a,int b)=>Enumerable.Range(0,9).Select(_=>rng.Next(a,b)).ToArray();
    var jobs=Enumerable.Range(0,4).Select(_=>Draw(15,80)).ToArray();
    var limits=new Limits(new int[9],Draw(5,22),null,0,null);
    var w=Draw(1,11);
    int Solve(int width){
        PanelPlanner.Width=width;
        return PanelPlanner.CalculateMulti((uint)(766043+i),jobs,2,24,10,w,6,limits).Route.Score;
    }
    int x=Solve(192),y=Solve(768);
    Console.WriteLine($"{i},{x},{y},{y-x}");
}`);
cp.execFileSync('pwsh',['-NoProfile','-Command',
 '. ./tools/environment.ps1; & $dotnetExe run --project $env:EG_WIDTH_PROJECT -c Release @feedArgs; exit $LASTEXITCODE'],
 {stdio:'inherit',windowsHide:true,env:{...process.env,EG_WIDTH_PROJECT:path.join(dir,'Core.csproj')}});
