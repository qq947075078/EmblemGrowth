using System.Text.Json;
using static EmblemGrowth.Engine;

namespace EmblemGrowth;

/// A cursor represents a verified contiguous prefix [0, Scanned), never an
/// aggregate from out-of-order workers. The key includes every input to the roll.
public sealed record Observations(int[] Rates, int[][] Rows, byte Floor)
{
    public string Key => JsonSerializer.Serialize(new { Version=1, Rates, Rows, Floor });
    public const long QuickEnd=1L<<22;

    public static bool Valid(Result? r) => r is { Scanned: >0 and <=Space, Total: >=0 }
        && r.Complete==(r.Scanned==Space) && r.Total<=r.Scanned && r.Samples!=null
        && r.Samples.Length==Math.Min(16,r.Total)
        && r.Samples.All(h=>h!=null && h.Start<r.Scanned && h.Current<Space)
        && r.Samples.Select(h=>h.Start).Distinct().Order().SequenceEqual(r.Samples.Select(h=>h.Start));

    public Result Run(int threads, bool full, Func<string,Result?> load,
        Action<string,Result> persist, Action<long,long>? progress, CancellationToken token,
        long block=QuickEnd)
    {
        if (block<1 || block>Space || Rows.Length is <1 or >98) throw new ArgumentException("请核对观测记录");
        var end=full?Space:QuickEnd;
        string key=Key;
        var saved=load(key);
        Result cursor=Valid(saved)?saved!:new(0,[],0,false);
        if(cursor.Scanned>=end)return cursor;

        // Reuse only prefixes whose candidate lists are exhaustive for that
        // range. Retain the exact scanned boundary, even on a quick search.
        for(int n=Rows.Length-1;n>0;n--)
        {
            token.ThrowIfCancellationRequested();
            var parent=load((this with {Rows=Rows[..n]}).Key);
            if(!Valid(parent)||parent!.Scanned<=cursor.Scanned||parent.Total is 0 or >16)continue;
            List<Hit> kept=[];
            foreach(var h in parent.Samples)
            {
                var match=Search(Rates,Rows,Floor,(long)h.Start+1,1,null,token,h.Start);
                kept.AddRange(match.Samples);
            }
            cursor=new(kept.Count,kept.ToArray(),parent.Scanned,parent.Complete);
            persist(key,cursor);
            if(cursor.Scanned>=end)return cursor;
        }
        var clock=System.Diagnostics.Stopwatch.StartNew();
        try
        {
            while(cursor.Scanned<end)
            {
                token.ThrowIfCancellationRequested();
                var begin=cursor.Scanned;
                var until=Math.Min(begin+block,end);
                var segment=Search(Rates,Rows,Floor,until,threads,null,token,begin);
                cursor=new(cursor.Total+segment.Total,cursor.Samples.Concat(segment.Samples).Take(16).ToArray(),
                    until,until==Space);
                if(clock.ElapsedMilliseconds>=1500 || until==end)
                {
                    persist(key,cursor);
                    clock.Restart();
                }
                progress?.Invoke(until,end);
            }
        }
        catch(OperationCanceledException) when(token.IsCancellationRequested)
        {
            if(cursor.Scanned>0)persist(key,cursor);
            return cursor;
        }
        return cursor;
    }
}
