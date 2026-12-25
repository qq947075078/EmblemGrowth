using FEFWRNGSolver.Domain;
using System.Numerics;
using System.Text.Json;
namespace EmblemGrowth;

public static class ObservationGuide
{
    public record Hint(int[] Stats, int Groups, int[][] Predictions);
    public record Issue(string Kind,int Row,int Stat,int Gain,long Count);
    public static Hint Suggest(JsonElement input){
        var obs=WorkshopApi.Input(input);
        var seeds=input.GetProperty("seeds").Deserialize<uint[]>()!;
        if(seeds.Length is <2 or >16) throw new ArgumentException("需要 2 至 16 个完整候选");
        return Distinguish(seeds.Select(s=>Engine.Level(s,obs.Rates,obs.Floor).Gains).ToArray());
    }

    // Exhaust all subsets. Keep the smallest subset that separates all distinguishable pairs.
    public static Hint Distinguish(int[][] next){
        int winner=0,groups=1;
        for(int mask=1;mask<512;mask++){
            if(groups==next.Length && BitOperations.PopCount((uint)mask)>=BitOperations.PopCount((uint)winner))continue;
            var distinct=new HashSet<int>();
            foreach(var gains in next){
                int signature=0;
                for(int k=0;k<9;k++)if((mask&(1<<k))!=0)signature=signature*3+gains[k];
                distinct.Add(signature);
            }
            if(distinct.Count>groups || (distinct.Count==groups &&
                BitOperations.PopCount((uint)mask)<BitOperations.PopCount((uint)winner))){
                winner=mask;groups=distinct.Count;
            }
        }
        var stats=Enumerable.Range(0,9).Where(i=>(winner&(1<<i))!=0).ToArray();
        return new(stats,groups,next.Select(g=>stats.Select(k=>g[k]).ToArray()).ToArray());
    }

    // A separate pass for zero-hit searches. Only aggregate plausible edits, never adopt a seed.
    public static Issue[] Diagnose(Observations obs, int threads, Action<long,long>? progress,
        CancellationToken token,long end=Engine.Space){
        if(obs.Rows.Length is <2 or >98 || obs.Floor is not (0 or 2) || obs.Rates.Length!=9 ||
           obs.Rates.Any(n=>n is <0 or >200) || end<1 || end>Engine.Space)
            throw new ArgumentException("请核对观测和成长率");
        var order=Engine.ToScreen(Enumerable.Range(0,9).ToArray());
        var rates=new short[9];
        for(int k=0;k<9;k++)rates[order[k]]=(short)obs.Rates[k];
        var fast=new FastRollTable(rates,obs.Floor);
        int n=obs.Rows.Length;
        var mask=new int[n];var required=new int[n];
        for(int row=0;row<n;row++){
            if(obs.Rows[row].Length!=9)throw new ArgumentException("每次观测需要九项属性");
            for(int k=0;k<9;k++){
                int gain=obs.Rows[row][k];
                if(gain==-1)continue;
                int b=gain-obs.Rates[k]/100;
                if(b is <0 or >1 || b==1&&obs.Rates[k]%100==0)throw new ArgumentException($"请先核对第 {row+1} 条观测");
                mask[row]|=1<<order[k];
                required[row]|=b<<order[k];
            }
        }
        const int chunk=262144;
        var hits=new long[n*11];long covered=0;
        int degree=threads<=0?Environment.ProcessorCount:Math.Clamp(threads,1,32);
        Parallel.For(0L,(end+chunk-1)/chunk,new ParallelOptions{CancellationToken=token,MaxDegreeOfParallelism=degree},part=>{
            long start=part*chunk,stop=Math.Min(start+chunk,end);
            var counts=new int[hits.Length];
            fast.DiagnoseRange(start,stop,mask,required,rates,obs.Rows,counts,token);
            lock(hits){
                for(int j=0;j<hits.Length;j++)hits[j]+=counts[j];
                covered+=stop-start;progress?.Invoke(covered,end);
            }
        });
        var issues=new List<Issue>();
        for(int j=0;j<hits.Length;j++){
            if(hits[j]==0)continue;
            int type=j%11,row=j/11,k=Array.IndexOf(order,type);
            int gain=k<0?-1:2*(obs.Rates[k]/100)+1-obs.Rows[row][k];
            issues.Add(new(type==10?"exam":type==9?"swap":"gain",row,k,gain,hits[j]));
        }
        return issues.OrderBy(x=>x.Count).ThenBy(x=>x.Row).ToArray();
    }
}
