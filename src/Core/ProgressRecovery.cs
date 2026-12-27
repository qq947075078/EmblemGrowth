using FEFWRNGSolver.Domain;
using static EmblemGrowth.Engine;
using static EmblemGrowth.OutfitPlanner;
namespace EmblemGrowth;

// Seed advancement is independent of the old classes. Only the observations
// after the requested anchor use the newly supplied class and panel.
public static class ProgressRecovery
{
    public record Request(uint Seed,int Saved,int Now,int Min,int Max,int Unit,Config Current,
        int Stage,byte Floor,int[][] Rows,bool Keep,int[]? Stats,int[]? Caps,int Route=0,int EndLevel=0,int[]? EndStats=null);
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
        c=MountGrowth.Effective(p.Unit,k,c);
        p=p with {Current=c};
        if(!Allowed(data.UnitRoster[r.Unit],data.ClassRoster[c.Job],r.Stage))throw new ArgumentException("职业与篇章不符");
        Config ConfigAt(int level)=>Resolve(p,c.Job,c.Animal==""?null:new(c.Animal,c.Bond),level);
        // A pair of panels is a cumulative observation. Replaying each level
        // preserves caps, floor rerolls and growth skills at Lv.35/45.
        int length=r.Rows.Length;
        if(r.EndStats!=null){
            length=r.EndLevel-r.Now;
            if(r.Stats==null||r.EndStats.Length!=9||length is <1 or >12||r.EndLevel>99||r.Rows.Length!=0)
                throw new ArgumentException("请填写升级前后两份面板，间隔 1 至 12 级");
            for(int i=0;i<9;i++)
                if(r.EndStats[i]<r.Stats[i]||r.EndStats[i]>r.Caps![i]||r.EndStats[i]-r.Stats[i]>2*length)
                    throw new ArgumentException("面板变化超出升级范围，请核对等级、属性和上限");
        }
        var configs=Enumerable.Range(r.Now,length+1).Select(ConfigAt).ToArray();
        uint first=r.Seed;
        for(int i=0;i<r.Now-r.Saved+r.Min;i++)first=RandomLevelUp.GetNextGrowthSeed(first);
        int count=0,matchedRows=0;
        var matches=new List<object>();
        var frequencies=new int[9,3];
        bool canObserve=r.Now+length<99&&length<12;
        for(int exams=r.Min;exams<=r.Max;exams++,first=RandomLevelUp.GetNextGrowthSeed(first)){
            uint seed=first;
            var panel=r.Stats?.ToArray();
            bool ok=true;
            for(int j=0;j<length&&ok;j++){
                var step=Level(seed,configs[j].Rates,p.Floor,panel,r.Caps);
                for(int i=0;i<9;i++){
                    int gain=step.Gains[i];
                    if(panel!=null)panel[i]+=gain;
                    if(r.EndStats!=null){
                        int remaining=r.EndStats[i]-panel![i];
                        if(remaining<0||remaining>2*(length-j-1)){ok=false;break;}
                    }else if(r.Rows[j][i]>=0&&r.Rows[j][i]!=gain){ok=false;break;}
                }
                if(ok)matchedRows=Math.Max(matchedRows,j+1);
                seed=step.Next;
            }
            if(!ok)continue;
            count++;
            // Predict the next observation after the entire log, even on rollback.
            var next=canObserve?Level(seed,configs[length].Rates,p.Floor,panel,r.Caps).Gains:null;
            if(next!=null)for(int i=0;i<9;i++)frequencies[i,next[i]]++;
            if(matches.Count<6)matches.Add(new{exams,seed=r.Keep?seed:first,stats=r.Keep?panel:r.Stats,next});
        }
        // Minimize the largest surviving group, including candidates not displayed.
        int focus=-1,worst=count;
        if(canObserve&&count>1)for(int i=0;i<9;i++){
            int size=Math.Max(frequencies[i,0],Math.Max(frequencies[i,1],frequencies[i,2]));
            if(size<worst){focus=i;worst=size;}
        }
        int offset=r.Keep?length:0;
        return new{count,matches,level=r.Now+offset,config=configs[offset],floor=p.Floor,focus,worst,matchedRows};
    }
}
