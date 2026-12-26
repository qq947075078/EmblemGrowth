using FEFWRNGSolver.Domain;
using static EmblemGrowth.Engine;

namespace EmblemGrowth;

// One resumable window at one character level. No ticket budget or stock is consulted.
// Iterate in seed order. Once an upper bound is reached, later draws cannot improve it.
// P26: Zero-allocation Stat9 state keys, FastChoiceRoll uncapped evaluation, exact suffix-bound
// pruning, 4-slot LRU resumable cursor cache, and CancellationToken support.
internal static class FreePlanner
{
    sealed class Option
    {
        public FastRollTable Roll=null!;
        public int Base, Bound, Index;
        public int[] Extra=new int[9];
    }

    public static object Scan(OutfitPlanner.Input input,OutfitPlanner.Config[] pool,int[] room,int scan,int previous,CancellationToken token=default)
    {
        if(pool.Length==0||previous<0||previous>=pool.Length||input.Seed>=Space||input.Floor is not (0 or 2)||scan is <1 or >32768||
           input.Weights.Length!=9||input.Weights.Any(w=>w is <0 or >100)||
           room?.Length!=9||room.Any(x=>x is <0 or >999))
            throw new ArgumentException("请核对搜索区间、面板与权重");
        var limits=input.Limits is null?null:input.Limits with {Stock=null,Tier=0};
        limits?.Budget(0);
        var stats=limits?.Stats??new int[9];
        var caps=limits?.Caps??Enumerable.Repeat(999,9).ToArray();
        var weights=Internal(input.Weights);
        var left=Internal(room);
        var space=Internal(caps.Zip(stats,(a,b)=>a-b).ToArray());
        int upper=0,local=0;
        var maxima=new int[9];
        var choices=new List<Option>(pool.Length);
        for(int j=0;j<pool.Length;j++){
            var rates=Validate(pool[j].Rates);
            var option=new Option{Index=j};
            int full=0;
            for(int i=0;i<9;i++){
                int potential=(rates[i]+99)/100;
                maxima[i]=Math.Max(maxima[i],potential);
                full+=weights[i]*potential;
                if(space[i]==0)rates[i]=0;
                int remaining=Math.Min(space[i],left[i]);
                option.Base+=weights[i]*Math.Min(remaining,rates[i]/100);
                option.Bound+=weights[i]*Math.Min(remaining,potential);
                option.Extra[i]=remaining>rates[i]/100?weights[i]:0;
            }
            upper=Math.Max(upper,full);
            local=Math.Max(local,option.Bound);
            option.Roll=new FastRollTable(rates,input.Floor);
            choices.Add(option);
        }
        // Prefer staying in the same configuration for a tied roll.
        var ordered=choices.OrderByDescending(c=>c.Index==previous).ThenByDescending(c=>c.Bound).ToArray();
        int best=-1,index=0,wait=0,checkedCount=0;
        uint seed=input.Seed,pick=seed;
        for(int t=0;t<scan&&best<local;t++){
            if((t&255)==0)token.ThrowIfCancellationRequested();
            foreach(var c in ordered){
                if(c.Bound<=best)continue;
                int mask=c.Roll.RollBonusMask(seed,out _),score=c.Base;
                while(mask!=0){
                    score+=c.Extra[System.Numerics.BitOperations.TrailingZeroCount((uint)mask)];
                    mask&=mask-1;
                }
                if(score<=best)continue;
                best=score;index=c.Index;wait=t;pick=seed;
                if(best==local)break;
            }
            checkedCount++;
            seed=FastRollTable.NextSeedOnly(seed);
        }
        var config=pool[index];
        var step=Level(pick,config.Rates,input.Floor,stats,caps);
        int replay=Enumerable.Range(0,9).Sum(i=>Math.Min(room[i],step.Gains[i])*input.Weights[i]);
        if(best!=replay)throw new InvalidOperationException("成长率复算不一致");
        return new {config,index,step,wait,score=best,upper,local,maxima=ToScreen(maxima),
            checkedCount,resume=seed,options=pool.Length};
    }

    // Supplement the long-range scan with a joint search. For a fixed slot and
    // level, identical panels have identical futures; retain the cheaper trace.
    sealed record Node(Stat9 Gains,int Score,int Changes,int Job,int Slot,uint RollSeed,
        OutfitPlanner.Config? Config,Node? Parent,int Delta);
    readonly record struct GainKey(int Job,Stat9 Gains);
    sealed record Page(object[] Rows,int Work,bool Truncated,int CompletedSlots,int Horizon,int Upper,
        object[][] Alternatives,bool StateLimit,string? Cursor);

    // 4-slot LRU in-memory cursor cache so switching between previews preserves resumable state.
    sealed class CursorEntry
    {
        public required string Key;
        public required IEnumerator<Page> Enumerator;
        public string? LastRequest;
        public Page? LastPage;
        public long LastUsed;
    }
    const int MaxCursors=4;
    static readonly object Gate=new();
    static readonly Dictionary<string,CursorEntry> Cache=new();
    static long clockTick;

    public static object Refine(OutfitPlanner.Input p,OutfitPlanner.Config[] pool,int[] room,int horizon,int levels,bool deep=false,string? cursor=null,CancellationToken token=default)
    {
        lock(Gate){
            var key=System.Text.Json.JsonSerializer.Serialize(new {p,pool,room,horizon,levels});
            CursorEntry entry;
            if(cursor==null){
                if(Cache.Remove(key,out var old))old.Enumerator.Dispose();
                if(Cache.Count>=MaxCursors){
                    var evict=Cache.Values.MinBy(e=>e.LastUsed)!;
                    evict.Enumerator.Dispose();
                    Cache.Remove(evict.Key);
                }
                entry=new CursorEntry{
                    Key=key,
                    Enumerator=Explore(p,pool,room,horizon,levels,deep?180000:90000,token).GetEnumerator(),
                    LastUsed=++clockTick
                };
                Cache[key]=entry;
            }else{
                if(!Cache.TryGetValue(key,out entry!)||entry.LastPage==null)
                    throw new ArgumentException("试算条件已改变，请重新生成路线");
                entry.LastUsed=++clockTick;
                if(cursor==entry.LastRequest)return entry.LastPage;
                if(cursor!=entry.LastPage.Cursor)
                    throw new ArgumentException("搜索进度已失效，请重新生成路线");
            }
            entry.LastRequest=cursor;
            entry.LastPage=null;
            try{
                if(!entry.Enumerator.MoveNext())throw new InvalidOperationException("搜索已结束");
                entry.LastPage=entry.Enumerator.Current;
                return entry.LastPage;
            }finally{
                if(entry.LastPage?.Cursor==null){
                    entry.Enumerator.Dispose();
                    if(Cache.TryGetValue(key,out var cur)&&cur==entry)Cache.Remove(key);
                }
            }
        }
    }

    static IEnumerable<Page> Explore(OutfitPlanner.Input p,OutfitPlanner.Config[] pool,int[] room,int horizon,int levels,int budget,CancellationToken token)
    {
        if(pool.Length==0||levels<1||levels>98||p.Level<1||p.Level>99-levels||p.Seed>=Space||p.Floor is not (0 or 2)||room?.Length!=9||room.Any(x=>x is <0 or >999)||
           p.Weights.Length!=9||p.Weights.Any(x=>x is <0 or >100)||horizon<levels)
            throw new ArgumentException("请检查优化目标");
        var limits=p.Limits is null?null:p.Limits with {Stock=null,Tier=0};
        limits?.Budget(0);
        int[] initial=limits?.Stats??new int[9],caps=limits?.Caps??Enumerable.Repeat(999,9).ToArray();
        var initStat=Stat9.FromArray(initial);
        bool capped=Enumerable.Range(0,9).Any(i=>caps[i]-initial[i]<2*levels);
        var configs=new OutfitPlanner.Config[levels][];
        var rollBands=new FastChoiceRoll[levels][];
        var band=pool;
        var bandRoll=pool.Select(c=>new FastChoiceRoll(c.Rates,p.Floor)).ToArray();
        for(int l=0;l<levels;l++){
            if(l!=0&&p.Level+l is 35 or 45){
                band=pool.Select(c=>OutfitPlanner.Resolve(p,c.Job,c.Animal==""?null:new(c.Animal,c.Bond),p.Level+l)).ToArray();
                bandRoll=band.Select(c=>new FastChoiceRoll(c.Rates,p.Floor)).ToArray();
            }
            configs[l]=band;
            rollBands[l]=bandRoll;
        }
        // Only a bound derived from actual rate bands can certify an early exit.
        int upper=0;
        int[] maxima=new int[9];
        int[] levelBound=new int[levels];
        for(int l=0;l<levels;l++){
            int bnd=0;
            var peak=new int[9];
            foreach(var c in configs[l]){
                int val=0;
                for(int i=0;i<9;i++){
                    int possible=(c.Rates[i]+99)/100;
                    if(possible>peak[i])peak[i]=possible;
                    val+=possible*p.Weights[i];
                }
                if(val>bnd)bnd=val;
            }
            levelBound[l]=bnd;
            upper+=bnd;
            for(int i=0;i<9;i++)maxima[i]+=peak[i];
        }
        upper=Math.Min(upper,Enumerable.Range(0,9).Sum(i=>p.Weights[i]*Math.Min(maxima[i],Math.Min(room[i],caps[i]-initial[i]))));
        // Exact remaining-level optimistic score bound for lossless dominance pruning.
        int[] suffixMax=new int[levels+1];
        for(int l=levels-1;l>=0;l--)suffixMax[l]=suffixMax[l+1]+levelBound[l];

        // No binding caps or targets: only score and last configuration affect dominance.
        bool linear=!capped&&Enumerable.Range(0,9).All(i=>p.Weights[i]==0||room[i]>=maxima[i]);
        var linearLayers=linear?Enumerable.Range(0,levels).Select(_=>new Node?[pool.Length]).ToArray():null;
        var layers=linear?null:Enumerable.Range(0,levels).Select(_=>new Dictionary<GainKey,Node>()).ToArray();
        var rootNode=new Node(default,0,0,0,-1,0,null,null,0);
        if(linear)linearLayers![0][0]=rootNode;
        else layers![0][new(0,default)]=rootNode;
        uint seed=p.Seed;
        Node? best=null;
        int work=0,completedSlots=0,states=0;
        var frontier=new List<Node>();
        var weights=p.Weights;
        var panelBuf=new int[9];

        object[] Trace(Node? end){
            var chain=new List<Node>(levels);
            for(var n=end;n?.Parent!=null;n=n.Parent)chain.Add(n);
            chain.Reverse();
            var rows=new object[chain.Count];
            var replayPanel=limits?.Stats?.ToArray();
            for(int i=0;i<chain.Count;i++){
                var n=chain[i];
                var step=Level(n.RollSeed,n.Config!.Rates,p.Floor,replayPanel,caps);
                if(replayPanel!=null)for(int k=0;k<9;k++)replayPanel[k]+=step.Gains[k];
                rows[i]=new {config=n.Config,index=n.Job,step,wait=n.Slot-n.Parent!.Slot-1,score=n.Delta,options=pool.Length};
            }
            return rows;
        }
        Node Direct(){
            var parent=rootNode;
            uint cursorSeed=p.Seed;
            for(int l=0;l<levels;l++){
                var curPanel=initStat.Add(parent.Gains);
                curPanel.CopyTo(panelBuf);
                Node? pick=null;
                for(int j=0;j<pool.Length;j++){
                    var c=configs[l][j];
                    var step=Level(cursorSeed,c.Rates,p.Floor,panelBuf,caps);
                    var g=Stat9.FromArray(step.Gains);
                    int delta=CappedDelta(parent.Gains,g,room,weights);
                    int changes=parent.Changes+(parent.Job==j?0:1);
                    if(pick!=null&&(pick.Delta>delta||pick.Delta==delta&&pick.Changes<=changes))continue;
                    pick=new(parent.Gains.Add(g),parent.Score+delta,changes,j,l,cursorSeed,c,parent,delta);
                }
                parent=pick!;
                cursorSeed=FastRollTable.NextSeedOnly(cursorSeed);
            }
            return parent;
        }
        object[]? baseline=null;
        Page Snapshot(bool more,bool limit=false){
            var end=frontier.LastOrDefault();
            var points=frontier.Count<=1?[]:new[]{frontier[0],frontier[frontier.Count/2]}
                .Where(n=>n!=end).DistinctBy(n=>n.Slot).Select(Trace).ToArray();
            if(end==null)points=[baseline??=Trace(Direct())];
            return new(Trace(end),work,more||limit,completedSlots,horizon,upper,points,limit,
                more?Guid.NewGuid().ToString("N"):null);
        }
        for(int t=0;t<horizon;t++,seed=FastRollTable.NextSeedOnly(seed)){
            token.ThrowIfCancellationRequested();
            OutfitPlanner.Config[]? cachedBand=null;
            var cache=new Stat9?[pool.Length];
            for(int l=Math.Min(t,levels-1);l>=0;l--){
                if(t+levels-l>horizon)break;
                if(cachedBand!=configs[l]){
                    if(cachedBand!=null)Array.Clear(cache);
                    cachedBand=configs[l];
                }
                int remBound=suffixMax[l];
                if(linear){
                    var curLayer=linearLayers![l];
                    Node? lead=null;
                    for(int j=0;j<pool.Length;j++){
                        var candidate=curLayer[j];
                        if(candidate!=null&&(lead==null||candidate.Score>lead.Score||candidate.Score==lead.Score&&candidate.Changes<lead.Changes))lead=candidate;
                    }
                    if(lead==null)continue;
                    if(best!=null&&(lead.Score+remBound<best.Score||(t>best.Slot&&lead.Score+remBound==best.Score)))continue;
                    var nextLayer=l+1<levels?linearLayers[l+1]:null;
                    for(int j=0;j<pool.Length;j++){
                        if(work>=budget){
                            if(budget>int.MaxValue-90000){yield return Snapshot(false,true);yield break;}
                            yield return Snapshot(true);
                            budget+=90000;
                        }
                        work++;
                        var from=lead;
                        var stay=curLayer[j];
                        if(stay!=null&&stay.Score==lead.Score&&stay.Changes<=lead.Changes+1)from=stay;
                        var c=configs[l][j];
                        var g=cache[j]??=(cache[j]=rollBands[l][j].RollUncapped(seed,out _));
                        int delta=g.Value.Dot(weights);
                        int score=from.Score+delta,changes=from.Changes+(from.Job==j?0:1);
                        if(l+1==levels){
                            if(best==null||score>best.Score||score==best.Score&&t==best.Slot&&changes<best.Changes)
                                best=new(default,score,changes,j,t,seed,c,from,delta);
                        }else{
                            var old=nextLayer![j];
                            if(old==null||score>old.Score||score==old.Score&&changes<old.Changes)
                                nextLayer[j]=new(default,score,changes,j,t,seed,c,from,delta);
                        }
                    }
                    continue;
                }
                foreach(var n in layers![l].Values){
                    if(best!=null&&(n.Score+remBound<best.Score||(t>best.Slot&&n.Score+remBound==best.Score)))continue;
                    var curPanel=capped?initStat.Add(n.Gains):initStat;
                    bool anyAtCap=capped&&curPanel.AnyAtCap(caps);
                    if(anyAtCap)curPanel.CopyTo(panelBuf);
                    for(int j=0;j<pool.Length;j++){
                        if(work>=budget){
                            if(budget>int.MaxValue-90000){yield return Snapshot(false,true);yield break;}
                            yield return Snapshot(true);
                            budget+=90000;
                        }
                        work++;
                        var c=configs[l][j];
                        Stat9 g;
                        if(anyAtCap){
                            g=Stat9.FromArray(Level(seed,c.Rates,p.Floor,panelBuf,caps).Gains);
                        }else{
                            var cg=cache[j]??=(cache[j]=rollBands[l][j].RollUncapped(seed,out _));
                            g=capped?curPanel.AddClamped(cg.Value,caps).Sub(curPanel):cg.Value;
                        }
                        var gains=n.Gains.Add(g);
                        int delta=CappedDelta(n.Gains,g,room,weights);
                        int score=n.Score+delta,changes=n.Changes+(n.Job==j?0:1);
                        if(l+1==levels){
                            if(best==null||score>best.Score||score==best.Score&&t==best.Slot&&changes<best.Changes)
                                best=new(gains,score,changes,j,t,seed,c,n,delta);
                        }else{
                            var keyStat=capped?gains:new Stat9(
                                weights[0]==0?0:Math.Min(gains.S0,room[0]),
                                weights[1]==0?0:Math.Min(gains.S1,room[1]),
                                weights[2]==0?0:Math.Min(gains.S2,room[2]),
                                weights[3]==0?0:Math.Min(gains.S3,room[3]),
                                weights[4]==0?0:Math.Min(gains.S4,room[4]),
                                weights[5]==0?0:Math.Min(gains.S5,room[5]),
                                weights[6]==0?0:Math.Min(gains.S6,room[6]),
                                weights[7]==0?0:Math.Min(gains.S7,room[7]),
                                weights[8]==0?0:Math.Min(gains.S8,room[8]));
                            var next=layers[l+1];
                            var gk=new GainKey(j,keyStat);
                            if(!next.TryGetValue(gk,out var old)&&++states>60000){
                                yield return Snapshot(false,true);
                                yield break;
                            }
                            if(old==null||score>old.Score||score==old.Score&&changes<old.Changes)
                                next[gk]=new(gains,score,changes,j,t,seed,c,n,delta);
                        }
                    }
                }
            }
            completedSlots=t+1;
            if(best!=null&&best.Slot==t){
                frontier.Add(best);
                if(frontier.Count>64)for(int i=63;i>=1;i-=2)frontier.RemoveAt(i);
            }
            if(best?.Score==upper)break;
        }
        yield return Snapshot(false);
    }

    static int CappedDelta(Stat9 prior,Stat9 g,int[] room,int[] w)=>
        Math.Min(g.S0,Math.Max(0,room[0]-prior.S0))*w[0]+
        Math.Min(g.S1,Math.Max(0,room[1]-prior.S1))*w[1]+
        Math.Min(g.S2,Math.Max(0,room[2]-prior.S2))*w[2]+
        Math.Min(g.S3,Math.Max(0,room[3]-prior.S3))*w[3]+
        Math.Min(g.S4,Math.Max(0,room[4]-prior.S4))*w[4]+
        Math.Min(g.S5,Math.Max(0,room[5]-prior.S5))*w[5]+
        Math.Min(g.S6,Math.Max(0,room[6]-prior.S6))*w[6]+
        Math.Min(g.S7,Math.Max(0,room[7]-prior.S7))*w[7]+
        Math.Min(g.S8,Math.Max(0,room[8]-prior.S8))*w[8];
}
