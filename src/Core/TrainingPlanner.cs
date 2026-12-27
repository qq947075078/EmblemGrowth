using FEFWRNGSolver.Domain;
using static EmblemGrowth.Engine;
using Config=EmblemGrowth.OutfitPlanner.Config;

namespace EmblemGrowth;

public static class TrainingPlanner
{
    public record Pick(int Job,string Animal,int Wait);
    public record Input(OutfitPlanner.Input Basis,int EndLevel,int[] Targets,int[] Hard,int[] Parts,
        int Swaps,Pick[]? Route=null,Config? Anchor=null);
    public record Result(int[] End,int[] Missing,int HardGap,int Gap,int Exams,int Changes,int Extra,
        Pick[] Route,int[][] Gains,ActionStep First,Config Start,Config AfterFirst,bool Switching);
    public record Report(Result Direct,Result Free,Result Best,Result? Extra,int Budget,bool Limited,
        bool HintLimited,int Configurations);
    const int Horizon=40;
    readonly record struct Quality(int Hard,int Gap,int Extra);
    sealed record Node(int[] Panel,int Equipped,int Exams,int Changes,Quality Quality,Node? Previous);
    readonly record struct Key(int Gear,int H,int S,int M,int V,int T,int D,int R,int L,int C)
    {
        public static Key Of(Node n){
            var a=n.Panel;
            return new(n.Equipped,a[0],a[1],a[2],a[3],a[4],a[5],a[6],a[7],a[8]);
        }
    }
    static (int,int,int,int,int) Rank(Node n)=>(n.Quality.Hard,n.Quality.Gap,n.Exams,n.Changes,-n.Quality.Extra);
    static (int,int,int,int,int) Rank(Result r)=>(r.HardGap,r.Gap,r.Exams,r.Changes,-r.Extra);

    // A fixed number of levels and exams uniquely identifies the next draw.
    // At equal panel and outfit the fewest changes dominates all other histories.
    sealed class Bucket:Dictionary<Key,Node>
    {
        public void Keep(Node n){
            var key=Key.Of(n);
            if(!TryGetValue(key,out var old)||old.Changes>n.Changes)this[key]=n;
        }
        public bool Trim(int width){
            if(Count<=width)return false;
            // The exam column is fixed even for paths currently waiting before a segment.
            var kept=Values.OrderBy(n=>(n.Quality.Hard,n.Quality.Gap,n.Changes,-n.Quality.Extra)).Take(width).ToArray();
            Clear();
            foreach(var n in kept)Keep(n);
            return true;
        }
    }
    sealed class Search
    {
        readonly Input request;
        readonly OutfitPlanner.Input basis;
        readonly int[] initial,caps;
        readonly bool[] hard=new bool[9],starts;
        readonly int count,current,budget;
        readonly byte floor;
        readonly Config[][] outfits;
        readonly uint[] seeds;
        public Search(Input p){
            request=p;basis=p.Basis;
            if(p.EndLevel is <2 or >99||basis.Level is <1 or >=99||p.EndLevel<=basis.Level||
                p.Parts.Length is <1 or >98||p.Parts.Any(n=>n is <1 or >98)||p.Parts.Sum()!=p.EndLevel-basis.Level||
                p.Targets.Length!=9||p.Targets.Any(n=>n is <0 or >999)||p.Hard.Length>9||
                p.Hard.Any(i=>i is <0 or >8)||p.Swaps is <0 or >98||basis.Exam!=null||
                basis.Limits?.Stats==null||basis.Limits.Caps==null)throw new ArgumentException("请核对目标等级、属性、分段与面板");
            count=p.EndLevel-basis.Level;
            budget=basis.Limits.Budget(basis.Tickets);
            initial=basis.Limits.Stats;caps=basis.Limits.Caps;
            floor=basis.Kit.Stage>=3?(byte)0:basis.Floor;
            starts=new bool[count];
            int at=0;
            foreach(int size in p.Parts){starts[at]=true;at+=size;}
            foreach(int i in p.Hard)hard[i]=true;
            var choices=OutfitPlanner.Choices(basis);
            basis=basis with {Current=MountGrowth.Effective(basis.Unit,basis.Kit,basis.Current)};
            current=Array.FindIndex(choices,c=>c.Job==basis.Current.Job&&(c.Mount?.Id??"")==basis.Current.Animal);
            if(current<0)throw new ArgumentException("清单缺少当前配装");
            var origin=basis;
            if(p.Anchor!=null){
                if(p.Route==null)throw new ArgumentException("请重新选择路线");
                origin=basis with {Current=p.Anchor};
                OutfitPlanner.Choices(origin);
            }
            outfits=new Config[count+1][];
            for(int l=0;l<=count;l++){
                int level=basis.Level+l;
                outfits[l]=l==0||level is 35 or 45?
                    choices.Select(c=>OutfitPlanner.Resolve(origin,c.Job,c.Mount,level)).ToArray():outfits[l-1];
            }
            seeds=new uint[count+Horizon+1];
            seeds[0]=basis.Seed;
            for(int i=1;i<seeds.Length;i++)CertificationExam.GetMinimumPassRate(seeds[i-1],out seeds[i]);
        }
        Quality Measure(int[] panel){
            int must=0,gap=0,extra=0;
            for(int i=0;i<9;i++){
                int diff=request.Targets[i]-panel[i];
                if(diff>0){gap+=diff;if(hard[i])must+=diff;}
                else extra+=Math.Max(0,panel[i]-Math.Max(initial[i],request.Targets[i]))*basis.Weights[i];
            }
            return new(must,gap,extra);
        }
        Pick Choice(int gear,int wait){
            var c=outfits[0][gear];
            return new(c.Job,c.Animal,wait);
        }
        public Result Trace(Pick[] route,int max){
            if(route.Length!=count||route.Any(c=>c.Wait is <0 or >Horizon)||route.Sum(c=>c.Wait)>max)
                throw new ArgumentException("路线等级或考试次数超出限制");
            int used=0,changes=0,equipped=current,firstGear=-1;
            var panel=initial.ToArray();
            var gains=new int[count][];
            ActionStep? first=null;
            for(int l=0;l<count;l++){
                var pick=route[l];
                var animal=pick.Animal;
                if(!MountGrowth.Applies(basis,animal)){
                    // Replaying a pre-restriction plan still requires a valid, owned mount.
                    var db=GrowthRateMasterData.Default;
                    if(pick.Job<0||pick.Job>=db.ClassRoster.Length||!basis.Kit.Mounts.Any(m=>m.Id==animal)||
                        !db.ClassRoster[pick.Job].CanDeploy(db.Animals[animal]))
                        throw new ArgumentException("路线中的坐骑与配装不符");
                    animal="";
                }
                int gear=Array.FindIndex(outfits[l],c=>c.Job==pick.Job&&c.Animal==animal);
                if(gear<0||!starts[l]&&(gear!=equipped||pick.Wait!=0))throw new ArgumentException("配装不可用或段内插入了考试、换装");
                if(l==0)firstGear=gear;
                if(equipped!=gear)changes++;
                if(changes>request.Swaps)throw new ArgumentException("换装次数超出限制");
                if(l==0&&pick.Wait>0)first=new(true,seeds[0],seeds[1],new int[9],CertificationExam.GetMinimumPassRate(seeds[0]));
                used+=pick.Wait;
                equipped=gear;
                var step=Level(seeds[l+used],outfits[l][gear].Rates,floor,panel,caps);
                first??=step;gains[l]=step.Gains;
                for(int i=0;i<9;i++)panel[i]+=step.Gains[i];
            }
            var q=Measure(panel);
            return new(panel,request.Targets.Select((n,i)=>Math.Max(0,n-panel[i])).ToArray(),q.Hard,q.Gap,
                used,changes,q.Extra,route,gains,first!,outfits[0][firstGear],outfits[1][firstGear],firstGear!=current);
        }
        Result Describe(Node node){
            var route=new Pick[count];
            for(int l=count-1;l>=0;l--){
                route[l]=Choice(node.Equipped,node.Exams-node.Previous!.Exams);
                node=node.Previous;
            }
            return Trace(route,Horizon);
        }
        static Bucket[] Layer()=>Enumerable.Range(0,Horizon+1).Select(_=>new Bucket()).ToArray();
        public Report Solve(List<(Result Best,bool Limited)>? curve=null,CancellationToken token=default){
            var direct=Trace(Enumerable.Repeat(Choice(current,0),count).ToArray(),budget);
            int options=outfits[0].Length;
            int width=Math.Clamp(900000/(count*(Horizon+1)*(request.Swaps==0?1:options)),1,512);
            var layer=Layer();
            layer[0].Keep(new(initial,current,0,0,Measure(initial),null));
            bool limited=false,hintLimited=false;
            int firstTrim=int.MaxValue;
            int maxT=curve==null?Horizon:budget;
            var rollBands=new FastChoiceRoll[count][];
            for(int l=0;l<count;l++){
                if(l==0||outfits[l]!=outfits[l-1]){
                    rollBands[l]=new FastChoiceRoll[options];
                    for(int g=0;g<options;g++)rollBands[l][g]=new FastChoiceRoll(outfits[l][g].Rates,floor);
                }else rollBands[l]=rollBands[l-1];
            }
            for(int l=0;l<count;l++){
                token.ThrowIfCancellationRequested();
                var next=Layer();
                var carry=new Bucket();
                var bandRolls=rollBands[l];
                for(int t=0;t<=maxT;t++){
                    var pool=layer[t];
                    if(starts[l]){
                        foreach(var n in pool.Values)carry.Keep(n);
                        pool=carry;
                    }
                    if(pool.Trim(width)){
                        firstTrim=Math.Min(firstTrim,t);
                        if(t<=budget)limited=true;
                        else hintLimited=true;
                    }
                    // Before a cap is reached the same outfit consumes the same draws.
                    // Capped attributes change the roll mask and must be evaluated separately.
                    var cache=new Stat9?[options];
                    uint stepSeed=seeds[l+t];
                    foreach(var n in pool.Values){
                        bool canSwitch=starts[l]&&n.Changes<request.Swaps;
                        bool capped=false;
                        for(int i=0;i<9;i++)if(n.Panel[i]>=caps[i]){capped=true;break;}
                        for(int g=canSwitch?0:n.Equipped;g<(canSwitch?options:n.Equipped+1);g++){
                            int[] panel=new int[9];
                            if(capped){
                                var gain=Level(stepSeed,outfits[l][g].Rates,floor,n.Panel,caps).Gains;
                                for(int i=0;i<9;i++)panel[i]=Math.Min(caps[i],n.Panel[i]+gain[i]);
                            }else{
                                var cg=cache[g]??=(cache[g]=bandRolls[g].RollUncapped(stepSeed,out _));
                                var gv=cg.Value;
                                panel[0]=Math.Min(caps[0],n.Panel[0]+gv.S0);
                                panel[1]=Math.Min(caps[1],n.Panel[1]+gv.S1);
                                panel[2]=Math.Min(caps[2],n.Panel[2]+gv.S2);
                                panel[3]=Math.Min(caps[3],n.Panel[3]+gv.S3);
                                panel[4]=Math.Min(caps[4],n.Panel[4]+gv.S4);
                                panel[5]=Math.Min(caps[5],n.Panel[5]+gv.S5);
                                panel[6]=Math.Min(caps[6],n.Panel[6]+gv.S6);
                                panel[7]=Math.Min(caps[7],n.Panel[7]+gv.S7);
                                panel[8]=Math.Min(caps[8],n.Panel[8]+gv.S8);
                            }
                            next[t].Keep(new(panel,g,t,n.Changes+(g==n.Equipped?0:1),Measure(panel),n));
                        }
                    }
                }
                layer=next;
            }
            Result free=direct,best=direct;
            for(int t=0;t<=budget;t++){
                var node=layer[t].Values.MinBy(n=>Rank(n))!;
                if(Rank(node).CompareTo(Rank(best))<0)best=Describe(node);
                if(t==0)free=best;
                curve?.Add((best,t>=firstTrim));
            }
            Result? extra=null;
            for(int t=budget+1;curve==null&&t<=Horizon;t++){
                var node=layer[t].Values.MinBy(n=>Rank(n))!;
                if(Rank(node).CompareTo(Rank(extra??best))<0)extra=Describe(node);
                if(extra?.Gap==0)break;
            }
            return new(direct,free,best,extra,budget,limited,limited||hintLimited,options);
        }
    }
    public static (Result Best,bool Limited)[] Curve(Input input,CancellationToken token=default){
        List<(Result,bool)> list=[];
        new Search(input).Solve(list,token);
        return list.ToArray();
    }
    public static Report Calculate(Input input,CancellationToken token=default)=>new Search(input).Solve(null,token);
    public static Result Replay(Input input)=>new Search(input).Trace(input.Route??throw new ArgumentException("缺少路线"),
        input.Basis.Limits!.Budget(input.Basis.Tickets));
}
