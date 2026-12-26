using FEFWRNGSolver.Domain;
using static EmblemGrowth.Engine;
using static EmblemGrowth.OutfitPlanner;
namespace EmblemGrowth;

// Seed advancement is independent of the old classes. Only the observations
// after the requested anchor use the newly supplied class and panel.
public static class ProgressRecovery
{
    public record Request(uint Seed,int Saved,int Now,int Min,int Max,int Unit,Config Current,
        int Stage,byte Floor,int[][] Rows,bool Keep,int[]? Stats,int[]? Caps,int Route=0);
    public static object Find(Request r)
    {
        var data=GrowthRateMasterData.Default;
        if(r.Seed>=Space||r.Saved<1||r.Now<r.Saved||r.Now>98||r.Min<0||r.Max<r.Min||r.Max>100000||
           r.Max-r.Min>10000||r.Unit<0||r.Unit>=data.UnitRoster.Length||r.Stage is <0 or >5||
           r.Floor is not (0 or 2)||r.Rows==null||r.Rows.Length>12||r.Rows.Length+r.Now>99||
           r.Rows.Any(a=>a?.Length!=9||a.Any(v=>v is <-1 or >2))||r.Current?.Rates?.Length!=9)
            throw new ArgumentException("请核对等级、考试范围与观测记录");
        var c=r.Current;
        var k=new Kit([c.Job],c.Animal==""?[]:[new(c.Animal,c.Bond)],r.Stage,0,0,1,0,[],r.Route);
        var p=new Input(r.Unit,r.Now,r.Seed,r.Stage>=3?(byte)0:r.Floor,c,k,new int[9],0,new(r.Stats,r.Caps,null,0,null));
        Choices(p);
        if(!Allowed(data.UnitRoster[r.Unit],data.ClassRoster[c.Job],r.Stage))throw new ArgumentException("职业与篇章不符");
        Config ConfigAt(int level)=>Resolve(p,c.Job,c.Animal==""?null:new(c.Animal,c.Bond),level);
        var configs=Enumerable.Range(r.Now,r.Rows.Length+1).Select(ConfigAt).ToArray();
        uint first=r.Seed;
        for(int i=0;i<r.Now-r.Saved+r.Min;i++)first=RandomLevelUp.GetNextGrowthSeed(first);
        int count=0;var matches=new List<object>();
        for(int exams=r.Min;exams<=r.Max;exams++,first=RandomLevelUp.GetNextGrowthSeed(first)){
            uint seed=first;
            var panel=r.Stats?.ToArray();
            bool ok=true;
            for(int j=0;j<r.Rows.Length&&ok;j++){
                var step=Level(seed,configs[j].Rates,p.Floor,panel,r.Caps);
                for(int i=0;i<9;i++){
                    if(r.Rows[j][i]>=0&&r.Rows[j][i]!=step.Gains[i]){ok=false;break;}
                    if(panel!=null)panel[i]+=step.Gains[i];
                }
                seed=step.Next;
            }
            if(!ok)continue;
            count++;
            if(matches.Count<6)matches.Add(new{exams,seed=r.Keep?seed:first,stats=r.Keep?panel:r.Stats});
        }
        return new{count,matches,level=r.Now+(r.Keep?r.Rows.Length:0),config=configs[r.Keep?r.Rows.Length:0],floor=p.Floor};
    }
}
